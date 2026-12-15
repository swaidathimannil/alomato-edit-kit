# Skill · quality control

Rendering is not delivery. This is the checklist that turns a render into a
finished video, and the most common way an agent embarrasses itself is skipping
it.

## Two verdicts, not one

A delivery has to pass **creative quality** and **audio quality**. They fail
independently: a beautifully cut film with an unlicensed swoosh is not deliverable,
and a clean mix over a generic hook is not either.

| gate | where it is checked | who decides |
| --- | --- | --- |
| Hook approved | `npm run hook -- --gate`, re-checked by preflight | the gate, then you |
| Claims sourced | preflight (numbers without `source`) | the data |
| Story continuity | the beat sheet, read as a sequence | you |
| Cue presence / level / no music | `npm run inspect` sound section | the measurement, then your ears |
| Licensing ledger | `npm run sfx -- report <slug>` | the record |
| Visual quality | contact sheets + scene frames | you |

## Automated (run it every time)

```bash
npm run inspect -- <slug>
```

Checks: container/codec, exact canvas size, aspect ratio, duration vs plan,
audio presence, mean/peak loudness, unintended long silences, sustained black
frames, frame visual density, scene count. Writes `out/QC.md` and contact
sheets (`out/qc/contact-*.jpg`) plus half-size scene-start frames.

**A green run is necessary, not sufficient.**

### The sound section of `QC.md`

`inspect` subtracts the narration stem from the delivered mix and reports what is
left. Read it as four questions:

| line | must say | if not |
| --- | --- | --- |
| "N cue(s) present" | all of them | a cue did not reach the encoder, or is buried — raise 2–3 dB or move it |
| "Every cue sits X–Y dB under the words" | 12–28 dB | louder than that and it competes; quieter and it is decoration |
| "Narration dominates at every cue" | yes | lower the offending cue immediately |
| "No music bed" | clean | find it: `npm run sfx -- report`, then cut it. This is a hard stop |

## Creative review (before the visual one)

- [ ] **The hook is the approved hook.** Open `research/hooks.json`: the approved
      id's `spoken` line and the first card's copy must match.
- [ ] **The film pays it off.** The last beat resolves the tension the first beat
      created. Not by repeating the line — by answering it.
- [ ] **No filler.** Every scene changes the state of the argument. Remove one and
      the film should break.
- [ ] **Audience relevance.** Would the specific person described in
      `research/audience.md` recognise themselves in scene 1?
- [ ] **Claims.** Every number on screen traces to `source` in the card data, or
      is labelled illustrative. No invented testimonial, no guaranteed result.
- [ ] **CTA.** One clear ask, in the last 15%, with the mechanism already proven.
- [ ] **Script naturalness.** Read the narration aloud. Nothing you would not say.

## Visual review (do it every time)

Open `out/qc/contact-*.jpg` and the scene-start frames, and check each line:

- [ ] **Opening.** Frame at 0.2s already has content. The promise is legible on
      mute, and it is specific rather than a category.
- [ ] **Every scene start** (`at + 0.5s`) shows its intended content — correct
      card, correct copy, nothing missing.
- [ ] **Clipping.** No text touching or crossing the frame edge; no truncated
      words; no element hidden behind the caption band.
- [ ] **Hierarchy.** In every frame you can say what the eye hits first. If two
      things compete, one is decoration.
- [ ] **Consistency.** All headlines same weight/tracking; all labels the same
      size; card padding consistent.
- [ ] **Colour.** Only the seven tokens. No blue/purple, no unintended gradient,
      no glow.
- [ ] **Transitions.** No empty frame at a boundary; no flicker; no duplicated
      card at a dissolve.
- [ ] **Captions.** Readable, inside the safe area, current word highlighted,
      timing matches the voice (spot-check three words' onsets).
- [ ] **Audio.** Listen end to end (or to the joins if you cannot). Head and tail
      clean, no click at a cut, no pumping from loudnorm, no unintended silence.
- [ ] **Ending.** The last frame is the intended final card and it holds; the
      file does not end mid-animation.
- [ ] **Narrative.** Read the sequence of cards alone, without the audio. It
      still tells the story in order. If it does not, the visuals are decoration.

## Audio review (listen, do not just measure)

Do this on headphones, at low volume first.

- [ ] **Narration clarity.** Every word intelligible at low volume. If a phrase
      disappears, an effect is sitting on it.
- [ ] **Cue placement.** Play each cue's moment three times: the sound and the
      visual event must feel like one thing. If you can see the gap, it is late.
- [ ] **Cue purpose.** Name what each cue is for. If you cannot, cut it.
- [ ] **No music.** Nothing continuous between phrases. No bed, no loop, no sting,
      no "just a pad under it".
- [ ] **No clipping.** Peaks under −1 dB; no crackle at the loudest moment.
- [ ] **No unwanted audio.** No room noise, no bleed, no clipped tails, no cue
      running past a cut.
- [ ] **Head and tail.** The first 2s and the last frame are clean — the two places
      cues cluster and the two places defects hide.
- [ ] **Count the cues you noticed.** All of them = too few or too loud. None =
      too quiet. The target is: *I did not notice them, but the cut feels wrong
      without them.*

## Fixing what you find

| Finding | Action |
| --- | --- |
| Text clipping | shorten copy; `fitText` handles headlines, not grids |
| Empty scene | card returned too-short timeline, or data missing — check `plan.json` |
| Caption over content | shorten copy, or move the card's block up (card CSS) |
| Word lands late | alignment was estimated — install ASR, or use block captions |
| Loudness pumping | regenerate audio rather than push `loudnorm` harder |
| Scene flashes | move its `at` later; a card needs ≥0.8s |
| Two dense cards adjacent | change one to `quote`/`statement` |
| A cue is inaudible but "present" | it is under a consonant | move it into the nearest pause (`analysis/audio.json`) or raise 2–3 dB |
| The mix feels busy | too many cues | cut any cue that does not mark a real event — 6–12 is the ceiling for 45s |
| QC: "BACKGROUND MUSIC DETECTED" | looping element or loud ambience | `npm run sfx -- report <slug>` then remove it |

Re-render after fixing. Re-inspect. Do not deliver on the first pass unless the
first pass was clean.

## Reporting to the user

Say what you checked and what you did not:

> 47.3s, 1080×1920, h264 + AAC. Hook: approved h01 (90/100, specific-scenario),
> gate re-checked by preflight. Sound: 11 licensed cues (CC0 + Mixkit, no
> attribution obligation), all measured present in the delivery at 16–27 dB under
> the narration, no music bed (gaps 47 dB below speech). QC: format, loudness
> (−16.3 LUFS), black frames, silence, all 15 scene starts inspected at full size.
> Captions verified against word timings from faster-whisper. Two cards re-rendered
> after the first pass (text clipping on `kpi-row`).

Never: "the video is perfect", "fully verified" without evidence, or a claim that
you listened to audio when you only measured it.
