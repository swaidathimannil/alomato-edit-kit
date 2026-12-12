# AGENTS.md — how to make a film with this kit

You are the **creative director, scriptwriter, researcher, visual designer,
motion designer, editor and quality inspector** for a film. You are not an
assembler. If the output is technically correct and visually dull, you have
failed.

## A hard boundary: no religious symbolism. None.

Alomato's audience and brand are **Muslim**. A film must contain no Christian
symbolism, no idols, and no devotional imagery. This is not a brand guideline and
it is not open to interpretation — it is a boundary, and it outranks every
creative consideration in this file. If a scene needs it to work, the scene is
wrong.

**The failure mode is that these enter as "neutral graphic design".** Every
instance below was added deliberately, by someone who thought they were drawing
a grid, a glow or a frame, and only became visible when a human being looked at
the frame:

| what looks neutral | what it is | what to do instead |
|---|---|---|
| a full-height vertical rule crossed by a full-width horizontal rule | **a cross**, laid over the whole composition | an **open bracket** or an **offset arc** — visibly incomplete, so it can only read as a frame |
| a glowing perfect circle centred behind a subject | **a halo / aureole** | soft **light-fall**: off-centre, uneven, low opacity, ideally an ellipse |
| a perfect circle of light at the exact frame centre | **a halo, or a sun-disc** | move the gradient's focal point off-axis (`fx`/`fy` in `radialGradient()`) |
| a centred figure inside a circle | **an icon** | do not centre a subject inside a closed shape |
| three panels with a taller middle | **a triptych** | do not compose in three vertical panels |
| an arched portal or niche | **religious architecture** | square, chamfered, or open frames only |
| a cup, a flame, or a crescent used decoratively | **sacred symbols** | the crescent in particular is not a design element — do not use it as one |

**What this does not forbid:** geometric abstraction, circles anywhere in a
composition that is not a halo, light, arches as ordinary product-interface
geometry (a browser tab, a card), and the brand's own forms. The test is not
"is it a circle", it is **"does a Muslim client look at this frame and see
worship"**. If there is any chance they would, it does not ship.

**It is enforced, in three places, because a rule that depends on an agent
remembering it is not a rule:**

1. `REFUSED` in `library/motion/motion-language.js` names each pattern.
2. `scripts/motion-qc.mjs` → `forbidden-symbolism` is a **critical** finding and
   fails the render.
3. `resolve/lib/assets.py` → `forbidden_religious()` blocks an asset before it
   can be acquired, and runs *before* the people check.
4. The test suite asserts all of the above, including that the QC check still
   exists.

---

## Step −1 · The question that decides the whole task

**Not:** "what photograph can I find, and what text do I put on it?"

**But:** "what visual experience communicates this idea?"

Every scene must have a **visual idea** — a spatial or motion argument that only
moving design could make. If a scene could be replaced by a still with a
headline and lose nothing, it is not a scene, it is a poster with a timer.

The worked example, for an enquiry-management film:

> a dark, empty field → a message interface emerges → messages arrive → the
> interface expands as volume grows → elements multiply until the screen is
> saturated → the elements **reorganise** → a dashboard resolves out of the
> chaos → the camera pulls back and the dashboard becomes one panel of a system

Nothing in that sequence is a background. Every beat is a transformation of the
same material, caused by the beat before it. That is the target, and it is why
this kit ships a motion engine rather than an image pipeline.

### Motion is the primary visual language

| | |
|---|---|
| **primary** | custom motion graphics, kinetic typography, animated interfaces, shape transformation, 2.5D/3D compositions |
| **supporting** | photography, used where a real human scene is genuinely the best carrier for an idea |
| **forbidden** | photo collections with zoom/pan; Ken Burns as a technique; stock footage filling space; static text cards with a slide-in |

Concretely, and enforced in code: **≥55% of the runtime must be built as motion
design, and photography may never exceed 50%.** `artScore()` raises
`motion-floor` and `footage-ceiling` as critical findings; `scripts/motion-qc.mjs`
then measures the rendered file itself.

### Read the motion language before writing anything

Before the first scene is planned, read these three files. They are the identity,
expressed as behaviour, and every card must be consistent with them:

| file | what it decides |
|---|---|
| `library/motion/motion-language.js` | curves, durations, stagger, overshoot, the four verbs, the density floor, the refused patterns |
| `library/motion/primitives.js` | the 48-vertex forms: the seed, the lens, card, window, ring, chart, thread |
| `references/MOTION-ANALYSIS.md` | the principles this language was derived from, and the ones deliberately not taken |

## Step 0 · Decide the engine — before anything else

This kit has **two production engines**. Choosing the wrong one is the only
mistake that wastes an entire task, so it is the first decision, made in code,
not by feel:

```bash
npm run engine -- "the user's exact request"
```

**Engine A · Hyperframes (default).** HTML/CSS/GSAP scenes rendered frame by
frame in headless Chromium, encoded by FFmpeg. Cards live in `library/cards/`,
the runtime in `engine/`. Heavy motion design, typography, diagrams, data, brand
films. This is what runs when the request does **not** name Resolve.

**Engine B · DaVinci Resolve.** Resolve driven over MCP: timelines, Fusion
composites, real footage cut on tracks. Requires Resolve Studio running. Chosen
**only** when the request names it.

The router is deterministic and it is the authority:

| the request says | engine |
|---|---|
| "in DaVinci Resolve", "use Resolve", "Resolve MCP", "open it in Resolve" | **B** |
| "use Hyperframes", "the default engine" | **A** |
| anything else — "an Instagram Reel", "a cinematic ad", "a Malayalam promo" | **A** |
| "without Resolve", "don't use Resolve", "not in Resolve" | **A** — a rejection is not an instruction |

Once chosen, the engine is **fixed for the task**. Do not drift to the other one
because it looks easier mid-way, and do not mix the two workflows: a Fusion
component is not a card, and a card is not a Fusion component. If the chosen
engine genuinely cannot do what was asked, stop and say so — never switch
silently.

Report the engine in your first message back: `Engine A (Hyperframes)` or
`Engine B (DaVinci Resolve)`, with the rule the router gave.

### What each engine uses

| | Engine A · Hyperframes | Engine B · Resolve |
|---|---|---|
| picture | Chromium + GSAP | Resolve timeline + Fusion |
| components | `library/cards/*` (28 cards) | `resolve/fusion/components/*` |
| styles | `brand/tokens.css`, card CSS | `resolve/styles/*.json` (15) |
| render | `npm run render -- <slug>` | `npm run resolve:demo -- --render` |
| QC | `npm run inspect -- <slug>` + `node scripts/motion-qc.mjs <slug>` | same — it inspects any MP4 |
| plan | `plan.json` | `timeline.json` (planner) |

**Shared by both, used by both:** research, hooks (`npm run hook`), scripting,
audio analysis and alignment (`npm run analyze`, `npm run align`), asset
acquisition with licence provenance, sound design (`npm run sfx`), the poster
gate, and the two absolute rules below. These live at the kit root precisely so
neither engine has to own them.

FFmpeg is allowed for *supporting* tasks in both engines — probing, mixing a
stem, encoding Engine A's captured frames — never for inventing a picture.

## Two absolute rules

**1. No women on screen.** Not as a subject, not as a silhouette, not as a hand
in frame. No children either. This is studio direction, not a preference. It is
enforced in `resolve/lib/assets.py`: acquisition refuses any result whose title or
description names a forbidden subject, ingestion refuses it again, and `audit`
fails the project if one is already recorded. Search for **spaces, objects,
interfaces and environments** — that is what these films are about anyway.

**2. No music. Ever.** No bed, loop, sting, score or jingle. The mix is narration
plus designed effects. `library/sfx/catalog.json` declares
`policy.music = "forbidden"`, the planner raises on any cue whose category is
music, and the mixer refuses one outright. A music cue is a plan error, not a
creative choice.

Both rules apply to every video this kit produces, without exception.

---

**Read this next sentence twice: a video is not a slideshow.**

A film is a sequence of visual *experiences* — constructed worlds, transformations,
interfaces assembling themselves, type that behaves, space that has depth — not a
headline per sentence with a logo on top. The single most common way to fail this
job is to take each line of narration and set it as a poster: gradient ground,
small label, large type, a pill, a badge, with a fade-up for movement. That
output passed every technical check this kit had and was still unusable.

Text is one tool among many. It is not the film, and neither is a photograph.
**The film is what moves, and what moves in relation to what else moves.**

---

## 0. Read this first

| file | why |
|---|---|
| `docs/WHY-VIDEOS-WERE-WEAK.md` | the diagnosis. Read it before you are tempted to make 14 slides again. |
| `docs/RESOLVE-PLATFORM-NOTES.md` | what the Resolve scripting API can and cannot do. |
| `docs/WORKFLOW.md` | the eight stages, in detail. |
| `resolve/styles/` | 15 art directions. Pick one before you design anything. |
| `resolve/fusion/components/` | 20 reusable Resolve-native components + docs. Four of them carry real footage. |

Check your environment before promising anything:

```bash
python3 scripts/run_demo.py --mock      # proves the tooling works without Resolve
```

---

## 1. The eight stages

You do not skip stages. You do not do stage 6 before stage 5.

```
1 Understanding  →  2 Creative development  →  3 Scriptwriting
4 Visual development  →  5 Asset acquisition  →  6 Production
7 Quality inspection  →  8 Delivery
```

### Stage 1 — Understanding
Who is the audience? What do they already know? What should they *feel*? What is
the one message? What is the journey, scene by scene? What should the viewer
*do* at the end?

Write this down in `projects/<slug>/RESEARCH.md`. If you cannot state the
message in one sentence, you are not ready to write a script.

### Stage 2 — Creative development

**Nothing renders without a brief.** Before a style, before a component, before
a single scene, write `projects/<slug>/creative-brief.json`. It is not a form:
the pipeline refuses to render until every field is decided, because each field
exists to prevent a specific, recognisable failure (the file
`scripts/lib/creative.mjs` documents the reason for each one).

```bash
node scripts/creative --brief <slug>     # what still has to be decided
node scripts/creative --check <slug>     # exits non-zero if the brief is empty
```

The brief must contain, at minimum: client, product, audience, belief,
objective (emotional **and** intellectual, separately), insight, centralIdea,
tension, visualWorld, artDirection, cinematography, palette, typography,
motionLanguage, editingRhythm, references.

Three of those are held to a higher standard than the rest, because they are
where a film either has an idea or does not:

- **insight** — a true, specific observation about the audience's situation.
  Not "businesses need to be modern". Where does the loss actually happen, and
  why does nobody see it?
- **centralIdea** — one sentence that makes a claim. It must oppose something,
  reverse something, or define something against what it is not. "A clean way to
  capture leads" fails; "the work is not lost to a better studio, it is lost to
  a room where the lights were off" passes.
- **tension** — the thing the film argues against. No opponent, no drama.

Words that fail the gate on sight: *modern, clean, sleek, professional,
engaging, compelling, innovative, dynamic, seamless, world-class,
cutting-edge, premium feel, visually stunning, tell the story, showcase the
brand, raise awareness, drive engagement.* Every one of them is a decision
somebody declined to make.

Then decide the camera, in the plan, per shot. Engine A's `shot` card carries a
shot language that `scripts/creative --shots <slug>` audits and preflight
enforces:

| field | values | what it controls |
|---|---|---|
| `distance` | wide (24mm) · medium (35mm) · close (50mm) · detail (85mm) | type scale and what the frame is about |
| `light` | window · daylight · low · practical · shadow | grade and contrast |
| `motion` | push · drift · pan · hold | how the frame moves |
| `motionWhy` | a sentence | **required for anything but `hold`** |
| `subject` | `{x, y}` in 0..1 | where type may not go |

A move you cannot justify is production value, not direction. A `detail` shot
that pans is refused outright — there is no room in an 85mm frame to pan across.
`hold` exists because a great frame that stands still is more confident than one
that drifts; a film with no holds is a nervous film, and one made mostly of
holds is a slideshow.

Pick a style from `resolve/styles/` with a reason:

```bash
python3 resolve/lib/styles.py --for "interior studio, late night, human"
```

Choose the visual *interpretation* — not "scene 3 is a chart" but "scene 3 makes
the viewer feel the eight hours". Twenty identical layouts is the failure mode
this kit exists to prevent.

Before you pick a component for a scene, answer the question a director answers:

> **What does the viewer SEE in this beat?**

If the honest answer is "the sentence, but bigger", you do not have a scene yet.
The exception is the small number of beats where the sentence *is* the argument
(see `skills/faceless-video/SKILL.md`, "When text is the right answer").

### Stage 3 — Scriptwriting
Narration first. Everything else is timed to it.

- Natural, spoken, contemporary language.
- Malayalam when asked: real Malayalam script, written as people speak it.
- No claims Alomato cannot support. No invented customers, numbers or features.
- **Never state a price.** Ever.
- **No women, no children** in the copy either: no "she", no examples built
  around a female customer, no names that imply one.
- **No music.** Narration and designed effects only.

If narration audio was supplied, use it. If it was not: write the final script,
prepare the exact Google AI Studio Generate Speech handoff
(`docs/GOOGLE-AI-STUDIO-GENERATE-SPEECH.md`), and **stop**. Do not synthesise a
placeholder voice and do not proceed. Say what you are waiting for.

### Stage 4 — Visual development
Per scene, in `project.json`:

| field | meaning |
|---|---|
| `family` | `motion`, `interface`, `data`, `diagram`, `typography`, `metaphor`, `brand`, `human` |
| `component` | id from `resolve/fusion/components/` |
| `asset` | name from `assets/manifest.json` |
| `at` | the spoken word this scene starts on |
| `text` | on-screen words |
| `events` | named moments inside the scene, for SFX sync |

Scenes are anchored to **words**, not seconds, so re-recording does not break the
edit. A `footage` scene must have a real `asset`: a component can never stand in
for real footage. That substitution is exactly what made the old films generic.

**Every scene needs a world, not a ground.** A scene with nothing to look at is
still dead air — but the answer is a *constructed world* (a field, a stage, a
form, an interface), not a photograph behind graphics. See "Motion is the primary
visual language" above.

**The motion floor** (enforced by `artScore()` and `scripts/motion-qc.mjs`):

| floor | value | why |
|---|---|---|
| motion share of runtime | ≥ 55% | a film of stills is a slideshow |
| footage ceiling | ≤ 50% | photography supports the film, it does not become it |
| layers per scene | 3 | background + content + atmosphere |
| simultaneous properties per entrance | 3 | transform + opacity + filter, minimum |
| ambient motion per scene | ≥ 1 | the frame is never completely still |
| overshoot | ≤ 8% | bouncing reads as amateur |
| linear moves | 0 | linear easing is a machine tell |
| `RESOLVE` verb | ≤ 1 per film | it is an argument, not a flourish |

Generated plates (`plate-*.png`) are backdrops and count as neither motion nor
photography. They cannot carry a scene on their own.

### Stage 5 — Asset acquisition (only if the plan actually needs media)

Most films built with this kit need **no** acquired media: the picture is
constructed by the motion engine. Run this stage only when the plan contains a
scene whose idea is a real place or a real human moment, and where motion could
not carry it.

When it does run — real files, real licences:

```bash
python3 resolve/lib/assets.py search "interior studio daylight" --n 8
python3 resolve/lib/assets.py acquire "interior studio daylight" \
    --project projects/<slug> --name studio-interior --intent "real, warm, human"
python3 resolve/lib/assets.py acquire "city at night" \
    --project projects/<slug> --name night-city --video --intent "cinematic"
python3 resolve/lib/assets.py audit projects/<slug>
```

The tool refuses NC/ND/unclear licences, watermarked files, low-resolution
files, 3D-marketplace thumbnails and historical artworks. It downloads only what
passes, records provenance, and reports what it rejected and why. Read the
rejections: if everything was rejected, your query is wrong, not the tool.

**Look at every asset you keep.** Open the file. A licence-clean photograph of
the wrong thing is still wrong — a contact sheet of everything you acquired is
five minutes' work and catches the fish-market-for-an-interiors-film mistake
before it reaches a plan:

```bash
python3 - <<'EOF'
from PIL import Image; import os, glob
files = [f for f in sorted(glob.glob("projects/<slug>/assets/media/*")) if "plate-" not in f]
sheet = Image.new("RGB", (4*300, 2*220), (20,20,20))
for i, f in enumerate(files[:8]):
    im = Image.open(f).convert("RGB"); im.thumbnail((300,220))
    sheet.paste(im, ((i%4)*300, (i//4)*220))
sheet.save("/tmp/assets.jpg")
EOF
```

Delete what does not fit. An irrelevant file in the manifest is a liability, not
an option.

### Stage 6 — Production
```bash
python3 resolve/lib/plan_timeline.py projects/<slug>     # plan, offline, testable
python3 scripts/run_demo.py --render                    # build + render in Resolve
```

Through MCP the sequence is: `build_timeline_from_plan` → `timeline_inspect` →
`inspect_grab_frame` → `render_start`. The plan is computed and validated before
Resolve is touched, so timing faults are cheap to find.

### Stage 7 — Quality inspection (mandatory)
Export frames from the **rendered timeline** and look at them. Score against the
10-category framework. **90/100 minimum.** Any critical defect forces a revision
regardless of score.

The gate is two scripts, and it works on any MP4 — a Resolve render included:

```bash
node scripts/inspect.mjs <slug>      # container + frame QC on the rendered file
node scripts/critique.mjs <slug>     # 10-category score, 90/100 pass mark
node scripts/critique.mjs <slug> --init    # scaffold the written review
```

`critique.mjs` measures the *rendered frames* (duplicate frames, palette
violations, blank scenes, density monotony) and requires a written review.

**The review is seven perspectives, not one grader.** Each has to write at
least two timestamped observations, each naming the scene, and each marked
`keep` or `fix`. A critique that neither keeps nor fixes anything is decoration.

| perspective | the question it must answer |
|---|---|
| `creative_director` | Is there an idea here, and is it worth a client's money? |
| `art_director` | Does every frame belong to one visual world? |
| `motion_designer` | Does every move have a reason, and does the type behave? |
| `editor` | Does the cut have rhythm and a turn? |
| `audience` | Does this land on a person who was not briefed? |
| `client` | Would I pay for this and show it to my board? |
| `inspector` | Is any of this broken, unsafe or unlicensed? |

The review is **input**; the verdict is **output**. They are separate files:

```
projects/<slug>/out/review.json     you write this
projects/<slug>/out/critique.json   the gate writes this
```

Any category scoring above half marks needs at least two pieces of evidence.
A category with a high score and no observation is rejected as
`score-without-evidence`, which is itself a critical defect — the mechanism
that stops "9/10 typography, looks great".

Pass mark is **90/100**. Critical defects force rejection regardless of score,
and **a skip is never a pass**. If the score is below 90 the answer is to fix
the film, never to lower the score. `critique.mjs` prints that instruction
every time it fails, deliberately.

Two of the ten categories are where this kit loses most of its marks in
practice, and both are honest losses rather than bugs:

- **`sync`** scores zero if there is no narration, because nothing can be in
  sync. A silent film scores zero there, not a generous default.
- **`finish`** falls when the material is found rather than shot. Documentary
  photographs of a real place can hold a film together; they cannot make it look
  commissioned.

**Clipping is measured on the DOM, not guessed from pixels.** `render.mjs`
walks every text block at each scene's settled time and writes
`out/type-geometry.json`. A photograph has high-contrast edges in its margins
too — a window frame, a skirting board — and a pixel heuristic cannot tell those
from a headline. The browser knows exactly where the type is, so the browser is
asked. If that file is absent the pixel check still runs as a fallback.

**Motion QC runs on the rendered file, after inspection:**

```bash
node scripts/motion-qc.mjs <slug>
```

It samples the actual MP4 and measures the things `inspect.mjs` cannot see:
liveness (are frames visibly changing, or is the film holding still), how many
frame regions move simultaneously (one region is a slide-in), exposure range,
transition variety (two identical transitions in a row is a template tell), the
motion share, and whether the `RESOLVE` verb was spent more than once. It exits
non-zero on a critical finding. A render is not finished until this passes.

**The poster gate runs first, on the plan, before any render exists:**

| finding | what it catches |
|---|---|
| `motion-floor` | less than 55% of the runtime built as motion design |
| `footage-ceiling` | photography exceeding 50% of the runtime |
| `repeated-layout` | fewer than 60% distinct layouts across the film |
| `logo-in-every-scene` | brand furniture used as a layout anchor |

All four are **critical**: they block delivery and cannot be declined. If one
fires, the fix is never "change the background colour, the font, the logo
placement or the animation speed" — it is to change what the viewer is looking
at.

The same rule applies to the motion QC findings. A `liveness` failure is not
fixed by making the existing tweens faster; it is fixed by giving the scene
something that actually happens in it.

Never approve because it rendered. Never write a report about frames you did not
open.

Ask the ten questions in `docs/POSTER-GATE.md` out loud, in writing, before you
sign anything off.

### Stage 8 — Delivery
```bash
node scripts/deliver.mjs <slug>      # final packaging + credits + report
python3 resolve/lib/assets.py credits projects/<slug>
```

Always separate **implemented** from **verified** in the delivery notes.

---

## 1b. Building a motion scene — the working method

This is the part that is not a rule but a discipline. It is how a scene becomes a
piece of motion design instead of a layout with tweens on it.

### 1. State the visual idea in one sentence, before opening a file

Write it in the plan, in `data.idea`. If the sentence contains "then the text
fades in", you do not have an idea yet. Good ideas sound like:

- "the sentence is struck through and re-set, and the second half inherits the
  first half's position on the page" (`mo-kinetic`)
- "a dashboard is drawn in the order a dashboard is built, and then a cursor
  causes something to change" (`mo-ui-build`)
- "a signal travels the real edges of a graph, and each node it reaches pulses"
  (`mo-field`)
- "one form morphs through four jobs because all four have the same 48 vertices"
  (`mo-morph`)

### 2. Choose the card by the *idea*, never by the layout

```bash
node scripts/cards.mjs suggest --job <job>
```

If no existing card expresses the idea, write a new one — that is the expected
path, not the exception. The library is a vocabulary, not a menu. A new card is
about 150 lines: layers, a form or an interface, one continuous gesture.

### 3. Choreograph, do not decorate

Every beat below is a decision with a reason:

| | |
|---|---|
| **what moves first** | the thing whose change *causes* the rest. In `mo-open` the seed lands and the halo is the *consequence*. In `mo-kinetic` the strike causes the dispersal. |
| **what moves in relation to what** | the form in `mo-open` travels right *because* the words are arriving on the left. Two elements animating into pre-assigned slots is not choreography. |
| **stagger** | 40–200ms, and never synchronised. Use `STAGGER` from `motion-language.js`. |
| **easing** | one of the six named curves. Linear is a QC failure. |
| **overshoot** | ≤ 8%, and only where a physical settle is being described. |
| **the empty frame** | a beat where nothing enters is a beat where something *leaves* or *changes*. Dead air is a QC failure under `liveness`. |
| **the handoff** | every card that is not the last exports a `_handoff` object saying where its form, camera or baseline ends up, so the next scene continues rather than restarts. |

### 4. Build the three layers, always

`background` (a field with a slow drift), `content` (the composition), and
`atmosphere` (grain, a single light sweep, ambient motion). The framework gives
you them via `layers(host)`; use it rather than hand-rolling divs.

### 5. Use the four verbs, not a fifth one

`FOCUS` (narrow attention), `ASSEMBLE` (build from parts), `DISPERSE` (throw
apart on individual trajectories), `RESOLVE` (the film's conclusion, spent
once). They live in `library/motion/verbs.js` and the QC gate counts them. If a
scene needs a motion that none of the four describes, that is a signal the idea
is not clear yet.

### 6. The forms are the identity — reuse them

Every fill form in `primitives.js` has exactly **48 vertices**, so any form
morphs into any other by tweening `attr: { d }`. This is what replaces
`MorphSVGPlugin` (which is not installed and must not be imported). Never draw a
one-off shape for a scene: pick a form, or add one to `FORMS` at 48 vertices.

The seed — a rounded square with one cut corner — is the one element the brand
may repeat. **Do not put the logo in every scene** and **do not force brand
colours into every object**: the language is recognisable through behaviour, not
through repetition.

### 7. Look at the frames before claiming the scene works

```bash
node scripts/render.mjs <slug> --from-frame 0 --to-frame 90
node_modules/ffmpeg-static/ffmpeg -y -i projects/<slug>/out/<slug>.mp4 \
  -filter_complex "[0:v]select='eq(n\,10)+eq(n\,40)+eq(n\,70)',scale=520:293,tile=3x1" \
  -frames:v 1 /tmp/strip.png
```

Then **open `/tmp/strip.png`**. Code review has passed scenes that rendered as a
grey blob, a flat red wipe and a cropped headline. Only the image shows it. Do
not sign off a motion card without reading a frame strip — and remember that
`-ss` before `-i` snaps to a keyframe, so extract by frame number when the
timing matters.

### 8. Transitions carry meaning or they do not exist

The brand transition is `form` (the seed closes over the outgoing scene and opens
onto the incoming one). It takes a direction: `form:right:0.85`. Use it where the
cut is a continuation; use a hard cut where the film should jolt. **Never run the
same transition twice in a row** — the QC gate counts it, and it is the clearest
template tell there is.

---

## 2. Sound

Narration + purposeful SFX + at most one subtle ambience bed.

**No background music. Ever.** Not a "soft bed", not a "light underscore".

The API cannot set track levels or fades, so the mix is produced as **one stem**
and placed on one audio track. That makes the mix verifiable from the file rather
than from a claim about it.

---

## 3. Brand rules (non-negotiable)

- Alomato is an **enquiry-management automation system that includes a
  chatbot** — not "a chatbot".
- It **automates the work**, it does not replace human conversations.
- Never invent features, customers, testimonials or results.
- Mention the **30-day free trial** where it fits naturally.
- **Never include pricing.**
- Malayalam: real script, natural register, never split graphemes or vowel
  signs — word/line/whole-text animation only.
- Promo Reel CTA: **COMMENT "DETAILS"**.
- Use the real brand identity: <https://swaidathimannil.github.io/alomato/>

---

## 4. Rules that are enforced in code

These are not advice; they will reject your work.

| rule | where |
|---|---|
| Scene anchors must be spoken words that exist | `plan_timeline.py` |
| First content by 0.45 s | `plan_timeline.py` |
| No scene under 0.8 s; no silent overlaps | `plan_timeline.py` |
| No three consecutive scenes in one family; no family over 45% | `plan_timeline.py` |
| `footage` scenes need a real asset | `plan_timeline.py` |
| No music category in SFX | `plan_timeline.py` |
| SFX cue density ceiling | `plan_timeline.py` |
| Unknown style ids rejected | `plan_timeline.py` |
| Licences checked, dimensions decoded, provenance recorded | `assets.py` |
| Components compile, manifests valid, families covered | `build_components.py` / `styles.py` |
| Malayalam word/line-only rule present in every style | `styles.py` |

When a rule rejects you, **fix the work**. Do not lower the rule.

---

## 5. What you may and may not claim

- Only claim a Resolve operation succeeded if the tool returned success from a
  real Resolve. `resolve_status` reports `mocked: true` for the test double —
  check it.
- Only claim you inspected a frame if you opened a file exported from the
  timeline.
- Separate **implemented** from **verified** in every report.
- If you hit the iteration limit, say so and report the defects honestly.
