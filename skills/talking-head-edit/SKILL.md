# Skill · talking-head edit

When the source is a presenter recording — a camera take, someone reading a
script, an existing cut that has to become professional. The goal is the
presenter's own argument, tightened — never a different argument. This is the
EDIT job (see `AGENTS.md` · "The three jobs this kit takes"); the MAKE
pipeline does not apply to it, but every quality gate does.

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
7. **Grade** — the glow pass (below).
8. **Sound** — cues for edit events, room tone under cuts (below).
9. **Preserve intent.** If a sentence is awkward but honest, keep it. If a claim
   is uncorroborated, do not add a graphic that implies evidence.

## Long-form (≈3min and up): cut for retention, not endurance

A long talking-head video fails the way long text fails — the middle drifts.
The edit is the retention mechanism; the words are not changed to do it.

- **The hook is still the first 20 seconds.** Cold-open on the sharpest
  sentence you found in the transcript if the recorded open is a throat-clear.
  The presenter's greeting is the first thing cut.
- **A pattern interrupt at least every ~40 seconds**: a punch-in (a real
  reframe, not a digital zoom artifact), a card that carries a number or a
  screen the presenter mentions, a chapter marker, a cutaway to something they
  are describing. If nothing new enters the frame for a minute, the edit has
  stopped, regardless of how good the sentence is.
- **Chapters are beats.** Each chapter re-opens with its own first frame
  carrying its subject — a lower-third, a card, a change of framing — so a
  viewer scrubbing the timeline lands inside an idea, not mid-word.
- **Density alternates** exactly as in a made film: a dense run of cards
  exhausts, two airy minutes stall. Read the beat sheet as a sequence.
- **The last 30 seconds get the same attention as the first 30** — the close
  is where the CTA lives, and a clipped tail is the most common delivery
  defect.

## The grade — where "glowing" comes from

Supplied footage is almost never shot in the brand's light. The grade closes
that gap; it is not a filter.

- Work from `direction.json`: the film's `colour.contrast` line is the
  contrast decision, the background and highlight hexes are where the warmth
  sits. Skin tones stay skin tones — warm them, never tint them brand-red.
- Lift the blacks only as far as the direction's ground allows; a milky
  night-time interview is a defect, not a look.
- One lighting state per act (per `skills/visual-standard/SKILL.md` §2): the
  grade is consistent across the whole cut, not per-clip auto-balance —
  auto-balanced clips flicker in sequence, which reads as amateur instantly.
- Finish with the same grain/softness decision the kit's own scenes use, so a
  card overlay sits *in* the picture rather than on top of it.
- Check the grade on the frames, not the scopes alone: contact sheets at 50%
  size, the way the viewer will see it.

## Sound for an edit

The absolute rules hold: **no music, ever** — and the sound that replaces it
is the edit's own sound design (`skills/sound-design/SKILL.md`):

- **Cue the edit events, not the scenes.** A punch-in earns a soft tick; a
  chapter change earns one short whoosh; a card landing on a number earns an
  impact at the landing frame. Search, licence and place with `npm run sfx` —
  every cue lands on a picture event that actually happens, at −21 dB or
  below, and the ledger is recorded (`npm run sfx -- report <slug>`).
- **Room tone under cuts.** A cut in audio with no bed underneath pops. Keep a
  continuous room-tone stem from the source audio under every hard cut; it is
  not a music bed, it is the room.
- Silence is still a cue: the beat that matters most gets nothing.

## Shots derived from a long cut

A shot cut from a long video is a **DERIVE** job — it is not the long video
with the sides removed:

- Pick the moment for its own hook (does the sentence stand alone in 3s?),
  not for its timestamp.
- Re-time the captions for the new pace; long-form caption sizes do not
  survive 9:16.
- Re-eyeline the crop per sentence — the presenter's position in a 16:9 frame
  drifts; every cut point is a chance to re-centre.
- Grade and sound the shot with the same pass as the long cut. Quality parity
  is checked by pulling frames from both and holding them side by side: if
  one is sharper or better typeset, the weaker one is a defect.

## Technical notes

- Build the cut as an FFmpeg filter graph or a concat list, driven by the
  measured silence/pause data — never by eyeballing the waveform.
- After cutting, re-transcribe or re-map word timings onto the new timeline.
  Never mix original timestamps with edited footage.
- Render the cut first as a plain video (no graphics), verify sync and pacing,
  then build cards against the new timeline.
- Keep the project in a slug like any other (`projects/<slug>/` with a
  `plan.json` recording duration and chapter scenes) so `inspect` and
  `motion-qc` run on the delivered MP4 exactly as they do on a made film.

## QC — same gates, no exceptions

```bash
npm run inspect -- <slug>        # format, duration, audio, black, density
node scripts/motion-qc.mjs <slug> # liveness, exposure, forbidden symbolism
npm run sfx -- report <slug>     # licence ledger
```

Then open the contact sheets and look. A green run is necessary, not
sufficient — and an edit is never delivered because "the footage is real".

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
- do not auto-balance clips into a patchwork grade
- do not add a music bed — it is one of the two absolute rules
