#!/usr/bin/env python3
"""Generate background plates for component scenes.

A Fusion title needs a clip to live on. In Resolve you would drop a solid or a
gradient generator on the track and put the title above it. The Python API has no
reliable generator insert, so the kit generates the plate with Pillow at the exact
timeline size and imports it like any other still — which the API *can* do.

**Plates are composed per family, not stamped out.** A first version produced one
dark gradient with a red hairline for every scene; a contact sheet of the film
showed thirteen indistinguishable black rectangles. That is the same "twenty
identical layouts" failure this kit exists to prevent, so each composition family
gets its own plate language:

    typography  a single light pool, top-left — the page has one source of light
    data        a low baseline grid, so figures sit on something
    diagram     a faint dot field — a field to draw connections on
    metaphor    a deep vignette with an off-centre glow
    interface   a soft panel edge, as if a surface sits just out of frame
    human       a vertical light shaft, as if from a window
    brand       a quiet centred falloff for the end card
    footage     no plate — real footage is placed instead

Everything derives from the project's own direction palette. A plate is never a
default grey: it is the film's ground tone, lit consistently.
"""

from __future__ import annotations

import json
import os

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
PROJ = os.path.join(ROOT, "projects", "resolve-demo")


def hexrgb(h):
    h = str(h).lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(int(a[i] * (1 - t) + b[i] * t) for i in range(3))


def vertical_falloff(im, top, bottom, power=1.4):
    """Band-painted vertical gradient: cheap, deterministic, no per-pixel loop.

    Must be given the real image. Drawing into a separate ImageDraw and dropping
    it silently discards the gradient, which is how the first version of this
    script produced flat plates.
    """
    W, H = im.size
    bands = 96
    for i in range(bands):
        t = (i / (bands - 1)) ** power
        ImageDraw.Draw(im).rectangle(
            [0, int(H * i / bands), W, int(H * (i + 1) / bands) + 1],
            fill=mix(top, bottom, t))


def add_glow(im, centre, radius, colour, strength=0.55):
    """A soft light pool, drawn on a separate layer and blurred."""
    W, H = im.size
    layer = Image.new("RGB", (W, H), (0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = centre
    d.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=colour)
    layer = layer.filter(ImageFilter.GaussianBlur(radius * 0.55))
    # Additive blend keeps the ground tone instead of washing it out.
    # (An earlier version pasted `Image.blend(im, ..., 0.0)` here — a no-op that
    # silently discarded every composition drawn before the glow.)
    px, lp = im.load(), layer.load()
    for y in range(0, H, 2):
        for x in range(0, W, 2):
            r, g, b = px[x, y]
            lr, lg, lb = lp[x, y]
            px[x, y] = (min(255, r + int(lr * strength)),
                        min(255, g + int(lg * strength)),
                        min(255, b + int(lb * strength)))
            if x + 1 < W:
                px[x + 1, y] = px[x, y]
            if y + 1 < H:
                px[x, y + 1] = px[x, y]


def plate_typography(W, H, ground, deep, accent, ink):
    """One light pool, upper left, and a hard accent rule. A page with one lamp."""
    im = Image.new("RGB", (W, H), deep)
    vertical_falloff(im, mix(ground, ink, 0.10), deep, power=1.8)
    add_glow(im, (int(W * 0.24), int(H * 0.20)), int(W * 0.30),
             mix(accent, ink, 0.70), 1.15)
    d = ImageDraw.Draw(im, "RGBA")
    y = int(H * 0.72)
    d.rectangle([int(W * 0.09), y, int(W * 0.09) + int(W * 0.06),
                 y + max(3, H // 360)], fill=accent + (245,))
    return im


def plate_data(W, H, ground, deep, accent, ink):
    """A baseline grid, plus one solid accent block: a chart waiting for bars."""
    im = Image.new("RGB", (W, H), mix(ground, ink, 0.05))
    vertical_falloff(im, mix(ground, ink, 0.12), mix(deep, ground, 0.25), power=1.0)
    d = ImageDraw.Draw(im, "RGBA")
    step = H // 12
    for y in range(step, H, step):
        d.line([int(W * 0.07), y, int(W * 0.93), y], fill=ink + (30,),
               width=max(1, H // 900))
    # A column of bars in the accent, low opacity: the shape of a comparison.
    base = int(H * 0.80)
    for i, h in enumerate((0.10, 0.18, 0.13, 0.30)):
        x = int(W * (0.16 + i * 0.075))
        d.rectangle([x, base - int(H * h), x + int(W * 0.038), base],
                    fill=accent + (70 + i * 22,))
    return im


def plate_diagram(W, H, ground, deep, accent, ink):
    """A dot field and connecting lines: a surface to draw relationships on."""
    im = Image.new("RGB", (W, H), deep)
    vertical_falloff(im, mix(ground, ink, 0.16), deep, power=0.9)
    d = ImageDraw.Draw(im, "RGBA")
    step = int(W / 30)
    r = max(1, W // 780)
    pts = []
    for y in range(step, H - step, step):
        for x in range(step, W - step, step):
            d.ellipse([x - r, y - r, x + r, y + r], fill=ink + (46,))
            pts.append((x, y))
    # Three connecting lines through the field.
    for i in range(3):
        a = pts[(i * 37) % len(pts)]
        b = pts[(i * 91 + 40) % len(pts)]
        d.line([a, b], fill=accent + (95,), width=max(1, H // 700))
    add_glow(im, (int(W * 0.5), int(H * 0.46)), int(W * 0.22),
             mix(accent, ink, 0.84), 0.7)
    return im


def plate_metaphor(W, H, ground, deep, accent, ink):
    """Off-centre glow, strong vignette: something is happening just out of view."""
    im = Image.new("RGB", (W, H), deep)
    add_glow(im, (int(W * 0.64), int(H * 0.38)), int(W * 0.34),
             mix(accent, ink, 0.66), 1.4)
    mask = Image.new("L", (W, H), 255)
    ImageDraw.Draw(mask).ellipse(
        [-int(W * 0.10), -int(H * 0.22), int(W * 1.10), int(H * 1.22)], fill=0)
    mask = mask.filter(ImageFilter.GaussianBlur(H // 10))
    return Image.composite(Image.new("RGB", (W, H), deep), im,
                           mask.point(lambda v: int(v * 0.92)))


def plate_interface(W, H, ground, deep, accent, ink):
    """A lit surface with a soft shelf — a place for a panel to sit, not a panel.

    A rounded rectangle covering most of the frame read as a panel itself, which
    fights the dashboard component drawn on top of it. This is the surface the
    component belongs on: bright at the top, falling away, with one accent mark.
    """
    im = Image.new("RGB", (W, H), mix(deep, ground, 0.30))
    add_glow(im, (int(W * 0.5), int(H * 0.22)), int(W * 0.46),
             mix(ground, ink, 0.34), 1.15)
    d = ImageDraw.Draw(im, "RGBA")
    # Shelf: a faint horizontal edge at the lower third, where a surface meets.
    y = int(H * 0.78)
    d.rectangle([0, y, W, H], fill=mix(deep, ground, 0.10) + (110,))
    d.line([0, y, W, y], fill=ink + (26,), width=max(1, H // 900))
    d.rectangle([int(W * 0.08), y + int(H * 0.045),
                 int(W * 0.08) + int(W * 0.07), y + int(H * 0.045) + max(2, H // 640)],
                fill=accent + (190,))
    return im


def plate_human(W, H, ground, deep, accent, ink):
    """A tall shaft of window light: a person could stand in this."""
    im = Image.new("RGB", (W, H), deep)
    vertical_falloff(im, mix(ground, ink, 0.06), deep, power=2.0)
    add_glow(im, (int(W * 0.74), int(H * 0.38)), int(W * 0.13),
             mix(ground, ink, 0.24), 1.5)
    d = ImageDraw.Draw(im, "RGBA")
    x = int(W * 0.74)
    d.rectangle([x - int(W * 0.05), int(H * 0.06), x + int(W * 0.05), int(H * 0.96)],
                fill=mix(ground, ink, 0.16) + (30,))
    d.line([x - int(W * 0.05), int(H * 0.06), x - int(W * 0.05), int(H * 0.96)],
           fill=ink + (34,), width=max(1, H // 900))
    d.line([x + int(W * 0.05), int(H * 0.06), x + int(W * 0.05), int(H * 0.96)],
           fill=ink + (34,), width=max(1, H // 900))
    return im


def plate_brand(W, H, ground, deep, accent, ink):
    """Centred falloff and one accent mark: the quietest frame in the film."""
    im = Image.new("RGB", (W, H), deep)
    add_glow(im, (int(W * 0.5), int(H * 0.46)), int(W * 0.26),
             mix(accent, ink, 0.90), 0.9)
    d = ImageDraw.Draw(im, "RGBA")
    cw = int(W * 0.010)
    cy = int(H * 0.60)
    d.rectangle([int(W * 0.5) - cw, cy, int(W * 0.5) + cw, cy + max(3, H // 400)],
                fill=accent + (240,))
    return im


BUILDERS = {
    "typography": plate_typography,
    "data": plate_data,
    "diagram": plate_diagram,
    "metaphor": plate_metaphor,
    "interface": plate_interface,
    "human": plate_human,
    "brand": plate_brand,
}


def main():
    plan_path = os.path.join(PROJ, "timeline.json")
    if not os.path.exists(plan_path):
        raise SystemExit(f"{plan_path} not found — run plan_timeline.py first.")
    plan = json.load(open(plan_path, encoding="utf-8"))
    # The plate palette comes from the project's own creative direction, not
    # from a preset style. A plan with no direction renders plates on the
    # locked brand tokens, which is a legitimate choice.
    dirn = plan.get("direction") or {}
    if isinstance(dirn, str):
        try:
            dirn = json.load(open(os.path.join(PROJ, dirn), encoding="utf-8"))
        except (OSError, ValueError):
            dirn = {}
    roles = dict(dirn.get("colour") or {})
    if not roles:
        roles = {"ground": "#FBF3EE", "ink": "#2E0D08", "accent": "#C02028",
                 "accentDeep": "#8E1218", "muted": "#7C5A50", "surface": "#FFFFFF"}

    W = plan["render"]["width"]
    H = plan["render"]["height"]
    ground = hexrgb(roles.get("ground", "#0E1116"))
    # Not every direction names a `deep` role. Falling back to `ground` made the
    # metaphor plates flat, because ground == deep cancelled every gradient.
    deep = hexrgb(roles.get("deep") or roles.get("accentDeep")) if (roles.get("deep") or roles.get("accentDeep")) else mix(ground, (0, 0, 0), 0.72)
    accent = hexrgb(roles.get("accent", "#C02028"))
    ink = hexrgb(roles.get("ink", "#F2EDE6"))

    # Plates live in assets/media with every other asset, so `file` in the
    # manifest and the file on disk follow one convention.
    outdir = os.path.join(PROJ, "assets", "media")
    os.makedirs(outdir, exist_ok=True)

    made = []
    for s in plan["scenes"]:
        if not s.get("component"):
            continue
        asset = s.get("asset")
        # Generate for a component scene whose asset is its own plate, or which
        # has no asset at all. Skipping scenes that already referenced a plate
        # made a re-run produce nothing — and the manifest rewrite then deleted
        # the existing plate records.
        if asset and asset != f'plate-{s["id"]}':
            continue
        name = f'plate-{s["id"]}'
        builder = BUILDERS.get(s["family"], plate_typography)
        im = builder(W, H, ground, deep, accent, ink)
        im.save(os.path.join(outdir, name + ".png"), optimize=True)
        made.append((name, s["id"]))

    mpath = os.path.join(PROJ, "assets", "manifest.json")
    manifest = json.load(open(mpath, encoding="utf-8"))
    regenerated = {name for name, _ in made}
    manifest["assets"] = [a for a in manifest["assets"]
                          if not (str(a.get("name", "")).startswith("plate-")
                                  and a.get("name") in regenerated)]
    for name, sid in made:
        manifest["assets"].append({
            "name": name,
            "file": f"assets/media/{name}.png",
            "query": "(generated)",
            "intent": f"background plate for component scene {sid}",
            "provider": "generated",
            "title": f"Style ground plate for {sid}",
            "source": "generated by scripts/make_plates.py from the project direction palette",
            "url": None,
            "license": "cc0",
            "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
            "attribution": None,
            "creator": "alomato-edit-kit",
            "width": W, "height": H,
            "relevance": 1.0,
            "downloadedAt": None,
            "intendedUse": "background plate behind a Fusion component",
            "kind": "generated-plate",
        })
    manifest["assets"].sort(key=lambda a: a["name"])
    json.dump(manifest, open(mpath, "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(f"{len(made)} plates generated from the project direction palette")
    if not made:
        print("  (every component scene already has a plate — nothing to do)")


if __name__ == "__main__":
    main()
