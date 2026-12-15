# The message-side gate

> The poster gate is gone as a mechanism. What remains is the message-side
> judgement it was protecting: **the picture must carry the idea.**

## The principle

A film made of a layout that could have been a still on a poster — and would
have lost nothing — is not a marketing film. It is a caption. The same is true
of any picture that illustrates the narration instead of arguing it.

But the old implementation of this principle was wrong, and it was deleted for
that reason. It counted things:

- **≥ 55%** of scenes built as motion design (`motion-floor`)
- **≤ 50%** carried by photographs or footage (`footage-ceiling`)
- **≥ 60%** distinct compositions (`repeated-layout`), plus a rule against
  three consecutive scenes in one composition family
- a realism share, a layout-share rule, a plate rule that banned every
  photorealistic frame

Each of these could be satisfied by a slideshow of different cards, and each
could fail a great film. Numbers about composition cannot tell a film from a
caption; only a person looking at the picture can. So the numbers are gone.

## What still blocks delivery

Two findings, both about the message or the brand — never about style:

| finding | what it catches | where |
|---|---|---|
| `unrelated-stock` | a photograph played under words it does not communicate — "relevant" is not an answer; the scene must state the idea the picture carries (`data.mediaWhy`) | `scripts/lib/critique-rules.mjs` (`planPosterFindings`), enforced in `preflight`, `critique`, `deliver` |
| `logo-in-every-scene` | brand furniture used as a layout anchor — if the brand element is the composition, there is no composition | same |

Both are **critical**: they block delivery and cannot be declined. If one
fires, the fix is never "change the background colour, the font, the logo
placement or the animation speed" — it is to change what the viewer is looking
at.

## What the review does instead

The creative-director critique (Stage 7) judges the finished film — the
question an experienced creative director would ask: *is this compelling,
professionally produced?* Its categories (originality, visual storytelling,
narrative relevance, cinematography, composition, colour harmony, visual
sophistication, emotional impact, pacing, visual continuity, genuine variety,
professional execution, and marketing effectiveness on marketing projects)
cover everything the counted gates pretended to measure, and they measure it
against the film rather than against a quota.

Frame-level findings still exist — `no-opening-impact`, `scene-too-short`,
`timeline-overrun`, `unreadable`, `blank-scene` — because those are facts about
the render, not opinions about style.

## What is still absolute

- **No women on screen** (every engine, every format).
- **No music** (any category).
- **No religious symbolism** in text or image.
- The message-side questions still apply to every picture: *does it
  communicate what the words are saying?* — a photograph that does not is
  unrelated stock, and a logo that is the layout is not a layout.
