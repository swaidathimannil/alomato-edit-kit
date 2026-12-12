#!/usr/bin/env python3
"""Previsualise a Resolve timeline without Resolve.

WHY THIS EXISTS
---------------
The renderer is DaVinci Resolve and this machine has none. That is a real limit
and it must not be papered over: nothing here is a render, and the frames are
composited from stills, not from Fusion. What this DOES do is answer the question
that actually failed the previous system — *is this a sequence of pictures, or a
sequence of posters?* — by assembling one frame per scene from the real assets,
at the real timings, with the real type, so the sequence can be looked at and
argued with before anyone spends hours in Resolve.

It is a previsualisation (a previz), the thing film production has used for
decades: cheap, honest, and only as good as the plan. If the plan is a deck of
posters the contact sheet will show a deck of posters.

Usage:
    python3 scripts/previz.py <project> [--out out/previz]
    python3 scripts/previz.py <project> --motion   # also write a mouth-motion strip
"""

from __future__ import annotations

import argparse
import json
import os
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

BRAND = {
    "ink": (46, 13, 8),
    "cream": (251, 243, 238),
    "red": (192, 32, 40),
    "muted": (124, 90, 80),
}


def _font(size, bold=False, malayalam=False):
    """A real font, not a bitmap default. The kit ships Inter and Noto Sans ML."""
    candidates = []
    if malayalam:
        candidates += [
            "brand/fonts/NotoSansMalayalam-Bold.ttf",
            "brand/fonts/NotoSansMalayalam-SemiBold.ttf",
            "brand/fonts/NotoSansMalayalam-Regular.ttf",
        ]
    candidates += (
        ["brand/fonts/Inter-Bold.ttf", "brand/fonts/Inter-SemiBold.ttf"]
        if bold
        else ["brand/fonts/Inter-Regular.ttf", "brand/fonts/Inter-Medium.ttf"]
    )
    candidates += [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for rel in candidates:
        p = rel if os.path.isabs(rel) else os.path.join(ROOT, rel)
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                continue
    return ImageFont.load_default()


def cover(im, w, h):
    """Scale-and-crop to fill, the way a real edit would frame the shot."""
    sw, sh = im.size
    scale = max(w / sw, h / sh)
    im = im.resize((max(1, int(sw * scale)), max(1, int(sh * scale))), Image.LANCZOS)
    left = (im.width - w) // 2
    top = (im.height - h) // 2
    return im.crop((left, top, left + w, top + h))


def grade(im, family, style):
    """A per-family grade, so a sequence does not read as one flat palette."""
    if family in ("footage", "human"):
        # Cinematic: lift the shadows a touch, warm the highlights, vignette.
        im = im.point(lambda v: int(min(255, v * 1.04 + 6)))
    elif family == "interface":
        im = im.point(lambda v: int(v * 0.88 + 14))
    elif family in ("typography", "data", "diagram", "metaphor", "brand"):
        # A graphic moment: darken and cool the ground hard, but keep a trace of
        # the photograph so the frame is still a place and not a gradient. The
        # reference film got this part right — it was the *lack of anything else*
        # that made it a poster.
        im = im.convert("L").convert("RGB")
        im = Image.blend(im, Image.new("RGB", im.size, BRAND["ink"]), 0.72)
        im = im.point(lambda v: int(min(255, v * 1.15)))
    # Vignette — cheap depth, and it keeps type legible over any shot.
    w, h = im.size
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    d.ellipse((-w * 0.25, -h * 0.35, w * 1.25, h * 1.35), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(max(w, h) // 12))
    dark = Image.new("RGB", (w, h), tuple(int(c * 0.55) for c in BRAND["ink"]))
    return Image.composite(im, dark, mask)


def overlay_for(scene, w, h, asset_img):
    """The graphic a scene's component would put on this frame."""
    out = asset_img
    d = ImageDraw.Draw(out, "RGBA")
    fam = scene["family"]
    text = (scene.get("text") or "").strip()
    pad = int(w * 0.075)

    if fam == "typography" and text:
        # The one place type is allowed to be the image.
        size = int(h * 0.16) if len(text) < 12 else int(h * 0.11)
        f = _font(size, bold=True)
        lines, line = [], ""
        for word in text.split():
            trial = (line + " " + word).strip()
            if d.textlength(trial, font=f) > w - pad * 2 and line:
                lines.append(line)
                line = word
            else:
                line = trial
        lines.append(line)
        y = h // 2 - (len(lines) * size * 1.15) // 2
        for ln in lines:
            d.text((pad, y), ln, font=f, fill=BRAND["cream"])
            y += int(size * 1.15)

    elif fam in ("data", "diagram", "metaphor", "brand") and text:
        # A graphic moment: small label, one big claim, a hairline rule.
        d.rectangle([pad, int(h * 0.30), w - pad, int(h * 0.30) + 2],
                    fill=(*BRAND["cream"], 90))
        d.text((pad, int(h * 0.22)), (scene.get("family") or "").upper(),
               font=_font(int(h * 0.022), bold=True), fill=(*BRAND["cream"], 170))
        f = _font(int(h * 0.075), bold=True)
        d.text((pad, int(h * 0.34)), text, font=f, fill=BRAND["cream"])

    elif fam in ("footage", "human"):
        # A shot: a lower-third only if the scene names something.
        if text:
            d.rectangle([pad, int(h * 0.82), w - pad, int(h * 0.82) + 2],
                        fill=(*BRAND["cream"], 120))
            d.text((pad, int(h * 0.845)), text,
                   font=_font(int(h * 0.030), bold=True), fill=BRAND["cream"])

    elif fam == "interface" and text:
        # A device panel over the shot, not a full-bleed dashboard.
        pw, ph = int(w * 0.58), int(h * 0.30)
        px, py = (w - pw) // 2, int(h * 0.34)
        panel = Image.new("RGBA", (pw, ph), (*BRAND["cream"], 246))
        pd = ImageDraw.Draw(panel)
        pd.text((pw // 10, ph // 5), text,
                font=_font(int(ph * 0.16), bold=True), fill=BRAND["ink"])
        pd.text((pw // 10, int(ph * 0.56)), "the thread, answered",
                font=_font(int(ph * 0.10)), fill=BRAND["muted"])
        out.paste(panel, (px, py), panel)

    return out


def load_asset(project, name):
    if not name:
        return None
    manifest = json.load(open(os.path.join(project, "assets", "manifest.json"), encoding="utf-8"))
    entries = manifest["assets"] if isinstance(manifest, dict) else manifest
    for a in entries:
        if a.get("name") == name:
            p = os.path.join(project, a["file"])
            if os.path.exists(p):
                if p.lower().endswith((".webm", ".mp4", ".mov")):
                    return _video_frame(p)
                return Image.open(p).convert("RGB")
    return None


def _video_frame(path):
    """First usable frame of a video, via the ffmpeg the kit already ships."""
    import subprocess
    import tempfile
    ff = os.path.join(ROOT, "node_modules", "ffmpeg-static", "ffmpeg")
    if not os.path.exists(ff):
        return None
    tmp = tempfile.mktemp(suffix=".png")
    try:
        subprocess.run([ff, "-y", "-loglevel", "error", "-ss", "1", "-i", path,
                        "-frames:v", "1", tmp], check=True, timeout=60)
        return Image.open(tmp).convert("RGB")
    except Exception:  # noqa: BLE001
        return None


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("project")
    ap.add_argument("--out", default=None)
    ap.add_argument("--cols", type=int, default=3)
    ap.add_argument("--width", type=int, default=640,
                    help="thumbnail width; the sheet is for judging sequence, not detail")
    args = ap.parse_args(argv)

    project = args.project
    tl_path = os.path.join(project, "timeline.json")
    if not os.path.exists(tl_path):
        print(f"No timeline.json in {project} — run plan_timeline.py first.", file=sys.stderr)
        return 2
    plan = json.load(open(tl_path, encoding="utf-8"))
    scenes = plan["scenes"]

    w = args.width
    h = int(w * 9 / 16)
    cols = args.cols
    rows = (len(scenes) + cols - 1) // cols
    label_h = 30
    sheet = Image.new("RGB", (cols * w, rows * (h + label_h)), (16, 16, 16))
    draw = ImageDraw.Draw(sheet)

    missing = []
    for i, sc in enumerate(scenes):
        img = load_asset(project, sc.get("asset"))
        if img is None:
            missing.append(sc["id"])
            img = Image.new("RGB", (w, h), (28, 20, 18))
        frame = overlay_for(sc, w, h, grade(cover(img, w, h), sc["family"], sc.get("style")))
        x, y = (i % cols) * w, (i // cols) * (h + label_h)
        sheet.paste(frame, (x, y + label_h))
        t = f'{sc["start"]:5.2f}s  {sc["id"]}  ·  {sc["family"]}'
        draw.text((x + 8, y + 7), t, font=_font(14), fill=(200, 200, 200))

    outdir = args.out or os.path.join(project, "out", "previz")
    os.makedirs(outdir, exist_ok=True)
    dest = os.path.join(outdir, "sequence.jpg")
    sheet.save(dest, quality=90)

    print(json.dumps({
        "previz": dest,
        "scenes": len(scenes),
        "resolution": f"{sheet.width}x{sheet.height}",
        "missingAssets": missing,
        "note": "PREVIZ — stills composited from the plan's assets, NOT a Resolve render. "
                "It proves the sequence has pictures in it; it cannot prove the motion.",
    }, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
