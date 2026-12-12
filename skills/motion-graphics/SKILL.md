# Skill · motion graphics (Fusion)

How to use, extend and add reusable motion components without breaking the brand.

Motion graphics in this kit are **Fusion components** applied to clips in
Resolve — not HTML cards, not CSS. The creative questions are the same; the
medium is not.


## The shared motion language — both engines, one identity

Before choosing a component in either engine, the film's motion language is fixed
by `library/motion/motion-language.js`. Fusion cannot import it, but it is the
authority on *what the motion means*, and a component that contradicts it is
wrong even if it renders:

| concept | Engine A (cards) | Engine B (Fusion) |
|---|---|---|
| the form | a 48-vertex path in `primitives.js`, tweened as `attr: {d}` | a polygon/SVG source whose **point count never changes** between poses |
| the verbs | `FOCUS / ASSEMBLE / DISPERSE / RESOLVE` in `verbs.js` | the component's `choreo` field names the same verb |
| the curves | `EASE.settle / snap / glide / release / discover / ambient` | the same easing shapes as Spline/Smoother keyframe handles |
| the floor | `DENSITY` — 3 layers, 3 properties, ambient, ≤8% overshoot, 0 linear | the component's `motion` string must describe ≥3 simultaneous properties |
| the transition | `form` — the seed closes and opens (`runtime.js`) | shape-wipe via a matte whose silhouette is the same cut-corner form |

**Never translate a card's implementation into Fusion.** A CSS blur, a
`filter`, a `radial-gradient` field and a GSAP timeline do not all exist in
Fusion; a Fusion Ellipse, a DirectionalBlur and a keyframe spline do not all
exist in the browser. Implement the *behaviour* in each engine's native tools.

### What a Fusion component must declare to count as motion

`plan_timeline.py` reads each component manifest. A scene built by a component
that declares `choreo` counts toward the motion floor; a component that only
presents a frame does not. If a component's motion is a single push, it is a
photograph with a camera move, and the gate says so:

```bash
npm run poster -- projects/<slug>
# motion 15/18 scenes built as motion · photography 3/18 · 14 distinct layouts
```

### Adding a component that holds up

1. Name the **one move** in `purpose`, in the same voice as the cards ("the
   structure is drawn, then a signal travels it").
2. Set `choreo` to the verb that move is.
3. Keyframe at least three properties on the same tool, and stagger the tools
   6–12 frames apart — never all on frame 0.
4. Leave something moving for the whole shot: an ambient drift, a travelling
   highlight, a slow push. A component that finishes at frame 20 is dead for the
   rest of the scene.
5. Regenerate and check:
   ```bash
   python3 resolve/lib/build_components.py
   python3 resolve/lib/build_components.py --check
   ```

## Anatomy of a component

```
resolve/fusion/components/<id>.json        manifest — the source of truth
resolve/fusion/components/<id>.setting     generated Fusion macro (Lua)
resolve/fusion/components/<id>.docs.json   generated docs
```

Never hand-edit a `.setting`. Edit the manifest, then:

```bash
python3 resolve/lib/build_components.py            # regenerate
python3 resolve/lib/build_components.py --check    # are they current?
```

`--check` failing means someone edited a manifest without regenerating, or edited
a `.setting` by hand. Both are how a library quietly rots.

### The manifest

```json
{
  "id": "kinetic-headline",
  "name": "Kinetic Headline",
  "family": "typography",
  "purpose": "one sentence, one idea, set large",
  "inputs": {
    "Headline": { "type": "text", "default": "Headline" }
  },
  "motion": "word-level entrance, 12-18 frames, cubic settle",
  "entrance": "per word, staggered",
  "exit": "fade with the scene or hold",
  "props": { "size": "display scale from the style", "colour": "style ink" },
  "docs": "..."
}
```

### The generated `.setting`

A Fusion macro in Lua with a fixed convention set, so components compose:

- **stagger** — `12 + idx*6` frames, uniformly. A component that invents its own
  rhythm stops matching its neighbours. This is the *sequence* of entrances; the
  *gesture* of each one comes from the component's `choreo`.

### Choreography — nine gestures, not one

An earlier version of this kit animated every component with the same opacity
fade. Sixteen components, one movement: nothing in the frame ever moved, only
appeared, and the films read as a deck of posters that had been cross-faded.

A component now declares a `choreo` in its manifest:

| choreo | the gesture | typically used by |
|---|---|---|
| `fade` | opacity only — a quiet card | rarely; it is the fallback |
| `settle` | arrives 10% large and settles to size | headlines, chat, notifications |
| `pop` | fast scale-up, expo-out landing | a beat that must land |
| `mask-wipe` | a hard edge travels across the frame | chapter marks, before/after |
| `push-in` | slow scale across the whole shot | footage, dashboards |
| `drift` | slow pull-back across the whole shot | environments, aftermath |
| `count` | number resolves from small/dim to full | numbers, stats |
| `draw-on` | rules and bars extend from a point | diagrams |
| `spotlight` | a radial mask opens onto the subject | quotes, marks |

Only **scalar** inputs are animated. `Center` is a Point input and expressions on
it are not verified in this environment, so translation and camera moves belong on
the clip's Transform at the timeline level, not in a component expression.

A new component must pick an existing choreo. Adding a tenth is a design decision:
add it to `CHOREO_DOC` in `build_components.py` with a one-line description of the
gesture, or the build fails.
- **published inputs** — `Inputs = { Tool_Field = { Value = ... } }`, so a caller
  binds by name and never needs to know Fusion tool numbers.
- **opacity mapping** — TextPlus→`Opacity`, masks→`MaskOpacity`, Merge→`Blend`,
  Background→`BackgroundAlpha`.
- **balanced Lua** — the generator checks structure, and a malformed macro fails
  the build rather than failing inside Resolve at render time.

## Animating without keyframes

The Resolve Python API exposes **no keyframes** on timeline items. Animation comes
from Fusion expressions that read comp time:

```lua
time >= 18 and 1 or (time / 18)     -- 0→1 over 18 frames, then hold
```

Set it through MCP `fusion_expression`, or bake it into a component's `.setting`
so the animation ships with the component.

Consequence for design: **an animation is a curve of a property over time**, not a
sequence of keyframe events. Design the curve. `time>=18 and 1 or (time/18)` is a
linear fade; easing is arithmetic on `time`:

```lua
-- cubic settle: fast in, soft landing
t = math.min(1, time / 18); 1 - (1 - t)^3
```

## The 20 components

| family | components |
|---|---|
| **footage** | `cinematic-shot`, `environment-shot` |
| **human** | `human-shot`, `human-silhouette`, `human-presence`, `studio-team` |
| interface | `device-shot`, `dashboard-panel`, `chat-exchange`, `notification-stack` |
| typography | `kinetic-headline`, `kinetic-number`, `quote-card`, `lower-third`, `chapter-title` |
| data | `stat-pair`, `before-after` |
| diagram | `processing-flow` |
| metaphor | `ai-agent-core` |
| brand | `logo-endcard` |

The four components marked with a `MediaIn` — `cinematic-shot`, `human-shot`,
`environment-shot`, `device-shot` — are the ones that can carry a real picture.
Without them the library can only draw, and a film drawn entirely from
primitives is a poster sequence no matter how well each frame is set.

Every family must stay covered — `styles.py` fails the build if one is empty,
because a film that cannot show a person or a product is a film that will
substitute a rectangle for both.

## Design rules that keep them from looking AI-generated

1. **One idea per component.** A component that shows a chart *and* a headline
   *and* a logo is three components fighting.
2. **One gesture per component.** The hero tool carries the `choreo`; supporting
   tools enter behind it on the shared 6-frame stagger. A component where every
   element invents its own motion reads as several fades that happen to overlap.
3. **Settle, do not bounce.** Elastic easing reads as amateur. Cubic settle over
   12–18 frames.
4. **Motion must be motivated.** It enters because something arrived, or because
   the narration turned a corner. Motion for its own sake is decoration.
5. **Exit matters.** Most components hold and fade with the scene. A component
   that exits dramatically draws attention away from the next scene.
6. **Never animate type per character** in Malayalam. Word, line or whole-text
   only — a matra detached from its base is a broken glyph, not a design choice.

## Composition variety — the anti-slide rule

The planner enforces it before anything is rendered:

- no three consecutive scenes in the same family;
- no single family over 45% of the film;
- at least three families in any film of five or more scenes.

If a plan fails these, **change the composition family of the offending scene**.
Do not lower the rule. A film of twenty beautiful cards in the same layout is a
slide deck.

## Adding a component

1. Write the manifest with a real `purpose` — if you cannot state it in one
   sentence, the component is not a component, it is a design.
2. Pick its family. Check it is not a near-duplicate of an existing one.
3. Give it one entrance, one exit, and a way to be configured.
4. `python3 resolve/lib/build_components.py` then `--check`.
5. `python3 resolve/lib/styles.py` — at least one style should reference it, and
   its cross-references must resolve.
6. Apply it to a real clip and **grab a frame**: a component that has never been
   rendered has never been tested.

## Applying one

Through MCP:

```
fusion_apply_component { "component": "kinetic-headline",
                         "text": {"Headline": "11:47 PM"} }
```

`build_timeline_from_plan` does this automatically for every scene with a
component, binding the scene's `text` and the project style's ink colour. It
reports per scene — a component that failed to apply is a hole in the film, and it
says so.
