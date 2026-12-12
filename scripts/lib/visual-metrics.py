#!/usr/bin/env python3
"""visual-metrics.py — objective measurements on RENDERED frames.

This script exists because an agent grading its own video from source code or
from three hand-picked screenshots will always conclude that it did well. These
numbers are what the scorecard gets checked against: if the measurement says
four scenes are near-duplicates, the review cannot claim a 9/10 for variety and
still pass.

Reads a manifest on argv[1]:
  {
    "frames": [{ "id": "...", "t": 12.5, "path": "/tmp/x.jpg", "scene": "gap", "phase": "settle" }],
    "safe":  { "x": 72, "y": 150 },
    "captionBand": 0.15,
    "palette": ["#FBF3EE", "#FFFFFF", "#2E0D08", "#7C5A50", "#C02028", "#8E1218", "#A65D17"]
  }

Writes JSON on stdout. Every value is a measurement, not a judgement — the
judgement lives in scripts/lib/critique-rules.mjs so it can be tested.
"""
import json
import sys

import numpy as np
from PIL import Image


def load(path):
    im = Image.open(path).convert("RGB")
    return np.asarray(im, dtype=np.float32) / 255.0


def rgb_to_hsv(rgb):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = rgb.max(axis=-1)
    mn = rgb.min(axis=-1)
    d = mx - mn
    v = mx
    s = np.where(mx > 0, d / np.maximum(mx, 1e-6), 0.0)
    h = np.zeros_like(mx)
    nz = d > 1e-6
    idx = (mx == r) & nz
    h[idx] = ((g[idx] - b[idx]) / d[idx]) % 6
    idx = (mx == g) & nz
    h[idx] = ((b[idx] - r[idx]) / d[idx]) + 2
    idx = (mx == b) & nz
    h[idx] = ((r[idx] - g[idx]) / d[idx]) + 4
    return h * 60.0, s, v


def border_ring(rgb, frac=0.03):
    h, w, _ = rgb.shape
    bx = max(1, int(w * frac))
    by = max(1, int(h * frac))
    return np.concatenate([
        rgb[:by].reshape(-1, 3), rgb[-by:].reshape(-1, 3),
        rgb[:, :bx].reshape(-1, 3), rgb[:, -bx:].reshape(-1, 3),
    ])


def background(rgb):
    """Modal background colour from the border ring.

    A film's ground colour lives at the edge of the frame far more often than in
    the middle, and using the ring (not a corner sample) survives a wash that
    only covers one side.
    """
    ring = border_ring(rgb)
    q = np.round(ring * 32).astype(np.int32)
    keys, counts = np.unique(q, axis=0, return_counts=True)
    top = keys[np.argmax(counts)]
    return top / 32.0


def gradient(gray):
    gy, gx = np.gradient(gray)
    return np.hypot(gx, gy)


def phash(gray, size=8):
    im = Image.fromarray((np.clip(gray, 0, 1) * 255).astype(np.uint8)).resize((size * 4, size * 4), Image.LANCZOS)
    small = np.asarray(im.resize((size, size), Image.LANCZOS), dtype=np.float32)
    med = np.median(small)
    bits = (small > med).flatten()
    return "".join("1" if b else "0" for b in bits)


def frame_metrics(path, safe, caption_band):
    rgb = load(path)
    h, w, _ = rgb.shape
    gray = rgb @ np.array([0.299, 0.587, 0.114], dtype=np.float32)

    # "Ink" is LOCAL contrast, not distance from one global background colour.
    # A global modal background fails on the two hardest frames in this brand:
    # dark type on an ink card (delta too small) and a warm wash running across
    # half the frame (the mode is wrong for the other half). Comparing each
    # pixel to a heavily blurred version of itself measures what a viewer
    # actually sees: detail against its own neighbourhood.
    k = max(3, int(min(h, w) * 0.05) | 1)
    local_bg = np.asarray(
        Image.fromarray((np.clip(gray, 0, 1) * 255).astype(np.uint8)).filter(__import__("PIL.ImageFilter", fromlist=["x"]).BoxBlur(k)),
        dtype=np.float32) / 255.0
    delta = np.abs(gray - local_bg)
    fg = delta > 0.055
    ink = float(fg.mean())

    grad = gradient(gray)
    edge = float(np.clip(grad.mean() * 4.0, 0, 1))

    ys, xs = np.nonzero(fg)
    if len(xs) > 40:
        bbox = [float(xs.min() / w), float(ys.min() / h), float(xs.max() / w), float(ys.max() / h)]
        centroid = [float(xs.mean() / w), float(ys.mean() / h)]
    else:
        bbox = [0.0, 0.0, 0.0, 0.0]
        centroid = [0.5, 0.5]

    # --- text clipping: high-frequency detail inside the platform safe margin ---
    # A wash or gradient can legally run to the edge; type cannot. Gradients are
    # low-frequency, so they do not trigger this. Threshold is deliberately high
    # so grain and anti-aliasing noise do not read as clipped type.
    # Text = local contrast AND meaningful luma separation from a generous
    # neighbourhood (a 5% blur). Measuring raw gradient energy in the margin
    # flags panel seams and washes, which are legal full-bleed design; measuring
    # it on the text mask flags only type that a phone's UI would sit on top of.
    # Text, not texture. The 5%-blur comparison picks up paper grain (fine,
    # high-contrast speckle) and would report the frame's own texture as clipped
    # type in every scene. A 12%-blur neighbourhood is larger than a glyph stem
    # and smaller than a text block, so only marks that are genuinely part of a
    # type mass survive.
    k2 = max(5, int(min(h, w) * 0.12) | 1)
    wide_bg = np.asarray(
        Image.fromarray((np.clip(gray, 0, 1) * 255).astype(np.uint8)).filter(
            __import__("PIL.ImageFilter", fromlist=["x"]).BoxBlur(k2)),
        dtype=np.float32) / 255.0
    sep = np.abs(gray - wide_bg)
    text = (delta > 0.075) & (sep > 0.20)
    # Depth, in pixels, that text reaches past the safe line. A percentage of
    # the band is unreadable (3% of a 72px band is 2px — a border radius, not a
    # defect). Depth is the number a designer would quote, and it maps directly
    # to a CSS padding fix.
    # A photograph has edges in its margins too: the frame of a window, a
    # skirting board, a door jamb. Those are PICTURE, not type, and flagging them
    # as clipped copy teaches the agent that this gate cries wolf — which is
    # worse than not having it, because a real clip then gets waved through.
    #
    # Type is the only thing in these films that is drawn at full contrast
    # against a smooth neighbourhood AND is achromatic at the extremes: the
    # system's ink is either near-white on a photo or near-black on canvas.
    # Texture and architecture sit in between, at mid luminance.
    extreme = (gray > 0.80) | (gray < 0.24)
    text = (delta > 0.075) & (sep > 0.20) & extreme

    sx = max(2, int(safe["x"] * w / 1080.0))
    sy = max(2, int(safe["y"] * h / 1920.0))

    def intrusion(mask, axis, edge, band):
        """How many px into `band` the content reaches, from `edge` ('min'/'max').

        Returns 0 when the content does not enter the band at all, and a value
        up to `band` when it runs the whole way to the frame border. The band is
        measured on one axis and the projection is taken on the other — mixing
        those up makes a panel edge look like 720px of intruding type.
        """
        if mask.size == 0 or not mask.any():
            return 0.0
        prof = mask.any(axis=axis)                    # length = extent on `axis`
        hits = np.nonzero(prof)[0]
        if hits.size == 0:
            return 0.0
        if edge == "min":
            return float(max(0, band - hits.min()))
        return float(max(0, hits.max() - (prof.size - band - 1)))

    d_top = intrusion(text[:sy, :], 0, "min", sy)       # rows 0..sy
    d_bottom = intrusion(text[h - sy:, :], 0, "max", sy)
    d_left = intrusion(text[:, :sx], 1, "min", sx)
    d_right = intrusion(text[:, w - sx:], 1, "max", sx)
    edge_type = float(max(d_top, d_bottom, d_left, d_right))

    # Frame border: zero tolerance, because content there is physically cropped.
    bx = max(2, int(w * 0.012)); by = max(2, int(h * 0.012))
    touch = float(max(intrusion(text[:by, :], 0, "min", by), intrusion(text[-by:, :], 0, "max", by),
                      intrusion(text[:, :bx], 1, "min", bx), intrusion(text[:, -bx:], 1, "max", bx)))

    # --- palette compliance -------------------------------------------------
    hsv_h, hsv_s, _ = rgb_to_hsv(rgb)
    # Brand hues: red 345-360 / 0-14, gold 18-42. Everything else must be
    # desaturated (ink, browns, greys). Blue/cyan/purple at any saturation is a
    # brand violation and is the signature of an AI default gradient.
    sat = hsv_s > 0.35
    hue = hsv_h
    red = ((hue >= 340) | (hue <= 16)) & sat
    gold = (hue >= 18) & (hue <= 44) & sat
    off = sat & ~red & ~gold
    palette_violation = float(off.mean())

    # --- captions ------------------------------------------------------------
    band = rgb[int(h * (1 - caption_band)):, :] if caption_band > 0 else None
    if band is not None and band.size:
        band_bg = background(rgb)
        band_delta = np.abs(band - band_bg).sum(axis=-1) / 3.0
        caption_ink = float((band_delta > 0.14).mean())
        caption_contrast = float(np.clip(band_delta.max(), 0, 1))
    else:
        caption_ink = 0.0
        caption_contrast = 0.0

    # A frame is "empty" only when there is nothing dense anywhere in it. The
    # top decile of local contrast catches a single small element (a mark, a
    # numeral) that a whole-frame average would drown.
    dense = float((delta > 0.18).mean())
    flat = bool(dense < 0.0015 and ink < 0.02)

    return {
        "ink": round(ink, 5),
        "edge": round(edge, 5),
        "luma": round(float(gray.mean()), 4),
        "bbox": [round(v, 4) for v in bbox],
        "centroid": [round(v, 4) for v in centroid],
        "edgeInSafeMargin": round(edge_type, 3),   # px of text past the safe line
        "intrusionSides": {"top": round(d_top, 2), "bottom": round(d_bottom, 2),
                           "left": round(d_left, 2), "right": round(d_right, 2)},
        "edgeAtFrameBorder": round(touch, 6),
        "paletteViolation": round(palette_violation, 6),
        "captionInk": round(caption_ink, 5),
        "captionContrast": round(caption_contrast, 4),
        "flat": flat,
        "dense": round(dense, 5),
        "phash": phash(gray),
        # Coarse 8x8 luma grid. A localised change (a digit ticking over, one
        # word landing) moves a couple of cells; a tear or flash moves most of
        # the grid. Callers use this to tell motion from a glitch.
        "tiles": [round(float(v), 3) for v in
                  np.asarray(Image.fromarray((gray * 255).astype(np.uint8))
                             .resize((8, 8), Image.BOX), dtype=np.float32).ravel() / 255.0],
    }


def hamming(a, b):
    return sum(1 for x, y in zip(a, b) if x != y)


def main():
    spec = json.loads(sys.argv[1])
    safe = spec.get("safe") or {"x": 72, "y": 150}
    band = float(spec.get("captionBand") or 0.0)
    frames = []
    for item in spec["frames"]:
        try:
            m = frame_metrics(item["path"], safe, band)
        except Exception as exc:  # a corrupt frame must not kill the audit
            m = {"error": str(exc)}
        m.update({"id": item["id"], "t": item["t"], "scene": item.get("scene"),
                  "phase": item.get("phase"), "photographic": bool(item.get("photographic"))})
        frames.append(m)

    # --- near-duplicate compositions ---------------------------------------
    dupes = []
    for i in range(len(frames)):
        for j in range(i + 1, len(frames)):
            a, b = frames[i], frames[j]
            if "phash" not in a or "phash" not in b:
                continue
            # Only settled frames describe a composition; two mid-entrance
            # frames are similar because they are both mostly empty.
            if a.get("phase") != "settle" or b.get("phase") != "settle":
                continue
            if (a.get("ink") or 0) < 0.02 or (b.get("ink") or 0) < 0.02:
                continue
            d = hamming(a["phash"], b["phash"])
            if d <= 4 and a.get("scene") != b.get("scene"):
                dupes.append({
                    "a": a["id"], "b": b["id"], "aScene": a.get("scene"), "bScene": b.get("scene"),
                    "aT": a["t"], "bT": b["t"], "distance": d,
                })

    # --- flicker / dip between consecutive motion frames -------------------
    motion = [f for f in frames if f.get("phase") == "motion" and "phash" in f]
    motion.sort(key=lambda f: f["t"])
    jumps = []
    for a, b in zip(motion, motion[1:]):
        d = hamming(a["phash"], b["phash"])
        if d < 26:
            continue
        # Frames that sit inside a scene's own transition window are the scene
        # arriving, not a glitch: the whole frame legitimately changes at once
        # (that is what a wipe is). The caller marks them `inTransition`, and
        # they are excluded from the frame-wide test below.
        if a.get("inTransition") or b.get("inTransition"):
            continue
        # A whole-frame hash is dominated by whatever changed most, so a single
        # changing element reads exactly like a glitch: a numeral counting 0→9
        # scored 29/64 and a mask sweeping the frame scored 36/64, and both were
        # flagged as "flash or mask tearing". A tear/glitch changes the frame
        # EVERYWHERE; localised motion — a digit, a word, one card row — does
        # not. Compare the per-tile energy of the frame-to-frame difference and
        # keep only jumps that touch a large share of the grid.
        if "tiles" in a and "tiles" in b:
            ta, tb = np.array(a["tiles"]), np.array(b["tiles"])
            changed = int((np.abs(ta - tb) > 0.18).sum())
            spread = changed / float(ta.size)
            if spread < 0.45:
                continue  # localised change: content animating, not tearing
        jumps.append({"aT": a["t"], "bT": b["t"], "distance": d,
                      "spread": round(float(spread), 3) if "tiles" in a else None})

    out = {
        "frames": frames,
        "duplicates": dupes,
        "jumps": jumps,
        "summary": {
            "frameCount": len(frames),
            "flatFrames": [f["id"] for f in frames if f.get("flat")],
            "paletteViolationMax": max([f.get("paletteViolation", 0) for f in frames] or [0]),
            "edgeInSafeMarginMax": max([f.get("edgeInSafeMargin", 0) for f in frames] or [0]),
            "edgeAtFrameBorderMax": max([f.get("edgeAtFrameBorder", 0) for f in frames] or [0]),
            "inkMin": min([f.get("ink", 0) for f in frames] or [0]),
            "inkMax": max([f.get("ink", 0) for f in frames] or [0]),
        },
    }
    sys.stdout.write(json.dumps(out))


if __name__ == "__main__":
    main()
