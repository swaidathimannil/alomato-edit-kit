# Skill · motion cards (Hyperframes)

How to write a `mo-*` card — a reusable tool a scene may mount. **Cards are not
the primary path**: scenes are authored directly (see `AGENTS.md` §1b), and a
film can be made without ever naming a card. Write one when a tool genuinely
earns its place. Read `AGENTS.md` §1b first — this file is only the mechanics.

A card is not a layout with a transition on it. If you cannot state the idea
the card carries in a sentence before opening the file, the card is already
wrong.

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

**1. Three layers by convention.** `alo-mo-bg`, `alo-mo-content`,
`alo-mo-atmosphere` — the structure every `mo-*` card shares so cards compose
with each other. Nothing gates it; it is how the file set stays readable.

**2. Never redeclare `.alo-mo-field`.** Vary the field with the tone modifier
(`.alo-c-ex--dark`, `--light`) and a card-scoped class, never by writing
`background:` onto `.alo-mo-field` itself. A more specific rule silently
overriding the field is how a scene rendered on cream with invisible type.

**3. Forms that must morph come from `primitives.js`.** Its fill forms are
exactly 48 vertices, which is why `attr: { d }` tweens are a morph rather than a
cross-fade. A shape you never tween into another shape can be drawn directly.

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

**8. The composition is the scene's, not the card's.** Every motion card root
carries `data-comp="${data.composition || ''}"` and `data-tone="${tone}"`, and
its copy block carries `.alo-mo-copy`. `library/motion/composition.css` positions
the copy for whichever composition the scene named; the card's own `card.css`
should not hardcode `left`/`bottom`/`width` on the copy block — otherwise the
card cannot be re-composed by the scene that mounts it. If a card needs an
internal offset, use a custom property (`--alo-mo-copy-lift`).

**9. In colour, use the tone tokens — never `--alo-bg`.** Type on a motion card
reads `--alo-mo-ink`, `--alo-mo-ink-soft`, `--alo-mo-kick`; the ground reads
`--alo-mo-field-light` (which resolves to a dark-tone or light-tone light the
direction supplied), with the tone's own ground beneath it. Writing
`color: var(--alo-bg)` was the light-on-light bug: `--alo-bg` is the brand
paper, which happens to be right on a dark field and wrong on a light one.
A direction's `--alo-light` must never be the only thing painted on the field —
a `tone: "dark"` card under a light direction rendered light type on a light field.

**10. An SVG wash is a device for a dark field, and only when no direction is
supplying the light.** A red `radialGradient` rect over the canvas is what made
`mo-kinetic`'s light tone a pink `#F2CCC5` frame with an invisible kicker. Build
the wash only when `tone !== "light" && !window.__ALO_STYLE__`, and guard its
`ambient(...)` call on the element existing. The direction's own light is
already the light — a second wash is a glow with no source.

## Entrance, exit, ambient

```js
enter(gsap, words, { tl, at: 2.3, y: 46, scale: 0.9, blur: 12,
                     duration: 0.85, stagger: STAGGER.base, direction: "sequence" });
```

`enter()` is a tool: it applies transform + opacity + filter together and
clamps overshoot to `OVERSHOOT.max`, so entrances built with it behave
consistently. Hand-rolling `gsap.from` is allowed — it is just easier to get
wrong.

`exit()` is compound: scale carries the direction of travel and blur hides the
sampling.

`ambient()` gives the frame continuous low-amplitude motion for the whole
scene. Use it where the beat wants a live frame; stillness is also a choice.

## The handoff

Every card may export `mo<Name>_handoff`: where its form, camera or baseline
ends up. The next scene that continues from it starts from there, so the cut is
a continuation instead of a restart.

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
