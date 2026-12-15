# Skill · video production

The end-to-end procedure. Read this when you are producing a video, not just one
stage of it.

## Inputs you must establish before writing anything

| Question | Why it changes the output |
| --- | --- |
| Format? vertical (Reels/Shorts) or landscape (YouTube/brand film)? | Card density, type scale, safe areas, caption size |
| Duration? | 20s vs 3min is a different film, not a longer one — and a 12-minute cut is never allowed to be lazier than a 30-second one |
| Audience? | A dental clinic owner and a CTO need different opening lines |
| Objective? | Awareness, a booked audit, a explained process |
| Narration supplied, or do I write it? | Determines whether you stop for audio or continue |
| Real numbers available? | Determines whether you may use `stat`/`bars`/`kpi-row` at all |

If the user gave only a topic, infer the rest, state your inference in the
project `NOTES.md`, and proceed. Do not block on questions you can answer.

## Order of work

0. **Hook (marketing only).** Audience research, ≥15 candidates, adversarial
   review, `node scripts/hook.mjs <slug> --gate`. Nothing else starts until a hook is
   approved — `skills/hook-engineering/SKILL.md`.
1. **Brief → NOTES.md.** Audience, objective, promise, CTA, format, length.
2. **Research** (only when the subject is factual). Primary sources. Record every
   claim you intend to put on screen with its source in `NOTES.md`.
3. **Narration** (`skills/scriptwriting/SKILL.md`), then hand off for speech
   generation if no audio supplied.
4. **Audio** (`skills/audio-analysis/SKILL.md`): fetch → analyze → align.
5. **Beat sheet**, then the **plan**. One scene = one beat = one idea.
6. **Sound design.** Walk the beat sheet and mark the events that deserve a cue;
   source, license and place them (`skills/sound-design/SKILL.md`).
7. **Preflight**, then **render** a draft, then **inspect**.
8. **Fix** and render the final. Complete the visual *and* audio review.
9. **Deliver**: the MP4 path, the QC report, and a one-line summary.

## The beat sheet (do this before `plan.json`)

From `align/segments.json`, list every segment with the one thing the viewer
should *see* while hearing it:

```
SEG-06 13.12–14.24  "They lose them in the gap."
  visual: full-frame statement, ink background, single line, no ornament
  why:    the emotional turn of the first act — needs air, not a diagram
  sound:  nothing. The air is the point — a cue here would fill the silence
          the line is about.
SEG-11 33.54–39.30  "A system answers… holds a real calendar slot…"
  visual: ui card, three rows landing, one resolving to Booked
  sound:  message-pop ×3 on the row landings (+0.35/+1.2/+2.1), one success
          tone when the badge flips. Nothing between them.
```

**The sound column is not optional for a marketing film**, and "nothing" is a
valid entry — it is usually the right one for the emotional beats.

Rules for the beat sheet:

- **One idea per scene.** If a visual carries two claims, split it.
- **Density alternates.** Three dense cards in a row exhausts the viewer; two
  airy scenes in a row stalls. Alternate.
- **No card should be a verbatim subtitle.** If the card only repeats the line,
  either change the card or cut it and let the caption carry it.
- **Every scene earns its seconds.** Under 0.8s it flashes. Over ~7s it sits.
- **The narration's pauses are free beats** — a `<short pause>` is a place for
  the frame to breathe or for a single element to enter. It is also the only
  place a transition whoosh can live without fighting a consonant.
- **Sound follows events, not scenes.** If a card has nothing moving, it gets
  nothing — 6 to 12 cues in a 45s film, and the count is a ceiling, not a target.

## Choosing the format properly

The two formats are not the same film at different sizes.

**9:16 (1080×1920)** — held in one hand, sound often off, 1.5s to earn the next
second.

- One idea per frame. Two-column layouts do not work — cards fall back to single
  column automatically.
- Type is larger relative to the frame; safe margins are 72px horizontally and
  150px vertically (the kit sets these).
- First visual content inside 0.4s. The hook card carries the opening.
- Captions bottom-anchored at 15% — clear of the platform UI.
- Vertical works best: statement, chapter, stat, process (as a stack), quote.

**16:9 (1920×1080)** — watched deliberately, often with sound.

- Two-column and three-up layouts are available (`compare`, `mechanism`,
  `kpi-row`, `bars`).
- Safe margins 136px; content can sit left with air on the right.
- The first 3 seconds still matter, just less brutally.
- Longer holds are acceptable; a 4s quote card is fine here.

**Long-form (≈3min and up) is edited for retention, not endurance:**

- The hook still opens the film — a long video with a slow first 20 seconds is
  a short video nobody finished.
- Something new enters the frame at least every ~40 seconds: a card, a chapter
  marker, a punch-in, a change of composition. A single held shot past that is
  a decision only if you can say what it is for.
- Chapters are beats, not timestamps — each one re-opens with its own first
  frame carrying its subject, exactly like a scene.
- Quality parity is measured, not assumed: pull frames from the vertical cut
  and the long cut of the same moment and hold them side by side. If one is
  sharper, better graded or better typeset, fix the weaker one.

## Plan authoring rules

```jsonc
{
  "slug": "studio-demo",
  "direction": "direction.json",     // authored for this project, see docs/CREATIVE-DIRECTION.md
  "format": "landscape",             // or "vertical"
  "narration": { "file": "audio/narration.wav", "duration": 47.264, "words": [...] },
  "sfx": { "cues": [ { "scene": "four-steps", "event": "panel-open",
                       "category": "ui", "gain_db": -23 } ] },
  "scenes": [
    { "id": "cold-open", "family": "typography", "component": "kinetic-headline",
      "asset": "plate-cold-open", "at": { "word": "It's" }, "text": "11:47 PM" },
    { "id": "night-city", "family": "footage", "asset": "night-city-aerial",
      "at": { "word": "customer" } }
  ]
}
```

- **`at` is a spoken word.** Not a timestamp. A word survives a re-record; a
  number does not. `{"word": "gap", "from": 14.0}` disambiguates a repeated word,
  `{"anchor": "turn", "offset": -0.2}` uses a named anchor, and
  `{"seconds": 12.4}` is the last resort.
- **Scene end = the next scene's start.** There are no explicit durations.
  Two anchors closer than 0.8 s are **rejected**, because extending one over the
  other would put two clips on the same frames.
- **`family`** is the composition type. The planner enforces variety: no three
  consecutive in one family, no family over 45% of the film, at least three
  families in five or more scenes.
- **`component`** must exist in `resolve/fusion/components/`.
- **`asset`** must exist in `assets/manifest.json`. A `footage` scene **must**
  have one — a component can never stand in for real footage.
- **`text`** is bound to the component's first published text input. A component
  with no text renders empty, so give it words.
- **`events`** are named moments inside a scene (`{"reply-sent": 1.1}`) so SFX can
  be synchronised to a picture event instead of a guess.

## Word budget per component

| component | budget |
|---|---|
| `kinetic-headline` | ≤ 8 words — it is a headline, not a sentence |
| `quote-card` | ≤ 22 words |
| `kinetic-number` | one figure and ≤ 4 words of context |
| `stat-pair` | two figures, ≤ 6 words each side |
| `lower-third` | ≤ 5 words |
| `dashboard-panel` | ≤ 6 labels — it is a product view, not a report |
| `processing-flow` | 3–4 steps |

Put the source on screen for any figure you assert. If there is no source, do not
assert the figure.

## Two things that ruin otherwise good videos

1. **No visual hierarchy.** If everything is the same size, nothing is
   important. Each card already enforces a hierarchy — do not fight it by
   putting a paragraph into a headline slot.
2. **Decoration instead of information.** A ring, a line, a counter only earn
   their place if they show something: a loop that closes, a comparison made
   visible, a number that grows. The kit's motion is restrained by design;
   do not add ornament to compensate for a weak beat — fix the beat.

## The audio pass (before you call it finished)

1. `node scripts/inspect.mjs <slug>` — the sound section must show every cue
   present, audible but not dominant, and **no music bed of any kind**.
2. Listen at low volume on headphones: at low volume the narration should still
   be fully intelligible and every cue should still be *felt*. If a cue only
   exists at high volume, it is too quiet to earn its place.
3. Listen again and count the cues you can consciously name. If you can name all
   of them, there are too few or they are too loud; if you can name none, they
   are all too quiet. The target is "I did not notice them, but the cut feels
   wrong without them".
4. Play the first 3 seconds and the last 3 seconds specifically. Cues cluster at
   the head and the tail, and a clipped tail on the final frame is the most
   common delivery defect.

## Delivery

State plainly:

- the file path and its duration, size, dimensions
- what was verified automatically and what you checked by eye
- any claim that relies on a source, and where that source is recorded
- anything you could not do (missing assets, unknown facts)

Never say "fully verified" without having opened the contact sheets.
