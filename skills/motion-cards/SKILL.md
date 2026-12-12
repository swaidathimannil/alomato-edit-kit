# Skill · motion cards (Hyperframes)

How to write a `mo-*` card: what it must contain, what it must not, and how to
tell whether it works. Read `AGENTS.md` §1b first — this is the mechanics of it.

A motion card is not a layout with a transition on it. It is one continuous
gesture that carries an idea. If you cannot state the idea in a sentence before
opening the file, the card is already wrong.

## The file set

```
library/cards/mo-<name>/card.js     the composition + its timeline
library/cards/mo-<name>/card.css    only what the card itself owns
```

Register it, then it is available to any plan:

```bash
npm run cards     # regenerates library/cards/index.js + cards.css
```

`build-cards.mjs` prepends `library/motion/motion.css` to the generated
`cards.css`, so every card inherits the field, grain, sweep, type scale and 2.5D
stage. Do not re-import it.

## The skeleton

```js
/* mo-example — one line saying what this scene is.
   @alo jobs=...          which roles it can play in a film
   @alo best=...          the situation it is right for
   @alo avoid=...         when it is the wrong choice
   @alo family=motion axis=... dense=... motion=...
   @alo sound=0.4,0.8     peaks, for SFX sync
   @alo kind=motion

   THE ONE MOVE
   ------------
   One paragraph. What happens, what causes it, and why that is the idea. */

import { svg, path, group, radialGradient, boxFor } from "../../motion/svg.js";
import { enter, assemble, disperse, ambient } from "../../motion/verbs.js";
import { DUR, EASE, STAGGER } from "../../motion/motion-language.js";

export default function moExample(host, data, ctx) {
  const { gsap, K } = ctx;

  host.innerHTML = `
    <div class="alo-mo alo-c-ex">
      <div class="alo-mo-bg"><div class="alo-mo-field alo-c-ex__field"></div></div>
      <div class="alo-mo-content">
        <div class="alo-c-ex__canvas"></div>
        <!-- the composition -->
      </div>
      <div class="alo-mo-atmosphere">
        <div class="alo-mo-grain"></div>
        <div class="alo-mo-sweep alo-c-ex__sweep"></div>
      </div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const root = svg(q(".alo-c-ex__canvas"), { viewBox: "auto" });

  const tl = gsap.timeline();
  // ... the gesture
  return tl;   // PAUSED. The runtime owns the clock.
}

export const moExample_handoff = { form: "lens-cut", cx: 0, cy: 0, scale: 1 };
```

`ctx` gives you `gsap` and `K` (the kit helpers: `escape`, `rich`,
`splitWords`, `hasMalayalam`). Nothing else. The timeline must be returned
paused — the runtime seeks it frame by frame.

## Rule zero — no religious symbolism

Read `AGENTS.md` §"A hard boundary" before drawing anything. In a card, the three
that catch people are:

- **a cross-hair.** A full-height vertical crossed by a full-width horizontal is
  a cross, however it is labelled in the code. Use an open bracket or an offset
  arc.
- **a halo.** A `<circle>` with a glow is a halo. Use an off-centre ellipse, and
  push the gradient's `fx`/`fy` off-axis.
- **a ring around a subject.** A closed circle encircling a form is an aureole.
  Use a bracket, an arc, or nothing.

`motion-qc` fails the render on any of these. Do not "fix" it by editing the
check.

## The seven rules

**1. Three layers, by construction.** `alo-mo-bg`, `alo-mo-content`,
`alo-mo-atmosphere`. The QC gate reads the file for them.

**2. Never redeclare `.alo-mo-field`.** Vary the field with the tone modifier
(`.alo-c-ex--dark`, `--light`) and a card-scoped class, never by writing
`background:` onto `.alo-mo-field` itself. A more specific rule silently
overriding the field is how a scene rendered on cream with invisible type.

**3. Forms come from `primitives.js`.** All fill forms are exactly 48 vertices,
which is why `attr: { d }` tweens are a morph rather than a cross-fade. Never
hand-draw a one-off shape; add it to `FORMS` at 48 vertices if you need one.

**4. `viewBox: "auto"`.** `svg()` derives the viewBox from the frame's aspect
(100 units on the short axis, extended symmetrically on the long axis). Forms are
authored on a 100×100 square, so a hardcoded `"0 0 100 100"` in a 16:9 frame
scales that square to *cover* the frame and crops the top and bottom off every
form. If you need the frame's real extent, use `boxFor(aspect)`.

**5. Place SVG elements through GSAP, not through the `transform` attribute.** A
CSS transform tween replaces the attribute. If you position a node with
`transform="translate(x y)"` and then tween its `scale`, it collapses to the
origin. Use `gsap.set(el, { x, y, scale })`. And remember the forms are authored
*centred on (50, 50)*, so an absolute target `(x, y)` needs `x - 50, y - 50`.

**6. Words, never letters.** `K.splitWords(element)` returns the inner spans and
does the script-safe wrapping. Letter-level splitting breaks Malayalam and
Arabic joining — `SCRIPT_RULES` gates it to Latin and the library must not
violate that.

**7. The gesture is causal.** Something moves *because* something else changed.
Two elements animating into pre-assigned slots is a layout, not choreography.
Look at `mo-open` (the form travels to make room for the words) and
`mo-kinetic` (the strike causes the dispersal).

## Entrance, exit, ambient

```js
enter(gsap, words, { tl, at: 2.3, y: 46, scale: 0.9, blur: 12,
                     duration: 0.85, stagger: STAGGER.base, direction: "sequence" });
```

`enter()` enforces the three-property rule itself (transform + opacity + filter)
and clamps overshoot to `OVERSHOOT.max`. Do not hand-roll `gsap.from` for an
entrance; you will forget the third property.

`exit()` is compound by rule: scale carries the direction of travel and blur
hides the sampling.

`ambient()` gives the frame continuous low-amplitude motion for the whole scene.
Every card needs one.

## The handoff

Every card except the last exports `mo<Name>_handoff`: where its form, camera or
baseline ends up. The next card starts from there, so the cut is a continuation.
A card without a handoff restarts the film.

## Judging it — read a frame strip, always

```bash
node scripts/render.mjs <slug> --from-frame 0 --to-frame 90
node_modules/ffmpeg-static/ffmpeg -y -i projects/<slug>/out/<slug>.mp4 \
  -filter_complex "[0:v]select='eq(n\,10)+eq(n\,40)+eq(n\,70)',scale=520:293,tile=3x1" \
  -frames:v 1 /tmp/strip.png
```

Open `/tmp/strip.png`. Then, when the whole film exists:

```bash
node scripts/motion-qc.mjs <slug>
```

These three bugs all passed code review and were only visible in a frame:

- a form rendered at 1/10 scale in the top-left corner (viewBox unit mismatch)
- a glow rendered as a flat black disc (gradient not resolving; the fill silently
  falls back to black)
- a headline clipped by 188px (absolutely-positioned type inside a flow block)

Extraction notes: `-ss` before `-i` snaps to the nearest keyframe, so extract by
frame number (`select=eq(n\,N)`) when the timing matters — and check the file
exists, because `select` past the end silently produces nothing.
