# Skill · talking-head edit

When the source is a presenter recording. The goal is the presenter's own
argument, tightened — never a different argument.

## Order of operations

1. **Analyse the source**: `ffprobe` for duration, fps, dimensions, audio;
   check the audio is clean before planning any cut.
2. **Transcribe with word timestamps** (`npm run align` works on any audio; for
   video, extract the audio track first with FFmpeg).
3. **Cut in this order, reviewing each pass:**
   - dead air at the head and tail
   - silences ≥0.6s inside a sentence (keep ≥0.25s between phrases)
   - false starts, coughs, repeated takes — **only** where the meaning survives
   - never cut inside a phrase; always cut between phrases
4. **Reframe** to the target aspect (9:16 from 16:9 needs a real crop decision,
   not a blur-pad): keep the eyes on the upper third, never crop the mouth.
5. **Captions** from the aligned words, in the project's caption style.
6. **Support with cards** — a `lower-third` for the name, `stat`/`process` where
   the presenter describes a mechanism, `ui` where they describe a screen.
7. **Preserve intent.** If a sentence is awkward but honest, keep it. If a claim
   is uncorroborated, do not add a graphic that implies evidence.

## Technical notes

- Build the cut as an FFmpeg filter graph or a concat list, driven by the
  measured silence/pause data — never by eyeballing the waveform.
- After cutting, re-transcribe or re-map word timings onto the new timeline.
  Never mix original timestamps with edited footage.
- Render the cut first as a plain video (no graphics), verify sync and pacing,
  then build cards against the new timeline.

## Cards that work over a presenter

Cards should be *overlays*, not takeovers, unless the beat is a hard turn:

- `lower-third` — name/role, or a one-line takeaway
- `stat` — only for a number the presenter actually says
- `quote` — rarely; a presenter quoting themselves is odd
- `chapter` — good at genuine section breaks

Anything full-frame hides the speaker; use at most one or two per minute, and
only where the presenter is describing something visual (a diagram, a screen).

## Do not

- do not remove the presenter's pauses entirely — they are part of how they speak
- do not "improve" their words
- do not add B-roll that implies something they did not say
- do not claim the edit preserves meaning if you cut a qualification
