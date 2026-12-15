# Audit · the creative-intelligence architecture

**Date:** 2026-12-10 · **Scope:** every dependency on the preset style library and
on prescriptive creative instructions. **Outcome:** the library is removed; a
per-project creative direction replaces it.

---

## 1. The diagnosis in one paragraph

The kit shipped **15 preset art directions** (`resolve/styles/*.json`). A project
*chose* one — by id, ranked by a keyword search (`styles.py --for "…"`) — and the
style then dictated the palette, the type, the composition permissions, the
motion, the transitions, the depth, the light, the component mix, the sound
palette and the references. That is a catalogue of visual identities, and it made
two things true at once: every film began from one of fifteen pre-made looks, and
the agent's job was *selection* rather than *direction*. The brief's complaint —
"the same template with different colours" — is what a preset library
produces when the presets themselves are structurally similar and the agent is
rewarded for picking one quickly.

The architectural error is not the number of styles. It is that **identity was
data the agent chose instead of a decision the agent made.**

---

## 2. Mapping the current creative pipeline

```
research/audience.md
      ↓
 research/hooks.json  ──▶  creative-brief.json     (concept, hook, idea)
      ↓                          ↓
  script  ──▶  speech hand-off (SPEECH-HANDOFF.json)
      ↓
  narration + word timings  ──▶  plan.json / project.json
      ↓                               ↓
  styles.py --for "…"  ──────▶  choose a style id
      ↓                               ↓
  resolve/styles/<id>.json  ──▶ plan_timeline.py (validates the id exists)
      ↓                               ↓
  Engine A: runtime.js fetch(resolve/styles/<id>.json)
            → style-runtime.js → --alo-* tokens → cards
  Engine B: server.py _component_colour_bindings(style) → Fusion colours
            make_plates.py reads style['palette']['roles']
      ↓
  critique / motion-qc / inspect  → review.json  → deliver
```

The style manifest touched **every stage after the brief**, and it was required
to exist (an unknown id raised `PlanError`), so the preset was load-bearing.

---

## 3. Every dependency on the style architecture

| # | file | dependency | what it does | disposition |
| --- | --- | --- | --- | --- |
| D1 | `resolve/styles/*.json` (15) | the preset library | palette, type, composition, motion, transition, depth, light, graphics, component mix, sound, references | **delete** |
| D2 | `resolve/lib/styles.py` | validator + ranker | `--list`, `--show`, `--for "…"` keyword ranking of presets; cross-refs components | **delete** (replaced by `scripts/direction.mjs`) |
| D3 | `library/motion/style-runtime.js` | manifest → CSS tokens | compiles a *style* to `--alo-*`; `validateStyle`; `stylePermissions` | **replace** with `library/motion/direction.js` |
| D4 | `engine/runtime.js` `applyStyle()` | fetches `../resolve/styles/<id>.json`, merges `plan.styleOverrides` | the only bridge from a manifest to a frame | **replace** with `applyDirection()` reading the project's own direction |
| D5 | `engine/runtime.js` `resolveComposition()` | falls back to `style.composition.defaultComposition` | the preset decided layout variety | **replace** with direction → narrative job → authored default |
| D6 | `engine/player.html` | imports `style-runtime.js` | exposes `__ALO_STYLE_RUNTIME__` | **repoint** to `direction.js` |
| D7 | `resolve/lib/plan_timeline.py` | `project["style"]`; raises if id unknown; `scene.style`; emits `plan["style"]` | the style id was a required, validated field | **replace** with an optional inline `direction` object; no preset lookup |
| D8 | `resolve/mcp/server.py` `_component_colour_bindings(style_id)` | reads `resolve/styles/<id>.json` for `Text1` | coloured Resolve components from a preset | **replace**: read colours from `plan["direction"]["colour"]` |
| D9 | `scripts/make_plates.py` | reads `resolve/styles/<plan.style>.json` for `ground/deep/accent/ink` | generated plates derived from the preset palette | **replace**: read the direction's colours |
| D10 | `scripts/new-project.mjs` | scaffolds `project.json` with `style: "editorial-warm"` | every new project began on a preset | **replace**: scaffold an empty `direction.json` to author |
| D11 | `scripts/preflight.mjs` | `"use a style, not colour overrides"`; brand token whitelist | told the agent to pick a style instead of choosing colour | **reword**: colours come from the direction, within brand bounds |
| D12 | `scripts/creative.mjs` | `--brief` prints the brief; no direction step | no place for the agent to author a direction | **extend**: `direction` subcommand |
| D13 | `tests/run-tests.mjs` | 5 tests: "every component is referenced by at least one style"; "every style validates"; "style compiles to tokens including both tone lights"; "every style states word/line Malayalam"; fixture `style: "editorial-warm"` | enforced the preset library | **rewrite** as direction tests |
| D14 | `tests/test_mcp.py` | `BASE_PROJECT["style"] = "editorial-warm"` | fixture depended on a preset | **replace** with an inline direction |
| D15 | `install.sh`, `app/bridge.py` | stage and check `resolve/styles/` | the preset directory was part of the install contract | **rename** to `direction` support (no preset dir to stage; bridge checks it is *absent*) |
| D16 | `package.json` | `styles`, `resolve:styles` scripts | CLI entry to the ranker | **replace** with `direction`, `resolve:direction` |
| D17 | Docs: `AGENTS.md` (6 places), `README.md`, `docs/WORKFLOW.md`, `docs/TWO-ENGINES.md`, `docs/INSTALL.md`, `skills/visual-standard`, `skills/creative-direction`, `skills/motion-cards`, `skills/visual-storytelling`, `skills/video-production`, `skills/motion-graphics` | "pick a style from resolve/styles/"; "Let the style's composition.containers decide"; "the style supplies the light" | taught selection | **rewrite** as creative direction |
| D18 | `projects/motion-demo/plan.json` | `style: "after-hours-nocturne"`; `data.composition` per scene | the demo was a preset plus a layout | **replace** with an authored direction |
| D19 | `scripts/lib/critique-rules.mjs` | fixes referencing "the style's palette ground", "the style's containers permission" | diagnostic text told the fixer to edit a preset | **reword** to the direction |

### What is NOT a style dependency and stays

- `brand/tokens.css`, `brand/brand.css`, `brand/fonts` — genuine brand identity
  (locked colour tokens, Plus Jakarta Sans, Noto Sans Malayalam, logo).
- `library/motion/{primitives,verbs,motion-language,light,composition,svg}.js`
  and `motion.css` — the motion vocabulary and the light *schemes*. A scheme is a
  lighting mechanism, not a look; the direction names which one.
- `library/cards/*` (35 cards) — reusable visual capabilities. They are not
  required; a direction may use none of them.
- `resolve/fusion/components` — Resolve-native components. Also capabilities.
- Audio analysis, alignment, timeline, render, inspect, critique, deliver.
- The Malayalam word/line-only rule — a shaping truth, not an aesthetic. It moves
  into the direction schema as a required statement.

---

## 4. The replacement architecture

```
research/audience.md → research/hooks.json → creative-brief.json
      ↓
  DIRECTION  ──▶  the agent AUTHORED this project's direction
                 (visual world · colour · typography · visual language ·
                  motion & cinematography · boundaries · quality bar)
      ↓
  scripts/direction.mjs --check   validates the mechanism (not the taste)
      ↓
  projects/<slug>/direction.json  ──▶ the 14-part creative handoff (--brief)
      ↓
  plan.json: scenes name `composition`; `plan.direction` inline OR the file
      ↓
  library/motion/direction.js  ──▶ direction → --alo-* tokens (Engine A)
  resolve/lib/plan_timeline.py ──▶ accepts the direction object (Engine B)
      ↓
  critique: creative-quality findings (originality, drift, template-film,
            word-illustration, ending) + the existing craft rules
```

### 4a. `library/motion/direction.js` — direction → tokens

The proven machinery (token compiler, contrast maths, light schemes, tone
separation) is kept. What changes is the **input**: not `resolve/styles/<id>.json`
but an object the agent writes for this project.

Required of a direction (mechanism, not taste):

| field | why it is required |
| --- | --- |
| `colour.ground` / `.ink` | type must be readable. Contrast ≥ 4.5:1 is checked, not assumed. |
| `colour.accent` (+ `accentDeep`, `muted`, `surface`, `highlight`) | *the agent chooses the colours* — must be brand-legal (accent in the red/gold hue range, no blue/purple). |
| `colour.shifts[]` | where and why colour changes at a narrative turn. Optional but prompted. |
| `type.display.family` | a face must be named; must exist in `brand/fonts` or a bundled family. |
| `type.indic.rule` | **required, non-negotiable**: word/line-only animation. |
| `light.scheme` + `light.direction` | light has a source and a direction, or it is decoration. |
| `composition.containers` | stated true/false — the decision that stops every film making the same boxes. |
| `motion.enterMode` | the film's dominant arrival behaviour, in the known vocabulary. |
| `world` | the visual world, in prose — what the film inhabits. |

Everything left unspecified is *derived* from what is specified (a dark ground
gets its own tints and light; a warm ground gets warm hairlines). That is
inference from the author's decisions, not selection from a library.

### 4b. What replaces "style selection"

The agent writes `projects/<slug>/direction.json`. There is no `--for` search, no
ranked list, no ids to pick. `scripts/direction.mjs --scaffold` writes an **empty**
direction with the questions on it (not pre-filled answers), the way
`new-project.mjs` writes an empty hook file. `--check` validates the mechanism.
`--brief` prints the 14-part handoff for the video-generating agent.

### 4c. What the quality control measures that it did not

`critique-rules.mjs` gains findings that are about *creative* quality rather than
technical compliance:

- `template-film` — the film's settled frames share a dominant third and its
  scenes share a layout signature: a collection of animated templates.
- `word-illustration` — most scenes carry their spoken words as on-screen text
  with no distinct visual idea (`textArea` high, layout repeated).
- `no-turn` / `no-ending` — the plan has no structural break (a turn) or no
  closing beat that resolves.
- `decorative-motion` — motion with no stated reason (`motionWhy`) on media
  scenes; ambient drift on a still beat.
- `direction-drift` — the rendered ground/palette contradicts the authored
  direction (ground off-brand is kept; this adds "off the *direction*").

These live in the code gate and name the actual problem so the agent can redesign
the material rather than nudge speeds or colours.

---

## 5. Non-negotiable constraints that survive

- Religious-symbolism prohibition (`motion-language.js` REFUSED, motion-qc).
- Content restrictions: no women/children as subjects, no stock people, no
  cityscapes, no invented statistics, no pricing, no background music.
- Brand colours (7 tokens) and the accent-hue rule; no blue/purple.
- Bundle-only fonts; Plus Jakarta Sans default; Noto Sans Malayalam for Indic.
- Malayalam word/line-only animation.
- Both engines; the render, inspect, critique, deliver chain.
- Narration/audio policy and alignment.
- Licensing and the claim ledger.

---

## 6. Decisions taken deliberately

1. **Keep the light/composition/motion vocabularies.** A light scheme
   (`raking`/`window`/`bounce`/`pool`/`wash`) and a motion vocabulary
   (`EASE.*`, `enter()` modes, the 48-vertex forms) are *mechanisms*. The brief
   forbids preset *identities*, not reusable production capability.
2. **Keep 35 cards.** They are capabilities the agent may ignore. They are not a
   required sequence and no rule mandates using them.
3. **No new preset collection.** No "50 directions" folder, no dynamic
   direction-selector. `direction.json` is authored per project.
4. **Remove the style tests, do not weaken them.** Replace with direction tests
   that check the mechanism (contrast, vocabulary, required statements).

---

## 7. What was built (verification record)

The audit above diagnosed; this is what actually changed and what proved it.

### Removed

- `resolve/styles/` (15 presets), `resolve/lib/styles.py`, `library/motion/style-runtime.js`.
- Style ids from `plan_timeline.py` and `tests/test_mcp.py`; style tests from `tests/run-tests.mjs`; `styles`/`resolve:styles` npm scripts; style syncing from `install.sh` and `app/bridge.py`; style references in AGENTS.md, README.md, docs/{WORKFLOW,TWO-ENGINES,INSTALL}.md and six skills.
- A regression test now fails the build if the library, a style script, or a `resolve/styles/` code path reappears.

### Added

- `library/motion/direction.js` — `directionTokens`, `applyDirection`, `directionPermissions`, `validateDirection`, `scaffoldDirection`. Replaces the style compiler; validates mechanism only (contrast ≥ 4.5, accent hue in the brand red/gold range, blue/purple refused, bundled display family, Malayalam word/line rule, light scheme + direction, containers declared, enter mode valid).
- `scripts/direction.mjs` — `--scaffold` (empty direction + the questions), `--check`, `--show`, `--brief` (the 14-part creative handoff).
- `docs/CREATIVE-DIRECTION.md` — the direction schema, what the validator checks, how it reaches the render, and the QC findings that judge the direction.
- `projects/motion-demo/direction.json` — the demo's authored direction (dark ground `#14100E`, warm ink, oxide accent spent once at the turn, raking light from the upper right, gold key, land entrances).
- `scripts/critique.mjs` carries the project's direction into the measurements: palette and hue windows derive from the brand plus every saturated colour the direction declares.
- `scripts/lib/visual-metrics.py` — `hueWindows` (per-project allowed hue windows), `inTransition` carried per frame.
- `library/motion/direction.js` dark light reads the direction's `light.strength`.

### QC rebuilt around creative quality

New findings in `scripts/lib/critique-rules.mjs`:

- `template-film` (critical) — same dominant third across scenes AND the plan repeats one layout signature.
- `direction-drift` (major) — frames render on a ground the direction did not author (tone switches exempt).
- `word-illustration` (major) — most settled frames are mostly type.
- `no-turn` / `no-ending` — the film never changes its visual idea, or closes on its opening.
- `decorative-motion` — footage moves with no stated `motionWhy`.
- `ground-off-brand` now measures against the authored ground when a direction exists.
- `palette-off-brand` measures against the declared palette, not a fixed list.

### Rules fixed by the demo

- `critique.mjs` transition windows read `s.transition` (the field the plan carries), not a non-existent `s.tr`. Entrance frames are no longer measured inside the seam.
- The settle sample is the frame the viewer rests on (70% of the scene), not 0.9 s into a build-out.
- `inspect.mjs` variety reads the composition axis, not `scene.family`.
- `inspect.mjs` dead-frame check is direction-aware (`pix_th` derived from the authored ground) and uses the real `pix_th` option.
- `marketing: false` projects drop the marketing category from the total (the ratio stays the same standard).
- `empty-entrance` ignores frames inside the incoming transition.
- `mo-morph` fits its role sequence to the scene length; `.alo-mo-type` uses `text-wrap: balance`; `radial` copy sits off-centre.

### Evidence

- `node tests/run-tests.mjs` → **162/162**; `python3 tests/test_mcp.py` → **78/78**.
- `node scripts/direction.mjs motion-demo --check` → valid: ground `#14100E`, ink `#F4EBE3` (16.1:1), accent `#C02028`.
- `node scripts/inspect.mjs motion-demo` → format/aspect/duration/black/flat/variety/plan all PASS (audio WARN: no narration supplied).
- `node scripts/critique.mjs motion-demo` → 0 findings, 88/100 at iteration 2 (below the 90 pass mark; the review's own residual notes are the honest gap).
