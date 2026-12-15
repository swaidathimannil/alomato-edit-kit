# Skill · audio analysis & alignment

The narration is the timing authority. Every number in the plan must come from
the audio, not from an estimate.

## Pipeline

```bash
npm run fetch-audio -- <slug> <direct-url>   # download → verify → normalise
npm run analyze -- <slug>                    # → analysis/audio.json
npm run align  -- <slug>                     # → align/words.json, segments.json
```

## What `analyze` measures

| Field | Meaning | Use it for |
| --- | --- | --- |
| `duration` | exact runtime | `plan.duration` |
| `speech[]` | regions with actual speech | knowing where silence is real |
| `pauses[]` | internal gaps ≥0.25s, with length | free beats; card changes |
| `emphasis[]` | local loudness peaks | moments to punctuate visually |
| `energy[]` | RMS per 2s block | pacing: dense visuals in high-energy blocks |
| `silences[]` | every detected silence | verifying the mix is not dead |

Threshold is −38 dB / 0.32s for silences. If a narrator's room tone is louder,
pass a different noise floor by editing the constant at the top of
`scripts/analyze-audio.mjs` — and say so in `NOTES.md`.

## Alignment, honestly

`align` tries ASR first (`faster-whisper`, if installed), then reconciles the
ASR timings against `script/narration.txt` with a sequence alignment, so you get
**exact timing with the written spelling**. If ASR is unavailable it falls back
to weighted estimation snapped to measured pauses.

Check `align/words.json` → `exact`:

- `true` — word-level captions and word-anchored scenes are safe.
- `false` — anchor to `align/segments.json` (phrase boundaries are still real)
  and prefer `"captions": {"style":"block"}`.

**Install ASR when you can.** It is free, local, and takes one command:

```bash
pip install faster-whisper "av==13.1.0"     # PyAV must be 13.x for faster-whisper 1.x
```

The model (`tiny`) downloads once on first use (~75 MB) and runs on CPU. On a
47s narration it takes a few seconds.

## Reading `segments.json`

Segments are split on punctuation, on any pause ≥0.42s, and on length (≤7s) at
the largest available gap. They are the unit a plan anchors to:

```json
{ "id": "seg-07", "start": 14.46, "end": 19.8,
  "text": "The eight hours between someone showing interest and someone replying," }
```

Scene timings come from these `start` values. If a voice starts a sentence with
a 0.4s intake of breath, the segment start already accounts for it.

## The pause map is the sound designer's map

`analysis/audio.json` `pauses[]` is not only for pacing. Every entry is a window
where a transition whoosh or a UI tick can sit **without touching a word**:

```bash
node -e "const a=require('./projects/<slug>/analysis/audio.json');
  console.log(a.pauses.filter(p=>p.len>0.35).map(p=>p.start.toFixed(2)).join(' '))"
```

A cue landing in a pause is free. A cue landing mid-word must be 6 dB quieter to
avoid muddying the consonant, which usually makes it pointless. Prefer the pause.

`npm run sfx -- events <slug>` gives the visual side of the same timeline; place
cues where a *pause* and an *event* overlap. That intersection is the whole job.

## What you may and may not do to audio

- **May**: convert to mono/24 kHz for analysis, normalise loudness at encode
  (`loudnorm I=-16 TP=-1.5`), mix licensed sound effects *around* it, trim nothing.
- **May not**: speed up, shorten pauses, cut words, remove breaths, or
  regenerate the narration. Those change the performance the user approved.
- If the audio has a genuine defect (long dead air at the top, a clipped word),
  **say so and ask**. Do not silently fix it.

## When timing and script disagree

If the plan's duration and the audio's duration differ by more than 0.25s,
`render` uses the audio and warns. That is correct: the words exist, the plan
was wrong. Update `plan.duration` from `analysis/audio.json` and re-run
preflight.

## Storage

The normalised WAV is the working copy; the original stays next to it. Once the
final render exists, the normalised copy can be regenerated and may be deleted
if space is tight — note it in `NOTES.md`. Never delete the original narration.
