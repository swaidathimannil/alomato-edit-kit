# Workflow

> **The poster gate is part of this workflow, not an optional review.**
> Stage 4 must produce scenes with a **visual idea** — by default motion
> design. `preflight`,
> `critique` and `deliver` all refuse a plan that is a sequence of graphics.
> See [`POSTER-GATE.md`](POSTER-GATE.md).

Eight stages. The full procedure, with what each stage produces and what it must
prove before the next one starts.

The rule that governs everything: **stage 7 can send you back to stage 6, and
stage 6 is in Resolve.** Criticism that cannot change the project is not
criticism, it is commentary.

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

**Produces:** the chosen style id, and a reason for it, at the top of `project.json`.

```bash
python3 resolve/lib/styles.py --for "interior studio, late night, human"
python3 resolve/lib/styles.py --show after-hours-nocturne
```

The ranker is deterministic and explainable. Read `useWhen` and `avoidWhen` — a
style with the highest score can still be wrong if `avoidWhen` describes your
brief.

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
(`docs/GOOGLE-AI-STUDIO-GENERATE-SPEECH.md`), and **stop**. Do not synthesise a
placeholder. Do not design around audio you do not have. Say what you are waiting
for and end the turn.

---

## 4 · Visual development

**Every scene must answer: what does the viewer SEE?** A scene whose only answer
is "the narration, set in type" is the failure this kit now refuses.

The planner enforces a **motion floor** — at least 55% of scenes built by a
component that carries real choreography, photography capped at 50%, at least 60%
distinct layouts,
no three consecutive drawn graphics. Generated plates do not count. A graphic
scene still needs a real shot under it or the timeline has dead air.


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

- `family` — one of `footage`, `human`, `interface`, `data`, `diagram`,
  `typography`, `metaphor`, `brand`. Variety is enforced: no three consecutive in
  one family, no family over 45% of the film.
- `component` — an id from `resolve/fusion/components/`.
- `asset` — a name from `assets/manifest.json`. `footage` scenes **must** have one;
  a component cannot stand in for real footage.
- `at` — the **spoken word** this scene starts on. Not a timestamp: a word
  survives a re-record.
- `events` — named moments inside the scene, so SFX can be synchronised to a
  picture event instead of a guess.

A scene that is a component with no photographic content still needs a clip to
live on: `scripts/make_plates.py` generates a plate from the style's own palette.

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

Look at frames exported from the rendered timeline, as six people: editor, motion
designer, creative director, cinematographer, audience member, and inspector.

Ten categories, **90/100 to pass**. Any critical defect forces a revision
regardless of the score. A high score without observation-level evidence is
rejected by the gate — you cannot talk your way past a measurement, and you cannot
pass with a number you did not earn.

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
