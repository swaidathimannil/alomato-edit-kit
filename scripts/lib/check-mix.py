#!/usr/bin/env python3
"""check-mix.py — measure what a sound effect actually contributes to a mix.

Why subtraction: comparing peaks or local means of the delivered mix against the
narration cannot answer "is the cue there?" when the narration itself peaks at
0 dBFS and the effect sits 12-20 dB below it. The honest measurement is the
residual — subtract the narration stem from the delivered mix at the best
alignment/gain and look at what is left. Leftover energy at a cue's timestamp is
the cue. Leftover energy *everywhere* is a music bed.

Inputs (JSON on argv[1]):
  { "mix": "...mp4|wav", "narration": "...wav", "duration": 47.26,
    "cues": [{ "id": "msg-in", "at": 33.86, "category": "notification" }, ...],
    "ambience": [{ "id": "room", "at": 0, "maxDur": 20 }] }

Output: JSON on stdout
  { ok, narrationGainDb, residualFloorDb, cues: [{id, at, snrDb, present}],
    bedDb, bedVerdict, problems: [] }

No scipy, no external service — FFmpeg for decode, numpy for the arithmetic.
"""
import json
import subprocess
import sys
import tempfile
import os
import math

import numpy as np

FFMPEG = os.environ.get("ALO_FFMPEG", "ffmpeg")
SR = 16000          # plenty for energy measurement, and 3x faster to decode
WIN = 0.05          # 50 ms analysis frames


def decode(path):
    """Decode any file to mono float32 at SR, whole duration."""
    with tempfile.NamedTemporaryFile(suffix=".f32", delete=False) as f:
        tmp = f.name
    try:
        subprocess.run(
            [FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", path,
             "-vn", "-map", "0:a:0", "-ac", "1", "-ar", str(SR),
             "-f", "f32le", tmp],
            check=True,
        )
        return np.fromfile(tmp, dtype=np.float32)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def rms_db(x):
    if x.size == 0:
        return -120.0
    v = float(np.sqrt(np.mean(np.square(x.astype(np.float64)))))
    return -120.0 if v <= 1e-9 else 20.0 * math.log10(v)


def envelope(x, win=WIN):
    n = max(1, int(win * SR))
    frames = len(x) // n
    if frames == 0:
        return np.array([rms_db(x)])
    trimmed = x[: frames * n].reshape(frames, n).astype(np.float64)
    e = np.sqrt(np.mean(trimmed ** 2, axis=1))
    return 20.0 * np.log10(np.maximum(e, 1e-9))


def main():
    spec = json.loads(sys.argv[1])
    mix = decode(spec["mix"])
    narr = decode(spec["narration"])
    duration = float(spec.get("duration") or len(mix) / SR)

    n = min(len(mix), int(duration * SR))
    mix = mix[:n]
    narr = narr[:n] if len(narr) >= n else np.pad(narr, (0, n - len(narr)))

    cues = spec.get("cues", [])
    ambience = spec.get("ambience", [])

    # ---- 1. Estimate the delivery gain applied to the narration ------------
    # loudnorm changes level, so a fixed gain is fitted over the whole file by
    # least squares, then refined on cue-free regions only.
    cue_mask = np.zeros(n, dtype=bool)
    for c in cues + ambience:
        s = int(max(0, c["at"]) * SR)
        e = int(min(duration, c["at"] + float(c.get("maxDur") or 2.0)) * SR)
        cue_mask[s:e] = True
    free = ~cue_mask
    # Skip near-silence so the fit is not dominated by room tone.
    speechy = np.abs(narr) > (np.max(np.abs(narr)) * 0.02)
    sel = free & speechy
    if sel.sum() < SR // 2:
        sel = speechy if speechy.sum() > SR // 2 else np.ones(n, dtype=bool)
    denom = float(np.dot(narr[sel].astype(np.float64), narr[sel].astype(np.float64)))
    gain = float(np.dot(mix[sel].astype(np.float64), narr[sel].astype(np.float64)) / denom) if denom > 0 else 1.0
    gain = max(0.05, min(4.0, gain))
    gain_db = 20.0 * math.log10(gain)

    residual = mix.astype(np.float64) - gain * narr.astype(np.float64)

    # ---- 2. Baselines ------------------------------------------------------
    # floor: residual level where there is definitely no cue and no speech
    quiet = (~speechy) & free
    floor_db = rms_db(residual[quiet]) if quiet.any() else -90.0
    # reference: how loud the narration is, so "present" is relative to the bed
    # a listener is actually hearing under the cue.
    narr_ref_db = rms_db(gain * narr.astype(np.float64))

    env_r = envelope(residual)
    frame_t = np.arange(len(env_r)) * WIN

    def window_env(t, dur):
        i0 = int(max(0, t) / WIN)
        i1 = max(i0 + 1, int(min(duration, t + dur) / WIN))
        return env_r[i0:i1]

    # ---- 3. Per-cue SNR ----------------------------------------------------
    out_cues = []
    for c in cues:
        dur = float(c.get("window") or min(0.6, float(c.get("maxDur") or 0.6)))
        seg = window_env(c["at"], dur)
        peak = float(np.max(seg)) if seg.size else floor_db
        snr = peak - floor_db
        # Relative to the words playing underneath it. A cue 6 dB under the
        # narration is audible; 20 dB under is decoration.
        under = envelope(gain * narr.astype(np.float64))[int(max(0, c["at"]) / WIN):][:seg.size]
        under_db = float(np.max(under)) if under.size else narr_ref_db
        rel = peak - under_db
        out_cues.append({
            "id": c["id"], "at": c["at"], "category": c.get("category"),
            "snrDb": round(snr, 1), "vsNarrationDb": round(rel, 1),
            "snr": snr, "rel": rel,
            "present": snr > 6.0,
        })

    # ---- 4. Bed detection (the "is there music?" question) -----------------
    # A music bed is continuous energy in the narration's gaps. Measure the
    # residual in the gaps between speech, away from every cue.
    speech_env = envelope(gain * narr.astype(np.float64))
    thresh = np.percentile(speech_env, 30) + 6.0
    gaps = speech_env < thresh
    gap_only = gaps.copy()
    for c in cues + ambience:
        i0 = int(max(0, c["at"]) / WIN)
        i1 = int(min(duration, c["at"] + float(c.get("maxDur") or 2.0)) / WIN)
        gap_only[i0:i1] = False
    # Ambience is allowed in gaps, so measure bed elsewhere.
    bed_db = float(np.median(env_r[gap_only])) if gap_only.any() else floor_db
    bed_above_floor = bed_db - floor_db
    # Speech is the reference: a bed within 25 dB of speech in the gaps is a bed.
    bed_vs_speech = bed_db - float(np.percentile(speech_env, 90))
    # Two independent signals, because either alone gives false negatives:
    #   · the bed is clearly present relative to the residual floor, and
    #   · it is close enough under the speech that a listener hears it as music.
    # A film with no bed sits 35-45 dB under the speech; anything inside 20 dB
    # is a deliberate musical element, whatever it is called.
    if bed_vs_speech > -24:
        verdict = "bed"
    elif bed_vs_speech > -32:
        verdict = "possible-bed"
    else:
        verdict = "clean"

    problems = []
    missing = [c["id"] for c in out_cues if not c["present"]]
    if missing:
        problems.append({
            "level": "warn",
            "msg": f"cues with no measurable energy above the residual floor: {', '.join(missing)}",
        })
    too_loud = [c for c in out_cues if c["rel"] > 3.0]
    if too_loud:
        problems.append({
            "level": "fail",
            "msg": "cue(s) louder than the speech beneath them: " +
                   ", ".join(f"{c['id']} ({c['rel']:+.1f} dB)" for c in too_loud),
        })
    if verdict in ("bed", "possible-bed"):
        problems.append({
            "level": "fail",
            "msg": f"continuous audio in the gaps between phrases ({bed_db:.0f} dB, {bed_vs_speech:+.0f} dB vs speech) — that is a music bed, which is forbidden",
        })

    print(json.dumps({
        "ok": True,
        "duration": round(duration, 3),
        "narrationGainDb": round(gain_db, 2),
        "residualFloorDb": round(floor_db, 1),
        "bedDb": round(bed_db, 1),
        "bedVsSpeechDb": round(bed_vs_speech, 1),
        "bedVerdict": verdict,
        "cues": out_cues,
        "problems": problems,
    }))


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # noqa: BLE001 - the caller wants JSON, always
        print(json.dumps({"ok": False, "error": f"{type(e).__name__}: {e}"}))
        sys.exit(1)
