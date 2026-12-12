#!/usr/bin/env python3
"""Validate the creative libraries before they are used.

A style that names a component that does not exist, or a palette that breaks the
brand, is worse than no style: the agent will apply it and the result will be
subtly wrong. This checks the style system, the component library and their
cross-references, and it is run by `install.sh`, by the tests, and by the agent
before a project starts.

    python3 resolve/lib/styles.py                 # validate + summary
    python3 resolve/lib/styles.py --list          # ids only
    python3 resolve/lib/styles.py --show <id>     # one style, fully
    python3 resolve/lib/styles.py --for "interior studio, warm, human"   # pick
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
STYLE_DIR = os.path.abspath(os.path.join(HERE, "..", "styles"))
COMP_DIR = os.path.abspath(os.path.join(HERE, "..", "fusion", "components"))

REQUIRED_KEYS = ("id", "name", "useWhen", "avoidWhen", "palette", "type",
                 "composition", "motion", "transition", "depth", "light",
                 "graphics", "components", "sound", "references")

#: Brand palette. A style may add neutrals, but it may not invent a new accent
#: hue: every Alomato film must be recognisably Alomato.
BRAND_ACCENT_HUES = (356.0, 33.0)  # brand red ≈356°, brand gold ≈33°
HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")


def load_all(directory, suffix=".json"):
    out = {}
    if not os.path.isdir(directory):
        return out
    for fn in sorted(os.listdir(directory)):
        if not fn.endswith(suffix) or fn.endswith(".docs.json"):
            continue
        with open(os.path.join(directory, fn), encoding="utf-8") as fh:
            data = json.load(fh)
        out[data.get("id") or fn[:-len(suffix)]] = data
    return out


def hex_to_hsv(h):
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (1, 3, 5))
    mx, mn = max(r, g, b), min(r, g, b)
    d = mx - mn
    if d == 0:
        hue = 0
    elif mx == r:
        hue = (60 * ((g - b) / d)) % 360
    elif mx == g:
        hue = 60 * ((b - r) / d) + 120
    else:
        hue = 60 * ((r - g) / d) + 240
    sat = 0 if mx == 0 else d / mx
    return hue, sat, mx


def validate():
    styles = load_all(STYLE_DIR, ".json")
    comps = load_all(COMP_DIR, ".json")
    problems, warnings = [], []

    if not styles:
        problems.append(f"no styles found in {STYLE_DIR}")
    if not comps:
        problems.append(f"no components found in {COMP_DIR}")

    required_families = {"typography", "human", "interface", "data",
                         "metaphor", "diagram", "brand", "footage"}
    families = {c.get("family") for c in comps.values()}
    missing_fam = required_families - families - {"footage"}
    if missing_fam:
        problems.append(f"component library does not cover families: {sorted(missing_fam)}")

    for sid, s in styles.items():
        for k in REQUIRED_KEYS:
            if k not in s:
                problems.append(f'{sid}: missing "{k}"')
        # palette must be real hex
        roles = (s.get("palette") or {}).get("roles") or {}
        if not roles:
            problems.append(f"{sid}: palette.roles is empty")
        for role, val in roles.items():
            if not HEX.match(str(val)):
                problems.append(f'{sid}: palette role "{role}" is not #RRGGBB ({val!r})')
        # accent must stay in the brand hue range
        accent = roles.get("accent")
        if accent and HEX.match(accent):
            hue, sat, _ = hex_to_hsv(accent)
            near = min(min(abs(hue - h), 360 - abs(hue - h)) for h in BRAND_ACCENT_HUES)
            if near > 14:
                problems.append(
                    f'{sid}: accent {accent} has hue {hue:.0f}°, which is not a brand '
                    f"accent (red ≈356°, gold ≈33°)")
            if sat < 0.35:
                warnings.append(f"{sid}: accent {accent} is desaturated for an accent")
        # components referenced must exist
        for cid in (s.get("components") or {}):
            if cid not in comps:
                problems.append(f'{sid}: references unknown component "{cid}"')
        # a style may not lean on a single component
        comp_map = s.get("components") or {}
        if comp_map:
            primary = [k for k, v in comp_map.items() if "primary" in str(v)]
            if len(comp_map) < 3:
                warnings.append(f"{sid}: only {len(comp_map)} components — thin for a system")
            if len(primary) == 1 and len(comp_map) > 4:
                warnings.append(f"{sid}: everything hinges on one primary component")
        # malayalam policy must be stated wherever type is defined
        t = s.get("type") or {}
        if "malayalam" in t:
            rule = str(t["malayalam"].get("rule", "")).lower()
            if "character" not in rule and "word" not in rule:
                problems.append(f"{sid}: malayalam rule must state word/line-only animation")
        else:
            warnings.append(f"{sid}: no explicit malayalam type rule")
        # forbidden lists keep a style from being a free-for-all
        if not (s.get("transition") or {}).get("forbidden"):
            warnings.append(f"{sid}: transition.forbidden is empty — no restraint stated")

    return styles, comps, problems, warnings


def pick(brief):
    """Rank styles against a plain-language brief. Explainable, like asset search."""
    styles, _, _, _ = validate()
    words = set(re.findall(r"[a-z]{3,}", brief.lower()))
    ranked = []
    for sid, s in styles.items():
        blob = " ".join(str(s.get(k, "")) for k in
                        ("useWhen", "name", "light", "composition")).lower()
        blob += " " + " ".join(str(x) for x in s.get("references", [])).lower()
        hits = sum(1 for w in words if w in blob)
        rank = hits / float(max(1, len(words)))
        ranked.append((rank, sid, s["name"], s["useWhen"]))
    ranked.sort(reverse=True)
    return ranked


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--show")
    ap.add_argument("--for", dest="brief")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args(argv)

    styles, comps, problems, warnings = validate()

    if args.list:
        for sid, s in sorted(styles.items()):
            print(f"{sid:22} {s['name']}")
        return 0

    if args.show:
        s = styles.get(args.show)
        if not s:
            print(f"No style '{args.show}'. Have: {', '.join(sorted(styles))}",
                  file=sys.stderr)
            return 1
        print(json.dumps(s, indent=1, ensure_ascii=False))
        return 0

    if args.brief:
        for rank, sid, name, use in pick(args.brief)[:4]:
            print(f"{rank:.2f}  {sid:22} {name}\n      {use}")
        return 0

    if problems:
        for p in problems:
            print("PROBLEM:", p, file=sys.stderr)
        return 1
    if warnings and not args.quiet:
        for w in warnings:
            print("warning:", w, file=sys.stderr)
    print(f"{len(styles)} styles · {len(comps)} components · cross-references clean")
    return 0


if __name__ == "__main__":
    sys.exit(main())
