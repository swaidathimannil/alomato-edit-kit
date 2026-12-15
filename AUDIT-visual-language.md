# Visual design language — audit (evidence first)

Every finding below was measured on the kit as it stands, mostly by rendering a
real film and looking at its frames rather than reading code.

## A · The highest-severity findings

### A1 · The 15 art directions never reach Engine A

`resolve/styles/*.json` is read only by `resolve/lib/plan_timeline.py` and
`resolve/lib/styles.py`. `engine/player.html` loads `tokens.css`, `brand.css`,
`cards.css`, `player.css` — and `engine/runtime.js` never reads `plan.style`.
Engine A is the default engine, so in practice **the style system is
unimplemented where most films are made**, and every Engine A film is the same
film.

That is the root of "different visual styles produce similar-looking videos".
It is not that the styles are too similar; it is that they do not arrive.

### A2 · Style definitions are prose, not parameters

Even in Engine B, a style's composition rules are sentences: `"grid": "strict
12-col with visible baseline"`, `"hierarchy": "a plan view supplies the frame"`.
Nothing can read that into a render. A style is currently a description of a
look, not a *specification* of one.

### A3 · Every motion scene shares one skeleton

`mo-open`, `mo-kinetic`, `mo-field`, `mo-morph`, `mo-ui-build` declare five
different composition families, but they assemble the same way: full-bleed dark
ground → a radial warm wash → one SVG composition → a type stack pinned
bottom-left. Rendered frames show it plainly: five scenes, one layout.

### A4 · One gradient idiom does all the lighting

`.alo-mo-field` is a radial at 28%/30% plus one at 78%/74%. mo-kinetic has its
own at 22%/32% + 82%/84%. mo-open has a radial at 70%/74%. Parsed: "a radial
gradient in the corner". It is the shape of a generic AI background, and it is
in every scene. It also has no source, direction or reason — which is exactly
what the brief bans ("random glowing circles behind rectangular cards").

### A5 · A real defect, visible in a frame: light-tone scenes render pink with
invisible type

Measured on the motion-demo render at t = 6.8 s:

- ground reads **#F2CCC5**; the brand's ground is **#FBF3EE**
- the eyebrow label is `rgba(251,243,238,.55)` — light type on a light ground,
  roughly 1.3:1 contrast, effectively unreadable

Cause: `mo-kinetic` draws a full-frame SVG `rect` filled with a red radial wash
(`#E8563C` 0.26 → `#A11A22` 0.10) that is not tone-aware, and its `--light`
override only re-colours `.alo-c-kin__line`, not `.alo-c-kin__kick`.

Two defects in one frame, and both were invisible to the test suite because it
checks structure, not pixels.

### A6 · `enter()` is the universal default move

`enter()` defaults to `y:26, scale:.94, blur:8, ease: expo.out`, and essentially
every card calls it. So "fade up from 26px with a blur" is the film's whole
vocabulary for arrival. There is no anticipation, no follow-through, no
secondary motion, and no momentum.

### A7 · Overshoot is declared and then not implemented

`enter()` computes `o = min(overshoot, 0.08)` and applies it to the start scale,
but the easing is `expo.out` which never overshoots. The number is decorative.

### A8 · The form transition is one shape four times

`applyFormTransition` changes only a translate offset (`DIRS`). The shape, the
grow curve and the colour are identical for every transition. The vocabulary is
"the same rounded square, from four sides".

### A9 · No compositional intelligence anywhere

Nothing in `preflight`, `artScore` or `critique` knows about focal placement,
negative space, occupancy, symmetry, or whether a scene's visual is a rounded
box. `preflight` counts *families* — `javascript: typography×10` passes, because
ten different typographic cards are ten "families" of one idea.

### A10 · Quality checks measure correctness, not design

`inspect` and `motion-qc` measure blank frames, clipping, palette violation,
motion share, layers, ambient, easing, liveness, exposure range, transition
*names*. Every one of them can pass on a film that is a deck of rectangular
cards. None of them asks the questions in §14 of the brief: container
dominance, negative-space management, repetition of composition, lighting
consistency, depth, or whether the visual metaphor is generic.

---

## B · What is already good, and must be preserved

- **The morph contract.** 48 vertices on every form; `lens`/`card` are one
  continuous transformation. This is a genuinely strong idea.
- **`REQUIRED` brand and safety rules**, the `REFUSED` list, the palette
  discipline, the Malayalam word-only rule, the no-music rule. Untouchable.
- **The two engines and the routing between them.**
- **Word-anchored timing** (`beats.mjs`), captions, the narration EDL.
- **The seed/lens identity itself** — one form recomposing. It is original and
  it is the right idea; it is just under-developed into a real shape family.
- **Verb vocabulary** (focus/assemble/disperse/resolve/ambient). Right theory,
  thin implementation.

## C · The plan that follows from the audit

1. **Make a style a parameter set**, and make it reach Engine A. (A1, A2)
2. **Give lighting a source and a geometry** — a small library of named light
   *schemes* instead of a corner radial. (A4)
3. **Break the one-skeleton habit** — composition axes that actually change the
   frame's structure, driven by the style. (A3)
4. **Expand the form vocabulary** while keeping the 48-vertex morph contract:
   organic forms, open arcs, ribbons, wedges, stair-stepped growth. (A5-adjacent)
5. **Rebuild arrival motion** with anticipation, follow-through and real
   overshoot; add a secondary-motion layer. (A6, A7)
6. **Give transitions a content relationship** beyond a translate offset. (A8)
7. **Add compositional intelligence** as measurable findings. (A9)
8. **Add design-quality checks** that a rectangular deck cannot pass. (A10)
9. **Rewrite the agent-facing guidance** so the downstream agent chooses style,
   composition, component and motion from the idea. (brief §13)
10. **Fix the frame-visible defects** in A5 and re-render to prove it.

---

## Resolution (2026-12-10)

Implemented and verified in rendered frames; see `REWORK-2026-12.md` §"Rework 2
— the visual design language" for the full ledger. In summary:

| finding | status |
| --- | --- |
| A1 styles never reached Engine A | `style-runtime.js` + `applyStyle` in `runtime.js`; 15/15 styles compile and validate |
| A2 style rules were prose | `validateStyle` requires `composition.containers`, `light.scheme`, `motion.enterMode`; `composition.css` + `--alo-style-*` tokens are read by the player |
| A3 five `mo-*` cards, one skeleton | `data-comp` on every motion root + `composition.css`; `resolveComposition` picks per scene |
| A4 one corner-radial lit everything | `--alo-light` scheme+direction from the style; washes gated to dark tone with no style light |
| A5 light-tone ground `#F2CCC5`, ~1.3:1 kicker | tone owns the ground; `--alo-mo-ink` / `--alo-mo-kick` tokens; light-tone ink fixed on all five cards |
| A6 `enter()` one universal move | six modes, anticipation, clamped overshoot, follow-through |
| A7 `overshoot` never applied | applied in `enter()` and clamped to `OVERSHOOT.max` |
| A8 one form transition | five seam motifs chosen from the incoming composition |
| A9/A10 no composition intelligence in QA | `dominantThird`, `ground`, `panelDominance`, `textArea` measured per frame; `one-layout`, `ground-off-brand`, `panel-dominant`, `text-heavy` findings |

**Verified:** 158/158 JS tests, 78/78 MCP; `motion-demo` re-rendered — five
scenes, five distinct dominant thirds, all grounds warm, no panel dominance;
`motion-qc` 0 critical / 0 major / 11 passing.

**Not verified:** Engine B (Resolve) — no Resolve or GPU in this environment;
the style/composition parameters are consumed by Engine A only.
