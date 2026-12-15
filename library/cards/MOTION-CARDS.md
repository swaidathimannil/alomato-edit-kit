# Motion cards

Five cards, one system. A motion card is a scene built from forms that move —
not a layout with a transition on it. Read `skills/motion-cards/SKILL.md` before
editing one; this file is what a director reads before choosing one.

| card | the one move | default composition | tone |
| --- | --- | --- | --- |
| `mo-open` | a form arrives, then makes room for the words | `radial` | dark |
| `mo-kinetic` | a word lands; the strike causes the next line | `lower-third` | dark / light |
| `mo-field` | a network of nodes resolves around a core | `field` | dark |
| `mo-morph` | one form decomposes into another | `planar` | dark |
| `mo-ui-build` | an interface builds itself, piece by piece | `planar` | dark / light |

---

## What every motion card shares

- **Three layers.** `.alo-mo-bg` (the field) · `.alo-mo-content` (the
  composition) · `.alo-mo-atmosphere` (grain, sweep). The QC gate reads for them.
- **Tone owns the ground; the style owns the light.** The card root carries
  `data-tone="dark|ink|light"`. `--alo-mo-ground`, `--alo-mo-ink`,
  `--alo-mo-ink-soft` and `--alo-mo-field-light` resolve from it. A style sets
  `--alo-light`, `--alo-light-dark` and `--alo-light-light` (scheme + direction);
  the tone picks which light falls on its own ground. A light style can host a
  dark card and a dark style can host a light card, and neither becomes
  unreadable.
- **Composition is the scene's, not this card's.** The copy block carries
  `.alo-mo-copy`; `library/motion/composition.css` positions it for whichever
  composition the scene named. `card.css` must not hardcode the copy anchor.
- **The gesture is causal.** Something moves because something else changed.
- **`viewBox: "auto"`**, 48-vertex forms from `primitives.js`, GSAP for
  placement, `K.splitWords` (never letters), and the timeline returned paused.
- **An SVG wash only on a dark tone, and only when no style supplies the light.**

---

# `mo-open`

**Intended use.** The film's first frame — or the first frame of a new act. One
form arrives, settles, and moves aside so the claim has room. Use it once, at the
top, or twice at most when an act opens on a new idea.

**Visual concept.** A form is placed on the field and given weight; it lands
rather than appears. The words then enter the space the form has opened. The
frame reads as *something has just been put down*, which is why it opens a film.

**Composition rules.** Default `radial`. Works in `full-bleed` and `lower-third`.
The form wants at least 40% of the frame on the opposite side of the copy. Do not
centre the form over the copy; the composition must keep them apart.

**Animation behaviour.** `enter()` in `land` mode: the form arrives with
anticipation and settles on `EASE.land` (`back.out(1.12)`), overshoot clamped to
`OVERSHOOT.max`. Follow-through (`follow`) carries the last 4% of the move after
the form has visually stopped. The headline staggers per word after the form
clears its slot. `mo-open` opens the timeline on the gesture — nothing else in it
should move first.

**Variations.** `tone: "dark"` (default) or `"light"`. `data.composition` any of
the twelve; `full-bleed` makes the form the whole frame. The form itself is
whichever `PRIM` the card reaches for — swap the primitive for a fluid style
(`blob`, `arc`) versus a geometric one (`lens`, `window`).

**Transition behaviour.** The seam is drawn from the *next* scene's composition.
`full-bleed` opens an arc, `radial` opens an iris, `lower-third` keeps the brand
chamfer. The card itself has no exit animation — the runtime's seam closes over
it.

**Responsive behaviour.** Vertical: the composition system turns lateral layouts
into top/bottom bands (`body.fmt-vertical` rules in `composition.css`), so the
form sits above the type rather than beside it. The headline scales on the
`--alo-t-display` token and `max-width: 20ch`; the safe area is `--alo-safe-x/y`.

**Restrictions.** One claim only; no paragraph. No second form competing for the
same arrival. Never place type over the form.

**Example.**

```json
{ "id": "s1", "card": "mo-open", "composition": "full-bleed",
  "data": { "kicker": "Alomato", "headline": "The work does not wait.", "tone": "dark" } }
```

---

# `mo-kinetic`

**Intended use.** A line that turns — the beat where an idea is corrected in
front of the viewer. Two states, the second replacing the first.

**Visual concept.** A word comes down as a strike. The strike is the cause: the
first statement is carried off by it, and the second statement takes its place.
The audience should be able to say *because* after watching it.

**Composition rules.** Default `lower-third`. `left-column` is the strongest
partner — the strike crosses the column and the correction re-sets in it. Do not
use `radial`; the strike needs a straight line to travel.

**Animation behaviour.** Word-level split (`K.splitWords`), a per-word stagger
(`STAGGER.med`), the strike drawn on `EASE.snap`, the exit and re-entry of the
two states overlapping so there is never an empty frame. `enter()` in `land`
mode for the second statement, so the correction settles instead of appearing.

**Variations.** `tone: "dark"` or `"light"` (the light tone re-colours the
strike, rule and kicker — no wash is drawn on it). `lines` is a pair; `turn` is
the time the correction lands. Swap the strike for an underline or a rule via
the card's own mark.

**Transition behaviour.** Follows the incoming composition; a `left-column`
scene parts on a vertical seam.

**Responsive behaviour.** The stack is centered on the text measure, not the
frame. In vertical the `lower-third` band holds; `left-column` collapses to a
band at the foot of the frame.

**Restrictions.** Two lines, not three. The strike is the argument — do not use
it decoratively. Never split by letter (breaks Malayalam/Arabic joining, gated by
`SCRIPT_RULES`).

**Example.**

```json
{ "id": "s2", "card": "mo-kinetic", "composition": "left-column",
  "data": { "kicker": "Enquiries", "tone": "light",
            "lines": ["Every message is an enquiry.", "Every enquiry is a decision."],
            "turn": 1.6 } }
```

---

# `mo-field`

**Intended use.** A system, a network, a spread — anything that is *many things
connected*. The beat where the viewer sees the reach of the business.

**Visual concept.** A field of nodes with a dense core, a few satellites and one
node deliberately further out to give the composition a direction. The graph
reads as a system rather than a grid; a random scatter looks like a screensaver
and the eye cannot follow a signal.

**Composition rules.** Default `field`. `radial` gives the nodes a centre of
gravity; `full-bleed` lets the field occupy the whole frame. Keep the copy out of
the dense core — the nodes will read as noise behind type.

**Animation behaviour.** Nodes arrive on `EASE.discover` from their own
neighbour's position, so the field resolves outward from the core rather than
bouncing in. A slow ambient drift keeps the field alive without a floating loop;
the drift is `ambient`, not a per-node tween.

**Variations.** Node count follows `density` (the style's `type-scale` and the
card's `dense` annotation). A geometric style draws nodes as `lens`; a fluid one
as `blob`. The wash is drawn only on a dark tone with no style light.

**Transition behaviour.** A field scene opens as a `band` seam.

**Responsive behaviour.** Vertical: the field tightens to the upper two thirds
and the copy moves to the `lower-third` band. Node radius scales with the short
axis (the `svg()` viewBox contract), so the graph does not become a blur in 9:16.

**Restrictions.** No random positions — every node has a reason for where it is.
No numbers or labels on nodes unless they are real data with a source.

**Example.**

```json
{ "id": "s4", "card": "mo-field", "composition": "radial",
  "data": { "kicker": "One enquiry",
            "headline": "One enquiry touches every part of the studio.", "tone": "dark" } }
```

---

# `mo-morph`

**Intended use.** A change of state — one thing becoming another. Use it where
the argument is *transformation*: before/after, manual/automated, silent/answered.

**Visual concept.** One form is held as a constant reference while it
decomposes into another. The constant is what lets the audience read a change;
without something fixed, a morph is just noise.

**Composition rules.** Default `planar` — the form sits on a plane that gives it
depth, the copy beside it. `off-centre-focal` works for a product-shaped form.
The morph should happen in the open space, not behind the word.

**Animation behaviour.** The form is tweened `attr: { d }` between two 48-vertex
forms, so it is a morph and not a cross-fade. A role label changes with the
state. `EASE.land` on the arrival of the new form; the old form's departure is
follow-through, not a separate move.

**Variations.** Any pair of forms from `primitives.js` (13 primitives, 26 named
shapes) — geometric into organic is the strongest contrast. A style's
`shapeFluency` biases which family to reach for.

**Transition behaviour.** A `planar` scene opens on a `wedge` seam.

**Responsive behaviour.** In vertical the plane turns to face the camera and the
copy goes beneath it. The form stays on the short axis so the morph still reads.

**Restrictions.** One morph per card. Two simultaneous morphs compete and neither
reads. Do not morph a form that carries type.

**Example.**

```json
{ "id": "s5", "card": "mo-morph", "composition": "planar",
  "data": { "kicker": "Before", "headline": "A person was the system.", "tone": "dark" } }
```

---

# `mo-ui-build`

**Intended use.** The product, or the result of the work — an interface that
builds itself to show what the system does. Not a screenshot; a construction.

**Visual concept.** An interface assembles from its parts in the order a user
would meet them: the frame, then the row, then the value, then the confirmation.
The build is the argument — the viewer watches the thing become real.

**Composition rules.** Default `planar`. `frame-in-frame` is the honest choice
when the interface is genuinely a window; `off-centre-focal` when the build is a
small object in a large frame. Never let the panel take more than half the frame —
`panelDominance` reads the rendered frame and `panel-dominant` fires above half.

**Animation behaviour.** Parts arrive in a causal order on `EASE.construct`
(`exp.out`), each with a short hold before the next, so the build reads as a
sequence rather than a cascade. The last part is the confirmation; that is the
one that gets `land`.

**Variations.** `tone: "dark"` or `"light"`. The interface's density follows the
scene's job: a single value is a `kpi-row`; a flow is a `mechanism`. Swap the
built object for a chart, a message thread or a booking row — but keep the
causal order.

**Transition behaviour.** A `planar` scene opens on a `wedge` seam; a
`frame-in-frame` scene keeps the brand chamfer.

**Responsive behaviour.** The interface is built at the frame's scale, not at a
desktop's: rows collapse in vertical and the type uses the `--alo-t-*` scale.
The panel never crosses the safe margin.

**Restrictions.** No fake dashboards. Every value shown must be a verified
number (see AGENTS.md — no invented statistics). The interface is a
demonstration of what the work does, not a screenshot of software that does not
exist.

**Example.**

```json
{ "id": "s6", "card": "mo-ui-build", "composition": "planar",
  "data": { "kicker": "The system", "headline": "It answers while you sleep.",
            "tone": "dark" } }
```

---

## Choosing between them

- **An arrival?** `mo-open`.
- **A correction, in words?** `mo-kinetic`.
- **Many things connected?** `mo-field`.
- **One thing becoming another?** `mo-morph`.
- **A thing being built?** `mo-ui-build`.

If two apply, the scene's *job* picks: an opening takes `mo-open`, a mechanism
takes `mo-ui-build`. If none apply, the scene probably wants a still card — and
a still card is not a failure.
