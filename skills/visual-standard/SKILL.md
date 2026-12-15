# The visual standard

What separates work a client pays six figures for from work that merely renders
correctly — the reference is a studio-budget picture: an Apple-keynote frame, a
million-dollar cut, nothing that reads as "made by a template". Written as
things you can check, because "make it premium" is not an instruction.

## The one-sentence version

**A film looks expensive when every frame is about something, the light is
consistent, and nothing is there by accident.** Everything below is a way of
checking those three things.

## 1. Composition

**Do:** put the subject on a third and leave the opposite third open. Let the
type live in the open third. Compose for the crop — the frame must survive being
seen at 50% on a phone.

**Don't:** centre everything. Centre two things in a row and the film stops
having composition and starts having a template. Put type over the subject's
face, or over the subject at all.

**The test:** cover the type. Is what remains a *designed event* — something that
moved, formed, transformed or resolved on purpose? A photograph someone would
have taken anyway does not pass this test just by being a photograph.

### 1a. Compose for the scene, not for a list

There is no list of compositions to pick from. Composing the frame — where the
mass sits, where the eye lands, what must not be crowded — is part of deciding
what the viewer sees, and it is made per scene from the idea. The runtime will
position a scene's copy sensibly when the scene does not say otherwise
(`composition` on a scene is an optional hint the components read, e.g.
`"radial"`); naming one is never required.

### 1b. Variation is a property of the film, not a hope

`critique-rules.mjs` reads `dominantThird` from the rendered frames — the share
of ink mass in each of the nine thirds — and raises `one-layout` when most
scenes fall in the same third, whatever the plan called them. It is measured on
the picture, not declared in JSON: the gap it closes is a film whose every frame
puts the same weight in the same corner.

### 1c. The frame is not a container

The brief's most common failure: a rectangular card, a dashboard panel, a
border and a label, repeated. A composition has a ground, a form and a light;
it does not need a box. `panelDominance` measures the largest flat rectangle in
the rendered frame, and `panel-dominant` fires above half the frame. If the
answer to "what does the viewer see" is a panel with text on it, the scene is
not designed yet.

### 1d. Tone owns the ground; the direction supplies the palette

A scene declares a `tone` — `dark`, `ink` or `light`. That tone owns the ground
(`#150705` ink, or the paper ground), and the direction's palette supplies the
light that falls on it (its light is derived from the background it declares).
These are separate decisions. Before this, a light tone gave a `tone: "dark"`
scene a light field with light type on it, and a `tone: "light"` scene rendered
salmon `#F2CCC5` with an invisible kicker. Both are now impossible:
`--alo-mo-field-light` resolves to a dark-tone or light-tone light that
terminates on a real ground colour, and type reads `--alo-mo-ink` /
`--alo-mo-ink-soft` rather than the brand background directly. `ground-off-brand`
in the critique catches a ground that has left the warm palette.

### 1e. The transition is about the scene it reveals

A transition is a seam between two ideas. The runtime draws seam motifs —
`seed` (the brand chamfer), `iris`, `band`, `column`, `arc`, `wedge` — from the
**incoming** scene's composition when the scene does not name its own
(`"transition": "form:center:0.9"` with `motif` in the transition object names
one explicitly). A scene that declares nothing gets a **cut — no shape**: the
kit never volunteers its own form onto a film. Choose a seam the way you choose
a cut: because of what the next scene is — and choose cuts as often as seams.

## 2. Light

**Do:** pick one lighting state per act and hold it. Warm window light for the
world as it is; a single practical lamp for the turn; one cold, underexposed
frame — used once — for the moment about loss.

**Don't:** apply one grade to the whole film. That is a filter, not a look. Don't
use `mono` decoratively; if a frame is monochrome, the plan should say why.

**The test:** cover the type again. Could a colourist name the time of day from
the frame alone?

## 3. Camera

**Do:** commit. A push that means "we are going in" should be visible by the end
of the shot. A hold means the frame is good enough to stand still — say so.

**Don't:** drift because you cannot decide. Don't pan an 85mm detail; there is
no room. Don't move on every shot; a film where everything moves has no
emphasis.

**The test:** pause at any frame. Can you tell whether the camera was still or
moving, and does that answer suit the beat?

## 4. Type

**Do:** one type system. Headline scale in negative space. Two tones only —
light over photograph, ink on canvas — chosen by what is behind the words.

**Don't:** put copy in the middle of a picture. Don't set a paragraph on a
photograph; if the idea needs that many words, the narration should carry it.
Don't centre the last line for emphasis unless it is genuinely the last line of
the film.

**The test:** read the film with the sound off. If the captions alone do not
make the argument, the copy is not doing its job. If the captions alone *are*
the film, the pictures are not doing theirs.

## 5. Editing

**Do:** hold the opening longer than feels comfortable. Accelerate into the
turn. Then refuse to cut away at the end — the last frame should feel earned.

**Don't:** cut on every sentence. Don't put a transition where a cut belongs.
Don't cut away from the best frame in the film because the line has ended.

**The test:** tap the rhythm. If every beat is the same length, the film has a
metre and no music.

## 6. Colour and finishing

**Do:** restrict to four hues. Let one of them appear exactly once, on the word
that matters. Keep the grain. Vignette softly to keep the eye in frame.

**Don't:** lift the blacks until the image is grey. Don't add bloom, glow, lens
flares or light leaks. Don't let a scrim erase the photograph it sits on — that
turns a shot back into a blank card, which is the failure the whole `shot` card
exists to prevent.

**The test:** look at a frame at 200%. Is there evidence of a real place, or
only of a filter?

## 7. Motion design — the primary language, not a finish

**Do:** give every scene one move that *is* its idea. Let the move be a
transformation (the shape becomes something else) rather than a translation
(the shape slides somewhere). Let one element cause another's movement. Let a
morph finish; let a chart draw; let a signal travel a real path.

**Don't:** slide things in. Don't fade text up one word at a time as a default
rhythm — word stagger is a tool for a specific line, not a house style. Don't
let a scene end and sit there.

**The template tells:** one region of the frame moving at a time; linear
easing; identical consecutive transitions; the logo in every scene; the same
three hues on every object; a scene whose frames stop changing. The QC gate
counts the frame facts it can measure (liveness, exposure, symbolism); the rest
are for your eye while you watch.

**The test:** watch a single scene three times, then watch it with the sound off.
Does the motion still carry the meaning without a word of explanation? If it
becomes irritating, or if it stops meaning anything silently, it was decoration.

## 8. Sound

**Do:** one voice, close-miked, unhurried. Room tone. Two or three SFX that
belong to the world of the film — a door, a phone set down on wood.

**Don't:** use music. Ever. Don't fill silence; use it once, at the turn.

**The test:** listen with your eyes closed. Can you tell where you are?

## Non-negotiable: no religious symbolism

Alomato's audience and brand are Muslim. No Christian symbolism, no idols, no
devotional imagery — not as style, not as "a neutral grid", not as an artistic
reference. A cross-hair, a halo, a centred figure inside a ring, a triptych, an
arched portal: all of these have shipped here before, and all of them were added
by someone who thought they were drawing a graphic.

The test is not formal, it is the audience's: **would a Muslim client look at
this frame and see worship?** If yes, it does not ship. Enforced by
`motion-qc` → `forbidden-symbolism` (critical) and by `forbidden_religious()` in
the asset path.

## The six ways a good-looking motion film fails

1. **The poster** — a gradient, a label, a headline and a fade-up, five times.
   Fixed by giving each scene a *visual idea*, not by animating it harder.
2. **The one move repeated** — every scene slides, or every scene fades. Fixed
   by asking what each beat's own idea wants to do, instead of reusing what the
   last beat did.
3. **The orphan elements** — things animate beautifully but never in relation
   to one another. Fixed by giving each move a cause.
4. **The dead tail** — a scene finishes at 2s and sits until 4s. Fixed by
   timing the scene to its content, or by keeping ambient motion alive.
5. **The type doing the work** — captions explaining what the picture should
   have shown. Fixed by cutting the copy, not by enlarging it.
6. **The borrowed identity** — Apple's easing, Figma's glyphs, a stock
   photograph, an unmodified template transition. Fixed by deriving from the
   principles in `references/MOTION-ANALYSIS.md` and building the film's own
   visual language rather than assembling somebody else's.

## Measured, not asserted

What is still counted — and nothing else is:

| standard | floor | enforced by |
|---|---|---|
| pictures with a stated idea | 100% | `planPosterFindings` → `unrelated-stock` |
| brand furniture as layout anchor | 0 scenes | `planPosterFindings` → `logo-in-every-scene` |
| changing sampled frames | ≥ 70% | `motion-qc` → `liveness` |
| exposure range (evidence only) | ≥ 25% of scale | `motion-qc` → `exposure-range` |
| religious symbolism | 0 | `motion-qc` → `forbidden-symbolism` |
| type inside safe area | 0px over | `out/type-geometry.json` |
| review score | ≥ 90% of total | `critique.mjs` |

Everything about how much the film moves, how much is photography, how varied
the compositions are and how the light falls is judged, not counted — by the
creative-director review. Run `node scripts/motion-qc.mjs <slug>` for the frame
gate on the rendered file, and `node scripts/critique.mjs <slug>` for the
review gate.

## The question that decides delivery

Put the finished film beside a frame from an Apple product film, a Google brand
film, a Figma launch film and a Quran.com film. Not to compare style — to
compare *ambition*. Would a viewer believe the same team made yours?

If not, name the specific weakness (a static composition, a repeated move, a
dead tail, an orphaned element), fix the project, render again, and look again.
A technically successful render is not a successful film, and no amount of
passing tests changes that.
