# Why the current output is mediocre

> **Historical document.** This audit predates the current system. Several of
> the mechanisms it describes as the fix — `artScore`, `motion-floor`,
> `footage-ceiling`, `repeated-layout`, the poster gate as a counting
> mechanism, `creative --shots` — have since been **deleted**: they counted
> style instead of judging the picture. What replaced them is the
> creative-director critique (Stage 7) and the two message-side criticals
> (`unrelated-stock`, `logo-in-every-scene`). Read this as evidence of what
> failed, not as instructions.

An audit of the kit as it stood, before any change. Each finding names the file
that caused it. This is the evidence the upgrade was built on — not a list of
opinions.

## 1. Engine A cannot show a photograph

`library/cards/*/card.js` — 28 cards. None of them render a media layer. Every
card is typography, geometry or CSS-drawn shapes. `artobject` draws a phone, a
clock, a stack or a door *in CSS*.

Meanwhile the resolution engine has four footage components
(`cinematic-shot`, `human-shot`, `environment-shot`, `device-shot`) and a
`media: true` contract.

**The consequence is structural.** The default engine — the one that runs when the
brief says "make an Instagram Reel" — has no mechanism to put a real photograph
on screen. The best art direction in the world cannot fix that. This is why
Engine A output reads as a deck of beautiful slides: it *is* a deck of beautiful
slides, and until a card can carry a picture, instructions will not change it.

## 2. The realism floor is a warning, not a gate, in Engine A

**Status: fixed, and the standard was inverted after this audit was written.**

`scripts/preflight.mjs` runs `planPosterFindings`, and Engine A plans correctly
fail `poster-film` at 0% real media. But the render proceeds anyway. The gate
blocks *delivery*, and there is no delivery step in the Engine A path — so a
poster film renders, encodes and ships.

Engine B's `plan_timeline.py` refuses at plan time. Engine A's does not.

### What actually changed

The diagnosis was right; the remedy was wrong. Requiring *more photography* in
Engine A produced photograph-led films, which was the opposite of the goal. The
gate now requires more **motion design** (`motion-floor` ≥55%, `footage-ceiling`
≤50%, `unrelated-stock`), and both engines read both `plan.json` and
`project.json` — so the gate now runs on the default engine at plan time.
`npm run poster -- projects/studio-demo` refuses with the full verdict;
`npm run poster -- projects/motion-demo` passes. Section 1's premise — that the
cards could not carry a picture — is also answered: the `mo-*` cards carry the
film as *designed motion*, and a picture is now the exception that must justify
itself.

## 3. The scoring system measures correctness, not expensive-ness

`scripts/lib/critique-rules.mjs` scores eleven categories, all of which are
defects-of-absence: is type clipped, is the palette on brand, is a scene blank,
is Malayalam broken. A film can score 90/100 while being art-directed by nobody.

There is no category for *is this shot beautiful*, *is this composition
considered*, *does this feel commissioned*. The 90/100 bar is real but it is
measuring the wrong thing.

## 4. There is no creative direction step at all

`skills/` contains: hook-engineering, scriptwriting, visual-storytelling,
motion-graphics, sound-design, quality-control, audio-analysis, video-production,
faceless-video, talking-head-edit.

There is no **art direction** skill, no **creative direction** document, no step
where anyone decides what the film looks like before writing scenes. `plan.json`
has `format`, `width`, `height`, `fps`, `duration`, `scenes` — no concept field,
no art bible, no cinematography notes.

Scenes are authored directly from the script. That is the assembly mindset the
brief names: "what text goes on the next slide."

## 5. The card metadata describes layouts, not shots

`library/card-meta.json` entries carry `family`, `axis`, `dense`, `motion`,
`jobs`, `best`, `avoid`. Useful for variety auditing, wrong for directing: nothing
says *how far away the camera is*, *where the subject sits in frame*, or *what the
light is doing*. `axis: rows`, `dense: medium` is a layout spec, not a shot.

## 6. Asset acquisition is wired only into Engine B

`resolve/lib/assets.py` does real work — Openverse, Wikimedia, Pexels, Pixabay,
licence records, a forbidden-subject filter. It is called from the Resolve
planner. Nothing in the Engine A path calls it, because no card takes media
finding #1.

## 7. Motion is one vocabulary per card, not per beat

Each card has a fixed `motion=` declaration (stagger, layered, settle). The
motion serves the card, not the story. There is no way to say "this beat should
hold still and let the silence work" versus "this beat should cut hard".

## What this means for the upgrade

Findings 1, 2 and 6 are **mechanical** and fixable in code. Findings 3, 4 and 5
are **judgement** problems and need a documented creative layer the agent must
pass through. Both are required. Instructions alone would have changed nothing
about finding 1, which is the one that actually makes the films look like slides.

Order of work:

1. A media-aware card family for Engine A, with acquisition wired in.
2. A creative-direction artefact (`creative-brief.json`) the pipeline refuses to
   render without.
3. A shot-language schema on cards: distance, subject position, light, motion
   purpose.
4. A scoring model that can recognise expensive-looking work, with evidence
   requirements.
5. Both engines reading the same creative layer through engine-specific adapters.

---

## What was done about each finding

| # | finding | fix | verified |
|---|---|---|---|
| 1 | Engine A cannot show a photograph | `library/cards/shot/` — a media-carrying card with per-shot grade, distance, motion and subject-aware type placement | five frames rendered in `projects/studio-demo` |
| 2 | the realism floor was a warning | `artScore` raises `footage-floor` as a **critical** finding; preflight errors on it; the poster gate now reads `data.media` as well as `asset` | a graphics plan scores 0; the demo scores 100% share |
| 3 | scoring measured correctness only | `artScore` adds craft findings; the review now has eight perspectives; `geometryFindings` measures type position on the DOM | 136px of planted clipping detected and cleared |
| 4 | no creative direction step | `creative-brief.json` + `scripts/creative.mjs`, enforced in preflight | an empty brief exits non-zero with 11 problems |
| 5 | card metadata described layouts | `card-meta.json` now carries a `shot` block: distances, lenses, lighting states, movement purposes | `npm run cards:suggest` surfaces it |
| 6 | acquisition wired only into Engine B | `shot` cards reference acquired media; the manifest records licence per file | five licence-recorded photographs used |
| 7 | motion was per card, not per beat | `motion` + `motionWhy` per shot, audited by `creative --shots` | a move with no reason warns; a detail that pans is refused |

Finding 2 was the one that mattered most: the gate existed, described the
problem correctly, and let the film through anyway. A rule that only warns is a
rule the agent learns to ignore.
