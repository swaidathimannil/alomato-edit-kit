# Workflow

> **The message-side gate is part of this workflow, not an optional review.**
> Stage 4 must produce scenes with a **visual idea** — a picture that carries
> the meaning. `preflight`, `critique` and `deliver` refuse a plan whose
> pictures say nothing about the words. There are no percentage targets; see
> [`POSTER-GATE.md`](POSTER-GATE.md).

Eight stages, in **two phases**. The full procedure, with what each stage
produces and what it must prove before the next one starts.

> **This is the MAKE pipeline.** When the user supplied the footage — a
> recording of themselves, an existing cut — the job is EDIT, not MAKE: start
> at `skills/talking-head-edit/SKILL.md` and use this workflow's stages only
> where they genuinely apply (research, sound, quality inspection). The
> delivered MP4 still goes through `inspect` and `motion-qc` like any other.

The rule that governs everything: **stage 7 can send you back to stage 6, and
stage 6 is in Resolve.** Criticism that cannot change the project is not
criticism, it is commentary.

---

## The phase boundary — the most important line on this page

| | stages | ends when | may render? |
|---|---|---|---|
| **Phase 1** | 1 – 3 | the script and speech instructions are delivered | **no** |
| **Phase 2** | 4 – 8 | the customer's narration audio exists on disk | yes |

**Phase 1 stopping is a completed deliverable, not an interruption.** The work
of Phase 1 is a film that has been argued, hooked and written: a brief, an
engineered hook, a chosen concept, a final script, and paste-ready Google AI
Studio speech instructions. That is what a customer is owed before anyone
records a voice.

**Phase 2 begins on an audio file and nothing else.** Not on a plan, not on
enthusiasm, not on a prompt that says "the audio is coming". When narration
exists it is the clock: every scene is placed against the words that were
actually spoken, which is why building picture first produces a film that has
to be rebuilt.

This is enforced in code, not just stated here:

```bash
npm run phase   -- <slug>     # which phase, from evidence on disk
npm run handoff -- <slug>     # close Phase 1, freeze the creative decisions
npm run render  -- <slug>     # REFUSES in Phase 1 without --no-audio
```

A delivery render in Phase 1 fails with an explanation. A preview render
before a voice exists is legitimate and explicit: `--no-audio` or `--draft`.

**Do not synthesise a placeholder narration to unblock yourself.** A film timed
to a scratch voice has to be rebuilt when the real one arrives, and the whole
reason this boundary exists is that the rebuild is expensive and invisible
until it is too late.

---

## 1 · Understanding

**Produces:** `projects/<slug>/RESEARCH.md`

Answer, in writing:

- Who is watching, and what do they already believe?
- What should they *know* when it ends? What should they *feel*?
- What is the one message, in one sentence?
- What is the journey — what changes between the first scene and the last?
- What should they do? (For the Alomato Reel: **COMMENT "DETAILS"**.)

If you cannot state the message in one sentence you do not yet have a film, you
have a topic.

---

## 2 · Creative development

**Produces:** `projects/<slug>/direction.json` — this film's own visual identity.

There is no style library and no style-selection step — and no direction-shape
step either. The direction is authored for the film from its brief, and it
carries **colour + brand only**:

```bash
npm run direction -- <slug> --scaffold   # the required fields, as questions
npm run direction -- <slug> --check      # contrast, accent hue, typography, boundaries
npm run direction -- <slug> --brief      # the ten message-side handoff items
```

It states a **colour** direction (background, roles, shifts with a reason for
each), **brand** requirements (logo, typography families, boundaries), and a
**quality bar**. Everything about how the picture looks and moves is decided
later, by the creative director, from the message-side brief — never from this
file. The validator refuses a direction that cannot be read — low contrast, an
accent that is not the brand hue, a display family that is not bundled — and
never opines on taste. Full handoff: `docs/CREATIVE-DIRECTION.md`.

Then decide the visual *interpretation* of each idea. Not "scene 3 is a chart" but
"scene 3 makes the viewer feel the eight hours". Different ideas get different
visual treatment; if two consecutive scenes want the same treatment, one of them
is not pulling its weight.

---

## 3 · Scriptwriting

**Produces:** `projects/<slug>/script/narration.txt` and, once recorded,
`analysis/audio.json` + `align/words.json`.

Narration first. It is the clock, and every later decision is timed to it.

- Speak it aloud. If a sentence is hard to say, it is hard to hear.
- Contemporary, natural language. Malayalam means real Malayalam script and how
  people actually speak, not a translation of English cadence.
- No claim Alomato cannot support. No invented customers, statistics or features.
- No prices. Ever.

**If you have no narration audio:** write the final script, produce the exact
Google AI Studio Generate Speech handoff
(`docs/GOOGLE-AI-STUDIO-GENERATE-SPEECH.md`), record the hand-off with
`npm run handoff -- <slug>`, and **stop**. Do not synthesise a placeholder. Do
not design around audio you do not have. Say what you are waiting for and end
the turn.

### The narration is edited, not just laid down

A take from a speech model arrives as one continuous read. Putting that under
the picture is not editing — it is dubbing, and the animation ends up
accommodating whatever pace the model chose in the order the script happened to
be written.

The narration is **material**. A plan may carry an edit decision list:

```json
"narrationEdits": {
  "fadeMs": 8,
  "segments": [
    { "start": 0.0,  "end": 4.2,  "label": "hook" },
    { "silence": 0.9, "why": "the argument turns; let the claim land" },
    { "start": 4.2,  "end": 11.4, "label": "cost" },
    { "start": 0.55, "end": 1.30, "label": "restate", "why": "the phrase is the thesis; hear it twice" }
  ]
}
```

What this buys: a held silence before the turn, a phrase repeated because it is
the argument, segments reordered because the story is stronger that way, gain
trimmed on a line that lands too hot.

What it **may not** do — enforced by `scripts/lib/edl.mjs`, not by good
intentions:

- a segment shorter than **0.22 s** (a cut that lands inside a syllable makes a
  different word)
- a silence past **1.6 s** vertical / **2.4 s** landscape (past that the film
  stops being an advert; the thumb is already moving)
- a segment running past the end of the source
- reordering **without a stated reason** — reordering is allowed, silently
  rewriting the argument is not

The rule stated once: **the edit serves the argument; it never rewrites it.**
Every cut must still mean what the sentence meant. A pause is punctuation. An
edit that changes a claim is a new script, and a new script goes back to Phase 1.

Omit `narrationEdits` and the file is used exactly as delivered — the default
for every existing project.

---

## 4 · Visual development

**Every scene must answer: what does the viewer SEE?** A scene whose only answer
is "the narration, set in type" is the failure this kit refuses.

There is **no motion floor, no footage ceiling and no composition quota** —
those were deleted as arbitrary numbers. How much of the film moves, how much is
photography, and how the frames are composed are creative decisions made scene
by scene from the idea. The planner enforces only what the message needs:
anchors on real words, minimum durations, assets where footage is promised, and
no music.

What every picture **must** do is state the idea it carries (`data.mediaWhy` for
photography and plates) — "relevant" is rejected as an answer.


**Produces:** `project.json` scenes.

```json
{
  "id": "the-gap",
  "family": "data",
  "component": "stat-pair",
  "asset": "plate-the-gap",
  "at": { "word": "gap" },
  "text": "The gap: 8 hours",
  "events": { "gap-measured": 0.5 }
}
```

- `family` — the **material**: one of `motion`, `footage`, `human`, `interface`,
  `data`, `diagram`, `typography`, `metaphor`, `brand`.
- `composition` — an optional layout hint the Fusion components read (`radial`,
  `horizontal`, `planar`, `field`, `orbit`, `left-asym`, `centre`, `rows`,
  `graph`…). Nothing enforces variety on it: composing the film is the creative
  director's decision, not a quota.
- `component` — an id from `resolve/fusion/components/`.
- `asset` — a name from `assets/manifest.json`. `footage` scenes **must** have one;
  a component cannot stand in for real footage.
- `at` — the **spoken word** this scene starts on. Not a timestamp: a word
  survives a re-record.
- `events` — named moments inside the scene, so SFX can be synchronised to a
  picture event instead of a guess.

A scene that is a component with no photographic content still needs a clip to
live on: `scripts/make_plates.py` generates a plate from the direction's own palette.
On Engine A that happens automatically — the card draws its own field.

---

## 5 · Asset acquisition

**Produces:** `projects/<slug>/assets/` and `assets/manifest.json`.

```bash
python3 resolve/lib/assets.py search "interior studio daylight" --n 8
python3 resolve/lib/assets.py acquire "interior studio daylight" \
    --project projects/<slug> --name studio-interior --intent "real, warm, human"
python3 resolve/lib/assets.py acquire "city at night traffic" \
    --project projects/<slug> --name night-city --video --intent "cinematic night"
python3 resolve/lib/assets.py audit projects/<slug>
```

The tooling enforces licence and quality, and **tells you what it rejected**:

- NC/ND/all-rights-reserved/unclear licences are refused. Openverse returns NC
  results by default, so this matters.
- Files whose *decoded* size is below the floor are refused — sources routinely
  declare 4800×2701 and serve a 960×540 thumbnail.
- Watermarks, extreme aspect ratios, missing credit lines and 3D-marketplace
  thumbnails are refused.
- Historical artworks (engravings, museum scans) are refused when a photograph was
  wanted.
- Footage under 3 s or under 720p is refused.

**Open every asset you keep.** A licence-clean photograph of the wrong subject is
still the wrong subject, and relevance scoring is a heuristic, not a pair of eyes.
If an asset is unsuitable after you have seen it, acquire a replacement and let
the manifest record the change (`fallbackFrom` does this automatically when a
candidate fails during download).

---

## 5b · Previsualise before you build

```bash
python3 scripts/previz.py projects/<slug>          # one frame per scene, real assets
```

A contact sheet of the plan, composited from the actual stills at the actual
timings. It is **not** a render and cannot prove the motion — it proves the
sequence has pictures in it, which is exactly what failed before. Look at it
before spending an hour in Resolve. If it reads as a deck, the plan is a deck.

## 6 · Production

**Produces:** a Resolve project and timeline.

```bash
python3 resolve/lib/plan_timeline.py projects/<slug>   # offline, deterministic
python3 scripts/run_demo.py --render                   # build + render in Resolve
```

Through MCP, in this order:

```
resolve_status            → is Resolve reachable, is it real?
build_timeline_from_plan  → project, media bins, timeline, clips, components, audio
timeline_inspect          → what actually exists: tracks, clips, gaps, overlaps
inspect_grab_frame        → real stills from the timeline
render_start              → encode
```

The plan is computed and validated **before** Resolve is touched, so timing and
variety faults cost nothing to find.

Do not append clips end to end. Place them at their planned frames; the picture
must stay locked to the narration.

---

## 7 · Quality inspection — mandatory

**Produces:** `out/QC.md` and `out/critique.json`.

```bash
node scripts/inspect.mjs <slug>            # container and frame QC on the render
node scripts/critique.mjs <slug> --init    # scaffold the written review
node scripts/critique.mjs <slug>           # score it
```

Look at frames exported from the rendered timeline and judge them the way an
experienced creative director would: **would an experienced creative director
consider this a compelling, professionally produced film?** The review runs
eight perspectives with written verdicts each.

Twelve categories, **90% of the total to pass**. Any critical defect forces a
revision regardless of the score. A high score without observation-level
evidence is rejected by the gate — you cannot talk your way past a measurement,
and you cannot pass with a number you did not earn.

If it fails: fix the **project** in Resolve and render again. Then it is a second
iteration and `critique.json` records it as one.

Never approve because it rendered. Never write a report about frames you did not
open. If you reach the iteration limit, say so and report the defects honestly.

---

## 8 · Delivery

**Produces:** the final file, credits, and the honest report.

```bash
node scripts/deliver.mjs <slug>
python3 resolve/lib/assets.py credits projects/<slug>
```

The delivery notes must separate **implemented** from **verified**. If Resolve was
not reachable, the film was not made, and saying otherwise is the one failure this
kit cannot recover from.
