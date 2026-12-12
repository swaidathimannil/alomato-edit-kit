# Motion reference analysis

What world-class motion design actually does, extracted as reusable principles.
This is the creative basis for `library/motion/`. Every rule in that library
traces back to something on this page.

**These are studies, not sources.** No layout, asset, animation or identity from
any work below appears in Alomato output. What is taken is the *principle* — the
reason a move works — and it is re-expressed in Alomato's own shapes, colours and
type. An agent that reproduces a reference has failed; an agent that can say
*which principle it is using and why* has done the job.

---

## 1 · Figma Config — the primitives system

The most directly transferable structure in contemporary brand motion.

Figma built the Config identity from **three primitives that already existed in
their own toolbar** — rectangle, circle, polygon — and treated them as the
"jumping off point for anyone designing." Each shape expands into a *supergraphic*
(a more complex configuration of itself). Then they codified four motion verbs:

| principle | mechanism | what it means |
|---|---|---|
| **Shift** | rotating position, perspective change | diverse points of view converging |
| **Transform** | shape morphing | constant reinvention |
| **Amplify** | cascading patterns, scale multiplication | a tool scaling your vision |
| **Activate** | neighbouring shapes sparking each other | collaboration |

And crucially: **a single glyph can ripple outward and transform a full
composition.** One primitive is the seed for a whole scene.

**What we take:** a small, fixed set of primitives; a small, fixed set of motion
verbs; and the rule that every scene must be derivable from a primitive
transforming. That is the entire architecture of `library/motion/primitives.js`.

**What we do not take:** their colour blocking, their glyph shapes, their
15fps handicraft treatment, their specific supergraphics.

---

## 2 · Quran.org — recomposition as identity

The organizing idea: the Arabic word قرآن can be recomposed into a circle, a
teardrop, a heart, a square, an eight-pointed star — **"while preserving the same
letters and identity."** One form, many configurations, unmistakably the same
thing. Gould Studio's principle: the mark begins with the word itself.

Motion consequence: the identity lives in *transformation between
configurations*, not in a logo placement. The brand is recognisable because of
how it moves from one form to another, not because it is stamped on every frame.

**What we take:** the idea that an identity can be a *transformation rule* rather
than a fixed mark. Alomato's version: the lens/seed shape can become a card, a
window, a chart, a cursor, a word-carrying container — same form, recomposed.
This is why `morph` is the centerpiece primitive and why the brand reveal is a
recomposition rather than a logo drop.

**What we do not take:** the calligraphy, the palette, the religious identity,
any specific form.

---

## 3 · Apple — physics and restraint

From the reverse-engineering literature, the actual mechanics — not the vibe:

- **Asymmetric easing.** Not symmetric Easy Ease. The velocity peaks around 60%
  through and decelerates hard. Curve: `cubic-bezier(0.4, 0, 0.2, 1)` for UI,
  steeper for cinematic. Symmetric easing is *the* tell of amateur motion.
- **Contextual duration.** 100ms hover · 150ms press · 250ms modal · 350ms page
  transition. Not one duration for everything. In film terms: micro-elements get
  short durations, hero elements get long ones, and the ratio is what reads as
  intentional.
- **Anchor points are deliberate.** Icons scale from the corner, buttons press
  from the centre, cards slide from the trailing edge. Scaling from the centre of
  everything is what makes motion look mechanical. This maps directly to CSS
  `transform-origin` and it is the single most-neglected detail in generated
  motion.
- **Overshoot is 5–8%, never 20%.** Past that it reads as cartoony.
- **Depth on the Z axis.** Elements scale 94%→100% rather than only translating.
  Movement with a scale component reads as dimensional; movement without it reads
  as a slide.
- **Restraint.** "Only one element moves at a time, with longer holds." A hero
  animation of 12s and a micro-interaction of 0.4s use the same curve.

**What we take:** the easing family, the duration ladder, the transform-origin
discipline, the 5–8% overshoot, Z-scale on every entrance, and the willingness to
hold still. All encoded in `library/motion/verbs.js`.

---

## 4 · Google — choreography and system coherence

Material Design's contribution is not a look, it is a *coordination model*:

- **Motion is one system.** Elements that belong together share a spatial
  relationship, and that relationship survives transformation. A card that
  becomes a full screen is the *same object* growing, not a new screen fading in.
- **Container transform.** The signature move: a small element expands into the
  full composition. The eye tracks one thing, so the cut is invisible.
- **Meaningful transitions over decoration.** A transition should explain the
  spatial relationship between two states.

**What we take:** the container-transform as a scene-building verb
(`verbs.transform.container`) and the rule that a scene change should be carried
by an object the viewer was already watching.

---

## 5 · The measured craft rules

Synthesised from the product-launch-video and Awwwards-tier writing, filtered to
what is verifiable rather than aspirational:

**Motion density floor** — the numbers that separate "designed" from "a fade":

- Every element entrance changes **three or more properties simultaneously**
  (opacity + transform + filter). A bare fade is not an animation.
- Every scene has **three independent layers**: background (slow ambient),
  content (primary animation), atmosphere (particles, light, texture).
- At least **one continuous ambient motion** per scene, so nothing is ever
  completely static.
- Scene exits are **compound** (opacity + scale + blur), never a plain fade.

**Choreography:**

- **Stagger, never synchronise.** 80–200ms between grouped elements. Stagger
  direction carries meaning: top-to-bottom = hierarchy, left-to-right = sequence,
  centre-out = radiance.
- **Momentum transfers.** If a scene exits moving left, the next enters from the
  left. Energy does not vanish at a cut.
- **Transformation over translation.** An element that *transforms into* its state
  feels like it was always there; one that slides in from off-screen feels
  imported.
- **No two consecutive scenes use the same motion pattern.**

**Rhythm:**

- Internal rhythm (speed within a shot), external rhythm (cut frequency), macro
  rhythm (the arc). Held frames gain a part per spoken idea — narrated explainers
  cut 0–10 times a minute, kinetic montages 40+.
- A push-in that starts slow and accelerates at the end reads as *discovery*.
  Constant velocity reads as a machine.

**Typography:**

- Lowering frame rate can be a deliberate warmth signal (Figma, 15fps), but it is
  a strong authorial choice — not a default.
- Kinetic type must be *meaning-aligned*: a word about speed enters fast, a word
  about calm drifts. Motion that contradicts the word is noise.
- **Arabic/Indic scripts break only at the letter.** Chrome keeps cursive joins
  inside word-level spans, but letter-level spans break the joins and
  letter-spacing is ignored. Letter-level kinetics are Latin-only. Malayalam
  conjuncts and chillu are the same class of problem. This is why Alomato's
  kinetic type operates on **words, never letters**, for any Indic script — see
  `library/motion/text.js` and the `indic-motion` rule.

---

## 6 · What "premium" actually resolves to

Stripped of adjectives, five checkable things:

1. **Asymmetric easing on every move**, from a small named set of curves.
2. **Deliberate transform-origins** — things grow from where they belong.
3. **Multiple properties in concert**, never a bare opacity change.
4. **Holds** — stillness placed on purpose, so motion has something to be
   measured against.
5. **Continuity** — one object carries the eye across the cut.

Every one of those is testable, and all five are measured by
`scripts/motion-qc.mjs`.

---

## 7 · Anti-principles (what we explicitly refuse)

Observed in bad generated motion, and named so the QC gate can catch them:

- Ken Burns on stills as the primary animation.
- Every element fading up from 20px below, identically, forever.
- Linear easing.
- Scaling everything from the centre.
- Bounce on everything (overshoot > 15%).
- Particles with no spatial meaning, added for "energy".
- A transition that exists only to hide a hard cut.
- Twelve cards with the same rounded rectangle and different words.
- Motion that fights the words it is animating.
- Splitting Malayalam into letters.

Each of these is a finding in the motion gate.
