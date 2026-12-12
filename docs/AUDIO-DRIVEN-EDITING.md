# Audio-driven editing

The workflow the kit is built around: the narration exists first, and the video
is constructed around its actual shape.

```
URL ──► fetch ──► analyse ──► align ──► plan ──► render ──► inspect
```

## 1 · Ingest

```bash
npm run fetch-audio -- my-film https://example.com/narration.wav
```

What it does, in order:

1. Downloads with redirects. If the response is HTML rather than audio, it stops
   and explains exactly which link form to use (Drive `uc?export=download`,
   Dropbox `?raw=1`, object-store URL). It never pretends a failure succeeded.
2. Sniffs the bytes and the `content-type`; rejects a web page.
3. Writes `audio/narration.<ext>` — the original, untouched.
4. Decodes it with FFmpeg to prove it is real audio, and refuses anything under
   1.5s.
5. Writes `audio/narration-normalised.wav` (mono, 24 kHz, PCM16) for stable
   analysis. Both files stay.

Links that need authentication (private Drive, a logged-in page, an expiring
token) cannot be fetched from an isolated machine. The script says so and asks
for a direct link — it does not attempt to work around authentication.

## 2 · Analyse

```bash
npm run analyze -- my-film
```

`analysis/audio.json`:

```jsonc
{
  "duration": 47.26,
  "speech":  [{ "start": 0, "end": 46.9 }],       // measured
  "silences": [ { "start": 46.9, "end": 47.26 } ],
  "pauses":  [ { "start": 5.32, "end": 5.4, "len": 0.08 } ],  // ≥0.25s
  "emphasis": [3.4, 9.1, …],                       // loudness peaks
  "energy":  [ { "t": 0, "rms": -21.4 }, … ],      // 2s blocks
  "rmsMedian": -23.1,
  "envelope": { "frameSec": 0.02, "values": [...] }
}
```

Methods: `silencedetect` at −38 dB / 0.32s; `astats` RMS per 20ms frame for the
envelope and emphasis peaks; speech regions are the complement of silence.

**Use it for**: `plan.duration`, deciding where silence is intentional, finding
free beats at pauses, and pacing visual density against the energy curve.

## 3 · Align

```bash
npm run align -- my-film
```

Two paths, in order:

**A. ASR (preferred).** `faster-whisper` (tiny, CPU) transcribes with word
timestamps. Because ASR spells things its own way ("1147", "follow -up"), the
result is reconciled against `script/narration.txt` with a sequence alignment
(match 2 / near-match 0.8 / substitution −0.6 / gap −1). The output is **exact
timing with the written spelling** — the best of both.

**B. Estimation.** If ASR is absent: distribute the script's words across the
measured speech regions by syllable weight, snap sentence-final words to detected
pause starts. Phrase boundaries stay reliable; individual words are approximate.
The file records `source: "estimate"` and `exact: false`, and the tooling adjusts
its advice accordingly.

Outputs:

- `align/words.json` — `{ text, start, end }[]`
- `align/segments.json` — phrase-level segments split on punctuation, pauses
  ≥0.42s, and 7s length

## 4 · Plan against it

```jsonc
{ "duration": 47.26,
  "audio": "audio/narration.wav",
  "captions": { "enabled": true, "style": "word", "maxWords": 5 },
  "scenes": [
    { "id": "hook", "card": "hero",    "at": 0     },
    { "id": "turn", "card": "chapter", "at": 29.24 }
  ] }
```

`at` values are read from `align/segments.json`. Named anchors are available for
readability: declare `anchors: { "turn": 29.24 }` and use
`"at": { "anchor": "turn", "offset": -0.1 }`.

The runtime derives each scene's length from the next scene's start, so there
are no explicit durations to keep in sync.

## 5 · Render and verify

```bash
node scripts/preflight.mjs my-film && python3 scripts/run_demo.py --render && node scripts/inspect.mjs my-film
```

`render` re-reads the audio duration with FFprobe and uses it if it disagrees
with the plan (warning loudly). Frames are captured at each timeline position,
encoded to H.264, and the narration is muxed in with `loudnorm I=-16 TP=-1.5`.

## 6 · What the kit will not do

- speed up, shorten or cut the narration;
- remove breaths or pauses;
- regenerate the voice;
- guess at a word's timing and present it as measured.

If the audio needs changing, that is the user's decision, made explicitly.
