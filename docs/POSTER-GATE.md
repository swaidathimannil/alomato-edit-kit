# The poster gate

> **REVERSED.** This gate used to ask whether a film had *enough photography* in
> it (≥35% of scenes). That standard produced photograph-led films and rejected
> motion-designed ones, so it has been inverted: the gate now asks whether a film
> has enough **motion design** and whether photography has crept past its
> ceiling. The history below is kept because the reasoning about *why* a
> poster-shaped film fails is still correct — only the remedy changed. Where this
> page says "carried by real media", read "built as motion design"; where it says
> "footage floor", read "motion floor".


A film can be technically correct and still be a collection of boring posters: a
static advertisement formatted as video, not storytelling. That failure is worth
naming precisely, because it is easy to ship and hard to unsee once accepted.

It is never one bad scene. It is a formula repeated: a ground, a logo, a small
category label, an enormous headline, a few rounded rectangles and pills, another
text block, a decorative offer badge. Eighteen variations on one poster.

This page exists so that failure cannot quietly return. It is enforced by code,
not by good intentions.

---

## 1. What was actually wrong

Moving the pipeline to DaVinci Resolve does not fix this by itself. The defect
was upstream of the renderer:

| layer | what it did | consequence |
|---|---|---|
| **Component library** | all 16 components were built from `Background` + `RectangleMask` + `TextPlus` | nothing in the library could hold a photograph or a shot |
| **Motion** | every component animated one way: opacity, `12 + idx*6` frames | 16 components, one gesture — nothing in the frame ever moved |
| **Asset policy** | plates were generated per scene to sit *behind* the type | every scene had a backdrop and no subject |
| **Planner** | variety was counted on family *labels* | eight families of poster passed as "variety" |
| **Skills** | "nine out of ten beats should be a card"; a flat ban on stock footage | actively instructed the agent to produce this |
| **QC** | measured frames: blank, clipping, palette, duplicates | a tidy poster sequence passes every one |

The old demo proved it: 14 vector/typography scenes, 0 footage, 0 humans, one
palette — and a green test suite.

**The lesson is structural, not aesthetic.** Each layer was individually
reasonable. Together they made one outcome inevitable.

---

## 2. What changed

### Components can now carry a real picture

Four footage-bearing components exist, and they are the ones that make a film:

| component | carries |
|---|---|
| `cinematic-shot` | a graded real shot, optional caption, slow push |
| `environment-shot` | a wide that says where we are |
| `human-shot` | a person, with a name plate only when needed |
| `device-shot` | a phone or laptop UI over a real world shot |

The compiler enforces the contract: declare `media: true` and you must have a
`MediaIn` tool; have a `MediaIn` and you must declare it. The server refuses to
apply a footage component with no media — a component drawing over black is a
missing source, not a design.

### Motion has a vocabulary

Nine named choreographies instead of one fade: `fade`, `settle`, `pop`,
`mask-wipe`, `push-in`, `drift`, `count`, `draw-on`, `spotlight`. Each is a set of
Fusion expressions over comp time (no keyframes exist in the API). A component
declares its `choreo`; the generator emits the movement. Scale drifts are kept
small — 4% reads as a camera breathing, 30% reads as a PowerPoint zoom.

Only **scalar** inputs are animated. `Center` and point-valued `Size` are left
alone on purpose: expressions on Point inputs are not verified here, and an
unverified expression that fails silently inside Resolve is worse than an honest,
smaller vocabulary. Camera translation belongs on the clip's Transform.

### The planner refuses a slideshow

`analyse_realism()` measures the plan before anything is rendered:

- **≥ 55%** of scenes built as motion design (a choreographed component), and
  **≤ 50%** carried by photographs or footage. Historically this read
  "**≥ 35%** of scenes carried by real footage or
  photography
- generated plates do **not** count; they are backdrops
- **≤ 40%** typography-only scenes
- **≥ 60%** distinct layouts (component, not family label)

The variety rule still exists (family runs, dominance) but it was never enough on
its own, and it is not the only thing standing between an agent and a
delivered poster deck.

### Four critical findings

Enforced identically in `preflight`, `critique` and `deliver`, from one source of
truth (`scripts/lib/critique-rules.mjs` → `planPosterFindings`):

| id | catches |
|---|---|
| `motion-floor` | under 55% of scenes built as motion design |
| `footage-ceiling` | more than 50% of scenes carried by photographs |
| `graphics-only-scenes` | 3+ consecutive drawn graphics with no picture |
| `repeated-layout` | under 60% distinct layouts |
| `logo-in-every-scene` | brand furniture in more than 20% of scenes |

All four are in `CRITICAL_IDS`: they block delivery regardless of score and
**cannot be declined** with a written reason. A warning you can argue away is not
a standard.

The gate runs on the *plan*, so it fires before a render is attempted — and
`critique` reports it even when no MP4 exists.

---

## 2b. Two constraints that change the answer

This brand puts **no women (and no children) on screen**, and uses **no music**.
Both are absolute and enforced (`AGENTS.md` §"Two absolute rules").

The first removes the easiest route out of poster-land — "put a person in it" —
which is why the replacement is *the trace of a person*: the desk still lit at
11:47 PM, the phone face-up with the unanswered thread, the empty studio, the
door left open. These are more specific than a stock face, they survive the
constraint, and they keep the film about the world rather than about type.

## 3. The ten questions

Answer these in writing before signing off any film. They are ordered from the
most obvious symptom to the most structural cause, so a "no" early on means stop
and fix the plan rather than the pixels.

1. **Does the video look like a slideshow of advertisements?**
2. **Are most scenes dominated by oversized headlines?**
3. **Are the same layouts repeated?**
4. **Is the logo unnecessarily repeated in every scene?**
5. **Are rounded rectangles and decorative UI elements being overused?**
6. **Does the video contain meaningful visual events?**
7. **Are actual visual resources used where appropriate?**
8. **Does the viewer experience a story, or read a sequence of cards?**
9. **Are the scenes visually distinct?**
10. **Would this look like a professional commercial rather than a generic
    AI-generated presentation?**

Four of them (1, 3, 4, 7) are now measured automatically. The other six are
judgement, and they belong in the written review with timestamps — an observation
without a timestamp is an opinion, and opinions do not pass this gate.

If the output resembles the reference frames, it fails. Do not fix it by changing
the background colour, the font, the logo placement or the animation speed.
Redesign the visual storytelling.

---

## 4. Where each rule lives

So that none of this can drift apart:

| rule | file |
|---|---|
| realism floor, variety | `resolve/lib/plan_timeline.py` (`analyse_realism`, `analyse_variety`) |
| poster findings | `scripts/lib/critique-rules.mjs` (`planPosterFindings`, `CRITICAL_IDS`) |
| preflight enforcement | `scripts/preflight.mjs` |
| critique gate (pre-render) | `scripts/critique.mjs` |
| delivery block | `scripts/deliver.mjs` |
| choreography vocabulary | `resolve/lib/build_components.py` |
| footage contract | `resolve/lib/build_components.py`, `resolve/mcp/server.py` |
| doctrine for agents | `AGENTS.md`, `skills/faceless-video/SKILL.md`, `skills/visual-storytelling/SKILL.md` |

Run `npm test` and `PYTHONPATH=resolve/mcp python3 tests/test_mcp.py`: the rules
above have tests that fail if they are removed or weakened.
