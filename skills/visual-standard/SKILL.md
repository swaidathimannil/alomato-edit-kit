# The visual standard

What separates work a client pays six figures for from work that merely renders
correctly. Written as things you can check, because "make it premium" is not an
instruction.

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

**The test:** cover the type. Is the remaining picture a photograph someone
would have taken on purpose?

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
bounce, elastic, or overshoot past 8%. Don't run the same transition twice in a
row. Don't let a scene end and sit there.

**The template tells, which the QC gate counts:** one region of the frame moving
at a time; linear easing; identical consecutive transitions; the logo in every
scene; the same three hues on every object; a scene whose frames stop changing.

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
   by choosing a different verb per beat and stating it in the plan.
3. **The orphan elements** — things animate beautifully but never in relation
   to one another. Fixed by giving each move a cause.
4. **The dead tail** — a scene finishes at 2s and sits until 4s. Fixed by
   timing the scene to its content, or by keeping ambient motion alive.
5. **The type doing the work** — captions explaining what the picture should
   have shown. Fixed by cutting the copy, not by enlarging it.
6. **The borrowed identity** — Apple's easing, Figma's glyphs, a stock
   photograph, an unmodified template transition. Fixed by deriving from the
   principles in `references/MOTION-ANALYSIS.md` and building with the kit's own
   forms and verbs.

## Measured, not asserted

| standard | floor | enforced by |
|---|---|---|
| motion share of runtime | ≥ 55% | `artScore` → `motion-floor` |
| footage ceiling | ≤ 50% | `artScore` → `footage-ceiling` |
| layers per scene | 3 | `motion-qc` → `layers` |
| ambient motion per scene | ≥ 1 | `motion-qc` → `ambient` |
| overshoot | ≤ 8% | `motion-qc` → `overshoot` |
| linear moves | 0 | `motion-qc` → `easing` |
| changing sampled frames | ≥ 70% | `motion-qc` → `liveness` |
| regions moving at once | ≥ 1.6 | `motion-qc` → `simultaneous-motion` |
| exposure range | ≥ 25% of scale | `motion-qc` → `exposure-range` |
| identical consecutive transitions | 0 | `motion-qc` → `transitions` |
| `RESOLVE` uses | ≤ 1 | `motion-qc` → `resolve` |
| type block area | ≤ ~26% | card max-width |
| palette hues | ≤ 4 | review + palette check |
| type inside safe area | 0px over | `out/type-geometry.json` |
| review score | ≥ 90 | `critique.mjs` |

Run `node scripts/creative --shots <slug>` for the plan audit,
`node scripts/motion-qc.mjs <slug>` for the motion gate on the rendered file,
and `node scripts/critique.mjs <slug>` for the review gate.

## The question that decides delivery

Put the finished film beside a frame from an Apple product film, a Google brand
film, a Figma launch film and a Quran.com film. Not to compare style — to
compare *ambition*. Would a viewer believe the same team made yours?

If not, name the specific weakness (a static composition, a repeated move, a
dead tail, an orphaned element), fix the project, render again, and look again.
A technically successful render is not a successful film, and no amount of
passing tests changes that.
