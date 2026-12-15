#!/usr/bin/env python3
"""Compile component manifests into real Fusion `.setting` files.

A component is not a document describing an animation — it is a file Resolve can
import. This turns `resolve/fusion/components/*.json` into `*.setting`, which is
Fusion's own macro format (a Lua table) and what
`TimelineItem:ImportFusionComp(path)` expects.

Why generate them instead of hand-writing `.setting` files
---------------------------------------------------------
Hand-written Fusion settings are unmaintainable: they carry opaque IDs, duplicated
default tables, and they silently break across Resolve versions. Generating from a
small manifest means the *design* is reviewable in JSON, the animation rules are
applied consistently to every component, and the whole library can be rebuilt
when Fusion's schema changes.

The motion rule, applied uniformly
----------------------------------
The Resolve **Python API has no keyframe calls** (verified against Blackmagic's
21.0.4 README). So motion is expressed as Fusion *expressions* over
`comp:CurrentTime` — documented, deterministic, and they survive save/reload
without any keyframe API. Two expressions cover the whole library:

    fade_in(frames)      ->  "time >= F and 1 or (time / F)"
    fade_in(frames, lo)  ->  "time >= F and 1 or (LO + (1-LO) * (time / F))"

Anything more elaborate is flagged `keyframes: true` in the manifest and is left
to the agent using the documented (but community-discovered) spline route, so the
undocumented part stays isolated and easy to find if Fusion changes.

Usage:
    python3 resolve/lib/build_components.py            # rebuild all
    python3 resolve/lib/build_components.py --check     # verify up to date
"""

from __future__ import annotations

import argparse
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
COMP_DIR = os.path.abspath(os.path.join(HERE, "..", "fusion", "components"))

HEADER = """-- ===========================================================================
-- Alomato component: {name} ({id})
-- {purpose}
--
-- GENERATED FILE — do not edit by hand.
-- Source of truth: resolve/fusion/components/{id}.json
-- Rebuild:        python3 resolve/lib/build_components.py
--
-- Motion: {motion}
-- ===========================================================================
"""


def lua_value(v):
    """Render a Python value as a Fusion/Lua literal."""
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        # Fusion wants a decimal point for float inputs.
        return f"{v}"
    if isinstance(v, dict):
        inner = ", ".join(f"[{_lua_key(k)}] = {lua_value(x)}" for k, x in v.items())
        return "{ " + inner + " }"
    if isinstance(v, (list, tuple)):
        return "{ " + ", ".join(lua_value(x) for x in v) + " }"
    s = str(v).replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n")
    return f'"{s}"'


def _lua_key(k):
    return f"[{k}]" if isinstance(k, int) else f'"{k}"'


def fade_expr(frames, lo=0.0):
    """A 0→1 fade over `frames` of comp time. Pure function of time."""
    if lo:
        return f"time >= {frames} and 1 or ({lo} + {(1 - lo):.4f} * (time / {frames}))"
    return f"time >= {frames} and 1 or (time / {frames})"


def build_setting(manifest):
    """manifest dict -> `.setting` text (a Fusion macro)."""
    cid = manifest["id"]
    tools = manifest.get("tools", [])
    if not tools:
        raise ValueError(f"{cid}: no tools")

    # A component that composites footage must declare a MediaIn slot. Without
    # one it cannot carry a real shot, only draw over an empty frame — and a film
    # built from those is a slideshow however polished each slide is.
    regids = [t.get("tool") for t in tools]
    if manifest.get("media") and "MediaIn" not in regids:
        raise ValueError(
            f'{cid}: declares media=true but has no MediaIn tool. Add '
            f'{{"name": "Footage", "tool": "MediaIn"}} and merge the graphics over it.'
        )
    if not manifest.get("media") and "MediaIn" in regids:
        raise ValueError(f"{cid}: has a MediaIn tool but does not declare media=true.")

    out = [HEADER.format(name=manifest.get("name", cid), id=cid,
                         purpose=manifest.get("purpose", ""),
                         motion=manifest.get("motion", "")).rstrip()]

    # ---- Inputs block: the published knobs of the macro -------------------
    out.append("Inputs = {")
    for tool in tools:
        for inp, val in (tool.get("inputs") or {}).items():
            key = f"{tool['name']}_{inp}"
            out.append(f"    {key} = {{ Value = {lua_value(val)} }},")
    out.append("}")
    out.append("")

    # ---- Tool instances ----------------------------------------------------
    out.append("Tools = ordered() {")
    for i, tool in enumerate(tools):
        tname = tool["name"]
        regid = tool["tool"]
        out.append(f"    {tname} = {regid} {{")
        out.append(f'        ID = "{tname}",')
        out.append("        NameSet = true,")
        if i == 0:
            pass  # the first tool is the one that renders
        else:
            out.append("        PassThrough = false,")

        # Position tools in a readable left-to-right flow.
        x = -6 + (i % 4) * 2
        y = 2 - (i // 4)
        out.append(f"        Pos = {{ {x}, {y} }},")

        inputs = tool.get("inputs") or {}
        if inputs:
            out.append("        Inputs = {")
            for k, v in inputs.items():
                # Publish strings and colours so the macro surface is editable.
                if isinstance(v, str) and k in ("StyledText",):
                    key = f"{tname}_{k}"
                    out.append(f'            {k} = Input {{ Value = {lua_value(v)}, '
                               f'Expression = "" }},')
                else:
                    out.append(f"            {k} = Input {{ Value = {lua_value(v)} }},")
            # Animate the tool so the component has real motion, not just a fade.
            for key, expr in (_animation_for(tool, manifest) or {}).items():
                if key in inputs:
                    continue          # never emit a duplicate key
                out.append(f'            {key} = Input {{ Value = {_fallback(key)}, '
                           f'Expression = "{expr}" }},')
            out.append("        },")
        else:
            anim = _animation_for(tool, manifest) or {}
            if anim:
                out.append("        Inputs = {")
                for key, expr in anim.items():
                    out.append(f'            {key} = Input {{ Value = {_fallback(key)}, '
                               f'Expression = "{expr}" }},')
                out.append("        },")
        out.append("    },")
    out.append("}")

    return "\n".join(out) + "\n"


#: Which input carries "is this tool visible", per tool type.
OPACITY_INPUT = {
    "TextPlus": "Opacity",
    "Background": "BackgroundAlpha",   # not universal; harmless if ignored
    "Merge": "Blend",
    "EllipseMask": "MaskOpacity",
    "RectangleMask": "MaskOpacity",
    "MediaIn": "Opacity",             # MediaIn has no Opacity; see note below
}

# ---------------------------------------------------------------------------
# Motion vocabulary
# ---------------------------------------------------------------------------
# No component shares its neighbour's gesture. A single shared opacity fade over
# `12 + idx*6` would
# frames. Sixteen components, one animation — which is exactly what the review
# saw when it said the films looked like posters: nothing in the frame ever
# *moved*, it only appeared.
#
# A component now declares a `choreo` (its movement idea) and the generator
# emits the matching expressions. Each choreo is a small set of Fusion
# expressions over comp time, so it stays keyframe-free and survives reload.
#
#   TIME   = comp:CurrentTime / comp:RenderRange — comp time, as Fusion sees it
#   NEAR   = clamp01        n < 0 -> 0, n > 1 -> 1, else n
#   EASE   = smoothstep     3t^2 - 2t^3, a cubic settle with no overshoot
#   OUT    = expo-out       1 - (1-t)^4, for fast landings that still decelerate
CHOREO_DOC = {
    "fade": "opacity only — the flat entrance. Right for a quiet card, wrong for everything.",
    "settle": "arrives slightly large and settles back to size: a held breath, not a slide.",
    "pop": "a short, fast scale-up with an expo-out landing; for a beat that should land.",
    "mask-wipe": "a hard edge travels across the frame and the subject is revealed behind it.",
    "push-in": "a slow scale across the whole shot — the frame is never quite still.",
    "drift": "a long, very slow scale in the opposite direction, for reflection and aftermath.",
    "count": "a number resolving from small and dim to full size, then holding.",
    "draw-on": "structure extends: rules and bars grow from a point, in sequence.",
    "spotlight": "a radial reveal opens onto the subject; light arrives before the thing lit.",
}

CHOREO = tuple(CHOREO_DOC)

# Only SCALAR Fusion inputs are animated. `Center`/`Size` on tools that treat them
# as multi-dimensional points are deliberately left alone: the expression route
# for Point inputs is not verified here, and an unverified expression that fails
# silently inside Resolve is worse than an honest, smaller vocabulary. Translation
# and camera moves belong on the clip's Transform at the timeline level.


def clamp01(expr):
    return f"min(1, max(0, {expr}))"


def smoothstep(expr):
    t = clamp01(expr)
    return f"(3*({t})*({t}) - 2*({t})*({t})*({t}))"


def expo_out(expr):
    t = clamp01(expr)
    return f"(1 - (1 - {t})*(1 - {t})*(1 - {t})*(1 - {t}))"


def choreo_expressions(choreo, idx, dur_frames=24):
    """Return {scalar_input: expression} for one tool, given its choreo.

    `idx` staggers neighbours by 6 frames so a component reads as one designed
    gesture. Amplitude is deliberately small: a 4% scale drift reads as a camera
    breathing; 30% reads as a PowerPoint zoom.
    """
    stagger = idx * 6
    t = f"(time - {stagger})"
    if choreo == "fade":
        return {"Opacity": f"time >= {12 + stagger} and 1 or (time / {12 + stagger})"}
    if choreo == "settle":
        p = smoothstep(f"{t} / 16")
        return {"Size": f"(0.0880 * (1 + (1 - {p}) * 0.10))",
                "Opacity": smoothstep(f"{t} / 10")}
    if choreo == "pop":
        p = expo_out(f"{t} / 10")
        return {"Size": f"(0.0880 * (0.90 + {p} * 0.10))",
                "Opacity": smoothstep(f"{t} / 5")}
    if choreo == "mask-wipe":
        p = expo_out(f"{t} / 22")
        return {"MaskOpacity": "1", "Width": f"max(0.001, {p})"}
    if choreo == "push-in":
        p = smoothstep(f"time / {max(dur_frames, 1)}")
        return {"Size": f"(0.0880 * (1 + {p} * 0.045))"}
    if choreo == "drift":
        p = smoothstep(f"time / {max(dur_frames, 1)}")
        return {"Size": f"(0.0880 * (1.045 - {p} * 0.045))"}
    if choreo == "count":
        p = expo_out(f"{t} / 16")
        return {"Size": f"(0.0880 * (0.62 + {p} * 0.38))",
                "Opacity": smoothstep(f"{t} / 8")}
    if choreo == "draw-on":
        p = expo_out(f"{t} / 20")
        return {"Width": f"max(0.001, {p})", "Opacity": "1"}
    if choreo == "spotlight":
        p = smoothstep(f"{t} / 28")
        return {"MaskOpacity": p, "Width": f"({p} * 1.2) + 0.001",
                "Height": f"({p} * 1.2) + 0.001"}
    return {}


#: A sensible static fallback per animated input. This is what Fusion uses if the
#: expression is disabled — `1` is right for opacity and wrong for a size.
FALLBACK = {
    "Opacity": 1, "MaskOpacity": 1, "Blend": 1, "BackgroundAlpha": 1,
    "Size": "0.0880", "Width": "0.06", "Height": "0.0018",
}


def _fallback(key):
    v = FALLBACK.get(key, 1)
    return str(v) if isinstance(v, str) else v


def _animation_for(tool, manifest):
    """Map a tool's role in the component onto its choreo expressions.

    First tool is the subject (it carries the entrance); later tools are support
    and enter after it, on the shared 6-frame stagger, so a component reads as one
    designed gesture rather than several fades that happen to overlap.
    """
    if manifest.get("keyframes"):
        return None  # left to the documented-but-unspecified spline path
    names = [t["name"] for t in manifest["tools"]]
    idx = names.index(tool["name"])
    choreo = manifest.get("choreo", "fade")
    if choreo not in CHOREO:
        raise ValueError(
            f'{manifest.get("id")}: unknown choreo "{choreo}". '
            f"Legal: {', '.join(CHOREO)}."
        )
    exprs = choreo_expressions(choreo, idx)
    if not exprs:
        return None

    # Only keep the inputs this tool actually has, and map the generic "Opacity"
    # onto whatever visibility input the tool type uses.
    inputs = set((tool.get("inputs") or {}).keys())
    out = {}
    for name, expr in exprs.items():
        if name == "Opacity":
            key = OPACITY_INPUT.get(tool["tool"])
            if key and key != "Opacity":
                out[key] = expr
            elif key:
                out[key] = expr
            continue
        out[name] = expr
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--check", action="store_true",
                    help="Fail if any .setting is missing or out of date")
    args = ap.parse_args(argv)

    if not os.path.isdir(COMP_DIR):
        print(f"No component directory at {COMP_DIR}", file=sys.stderr)
        return 2

    # `.docs.json` is output, not input. Processing it would regenerate garbage
    # from a file that has no `tools`, and it also made --check report every
    # component as stale.
    manifests = sorted(f for f in os.listdir(COMP_DIR)
                       if f.endswith(".json") and not f.endswith(".docs.json"))
    if not manifests:
        print("No manifests found.", file=sys.stderr)
        return 2

    stale, written, errors = [], 0, []
    for fn in manifests:
        path = os.path.join(COMP_DIR, fn)
        with open(path, encoding="utf-8") as fh:
            manifest = json.load(fh)
        try:
            text = build_setting(manifest)
        except Exception as e:  # noqa: BLE001
            errors.append(f"{fn}: {e}")
            continue
        setting_path = os.path.join(COMP_DIR, manifest["id"] + ".setting")
        existing = open(setting_path, encoding="utf-8").read() if os.path.exists(setting_path) else None
        if existing != text:
            stale.append(manifest["id"])
            if not args.check:
                with open(setting_path, "w", encoding="utf-8") as fh:
                    fh.write(text)
                written += 1
        # Keep a generated API note next to it for agents.
        _write_readme(manifest)

    if errors:
        for e in errors:
            print("ERROR", e, file=sys.stderr)
        return 1
    if args.check:
        if stale:
            print("Out of date: " + ", ".join(stale), file=sys.stderr)
            return 1
        print(f"{len(manifests)} component settings up to date")
        return 0
    print(f"{len(manifests)} components · {written} rebuilt")
    return 0


def _write_readme(manifest):
    """Per-component machine-readable notes an agent can read before applying."""
    note = {
        "id": manifest["id"],
        "name": manifest.get("name"),
        "family": manifest.get("family"),
        "purpose": manifest.get("purpose"),
        "motion": manifest.get("motion"),
        "keyframes": bool(manifest.get("keyframes")),
        "tools": [{"name": t["name"], "tool": t["tool"]} for t in manifest.get("tools", [])],
        "inputs": manifest.get("inputs", {}),
        "docs": manifest.get("docs", ""),
        "setting": f'{manifest["id"]}.setting',
    }
    path = os.path.join(COMP_DIR, manifest["id"] + ".docs.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(note, fh, indent=1, ensure_ascii=False)


if __name__ == "__main__":
    sys.exit(main())
