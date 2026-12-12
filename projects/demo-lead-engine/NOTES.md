# demo-lead-engine

The reference project: a complete 47-second vertical film built with this kit,
kept in the repository so a new agent can see a working example end to end.

## Brief

A 45-second vertical brand film for Alomato, an AI automation studio that builds
lead-capture and follow-up systems for service businesses. Audience: owners of
small service businesses who answer their own enquiries. Objective: make the cost
of a slow first reply concrete, then show the mechanism that removes it. CTA: a
free 20-minute audit.

## Decisions

- **Format:** 9:16, 1080×1920, 30 fps — built for Reels/Shorts.
- **Faceless:** no presenter. Every beat is a motion-graphics card.
- **Narration:** written for this project, generated locally for the demo
  (Piper `en_US-lessac-medium`) because Google AI Studio requires a human in the
  loop. The `GOOGLE-AI-STUDIO-SCRIPT.txt` and `VOICE-DIRECTION.txt` here are the
  real hand-off files — regenerate with them for a production voice.
- **Timing:** 11 segments from measured audio (`align/segments.json`), 15 scenes.
  No scene shorter than 1.1s; the hook holds 5.4s.
- **Structure:** hook → cost → turn → mechanism → proof → close, twice punctuated
  by an `ink` chapter card at the two narrative turns.

## Hook

`h01`, approved by the gate at **90/100** (`specific-scenario`, mechanism
`specific-number`):

> "It's 11:47 at night. A customer just messaged three interior studios at once."

Fifteen candidates across twelve mechanisms are in `research/hooks.json`;
`research/audience.md` is the nine-section audience research behind them, with
every unverified statement marked `[HYPOTHESIS]`. Re-check any time:
`npm run hook -- demo-lead-engine --show` / bare `npm run hook -- demo-lead-engine`
for the gate. `npm run preflight -- demo-lead-engine` re-runs the gate on the
recorded approval, so a later edit cannot quietly invalidate it.

Scene 1's copy carries the hook's two load-bearing facts — the time and the three
simultaneous enquiries — which is what preflight checks the first scene for.

## Sound design

11 cues, all CC0 or Mixkit, no attribution obligation. Full ledger:
`npm run sfx -- report demo-lead-engine`.

| cue | sound | at | why it exists |
| --- | --- | --- | --- |
| open-tone | confirmation tone | 0.95 | one quiet mark *after* the first clause; the voice owns second one |
| stat-count | select click | 6.99 | the 60s counter starts (card offset `at + 0.25`) |
| turn1 | short sweep | 14.46 | the cut to the ink chapter card |
| build-1 / build-4 | interface click ×2 | 20.82, 21.60 | first node and last node of the four-step process — two cues, not four, so four 260 ms clicks do not machine-gun |
| turn2 | air whoosh | 29.24 | the second turn: "we replaced the remembering" |
| mechanism | interface click | 31.84 | the engine's first part connects |
| msg-in / msg-3 | message pop ×2 | 34.09, 34.37 | the first and third enquiry land (rows stagger 140 ms; cueing all three would smear) |
| booked | success tone | 34.81 | one row resolves to Booked — the proof beat and emotional peak |
| cta-settle | confirmation tone | 45.38 | the ask settles; nothing on the final frame |

Every timestamp is computed from the card's own animation constants
(`skills/motion-graphics/SKILL.md` §Sound opportunities), not estimated by eye.
Deliberate silences: the opening 0.95 s, the myth/reality `versus`, the `quote`,
and the final frame.

## Sources for on-screen claims

| claim on screen | source | note |
| --- | --- | --- |
| "eight hours" reply gap | spoken narration only, no number card | deliberately *not* put on a `stat` card, because the figure is illustrative in this demo, not measured |
| "60s first reply" (`stat` card) | the demo system's own measured behaviour | presented as a product mechanic, not as a client result |
| "58s / 96% / ₹1.5L" (`kpi-row`) | **not used** in this film | that sample data belongs to the card gallery, not to a real claim |

No customer result is fabricated anywhere in this project. If you adapt it for a
real client, put the real source in the card's `source` field or drop the number.

## Files

| file | what it is |
| --- | --- |
| `GOOGLE-AI-STUDIO-SCRIPT.txt` | paste-ready narration, words + angle-bracket tags only |
| `VOICE-DIRECTION.txt` | voice, accent, pace, emotion curve, Style field |
| `script/narration.txt` | spoken words only — used by `align` to reconcile ASR spelling |
| `audio/narration.wav` | the narration used for this render |
| `analysis/audio.json` | duration, speech regions, pauses, emphasis, energy |
| `align/words.json`, `align/segments.json` | word and phrase timings (`exact: true`) |
| `research/audience.md` | nine-section audience research, claims marked |
| `research/hooks.json` | 15 hook candidates across 12 mechanisms, `h01` approved |
| `plan.json` | 15 scenes, timings anchored to segments, 11 sound cues |
| `out/demo-lead-engine.mp4` | the deliverable |
| `out/QC.md`, `out/qc/` | QC report, contact sheets, scene-start frames |

## Assets

| file | source | licence | used in |
| --- | --- | --- | --- |
| `brand/logo/alomato-mark.png` | alomato.github.io | Alomato brand | hero, end card |
| `brand/fonts/PlusJakartaSans-*.woff2` | Tokotype | SIL OFL 1.1 | every card |
| narration | generated locally (Piper) | model `en_US-lessac-medium`, MIT | the whole film |
| 7 distinct sound effects, 11 cues | `library/sfx/catalog.json` | Mixkit Free License (all seven; no attribution) | the soundtrack |

No stock footage, no third-party imagery, no paid API.

## What was verified

`out/QC.md`: format, aspect, duration, loudness, silence, black frames, scene
count **and all six sound checks** pass — 11 cues licensed and non-music, all 11
measured present in the delivered mix (residual −60.2 dB), 16–27 dB under the
narration, narration dominant at every cue, and no music bed (gaps 47 dB below
speech). Contact sheets and every scene-start frame were opened and read.
Review caught two problems before delivery — captions not mounted, and `kpi-row`
figures rendering undersized — and the film was re-rendered after each correction.
