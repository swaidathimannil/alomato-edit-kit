# Creative direction

How to decide what a film is before deciding what is in it.

You are not assembling slides. You are being paid to have a point of view about
a business, and then to **build a visual experience that argues for it**. If you
skip this skill you will produce a correct, attractive, forgettable film — which
is the most expensive outcome there is, because it costs the same as a good one.

The images you argue with are, by default, **made**: motion graphics, kinetic
type, constructed interfaces, forms that transform. Photography is one available
material, not the floor the film stands on. See `AGENTS.md` Step −1.

## The order that matters

1. **Insight** — where does the audience actually lose something?
2. **Central idea** — one sentence that makes a claim.
3. **Tension** — what the film argues against.
4. **Visual world** — where the film lives, chosen before scene one.
5. **Visual idea per scene** — what each scene *does*, in one sentence, before
   any layout exists.
6. **Motion language** — what moves, what it moves in relation to, and why.
7. **Sequence** — the order that makes the claim land, and how each scene hands
   off to the next.
8. Copy — last.

Most weak films are made in the reverse order: someone writes five lines, then
finds backgrounds for them. That is why they look like decks.

## Stage 1 — Find the insight

An insight is not a demographic. It is a true thing about the audience's
situation that they have not said out loud.

Ask, in this order:

- What does this person **do** all day, physically? Not their job title — their
  hands, their desk, their van, their phone at 23:47.
- What do they **believe** about their problem? Usually something flattering
  that is also wrong.
- What is **invisible** to them? What cost do they pay without ever seeing the
  invoice?
- What would make them say *"that's me"* before they know what is being sold?

The answer to the third question is usually the film.

Worked example — the Alomato lead engine:

- Obvious brief: "we capture leads automatically, 24/7, in the customer's
  language." True, and unusable as a film, because nobody feels it.
- Insight: the studio owner **never experiences the loss**. The client books
  elsewhere politely. The studio sees only silence, so the cost stays invisible
  while it compounds.
- Central idea, from the insight: *the work is not lost to a better studio, it
  is lost to a room where the lights were off.*
- Tension: craft versus availability — the same hands that make the work cannot
  answer at midnight.
- Consequence for the camera: the film must be **empty rooms**. No people, not
  because of the brand rule, but because the emptiness *is* the argument.

That chain — insight, idea, tension, world — is the whole job. Everything after
it is craft.

## Stage 2 — Make the idea falsifiable

A central idea is only useful if you can name the evidence.

> Claim: the work is lost to a room where the lights were off.
> Evidence: a finished room at 18:40. An enquiry at 23:47. Nine hours of
> nothing. A client who booked elsewhere. The lights, still on.

If you cannot list the evidence in order, the idea is a slogan. Rewrite it.

## Stage 3 — Choose the world, then defend it

The visual world is one paragraph. It must be specific enough to exclude
things: *a working studio after hours — bare boards, drying clay, one window,
one lamp, nobody in frame* excludes the glass office, the stock handshake, the
city skyline, the colour blue, and every white-tooth person in a library.

Then the **world test**: for each scene, would this frame exist if the film were
about a different company? If yes, it is generic and must go.

## Stage 4 — Write the motion language, not the shot list

A shot list assumes the film is photographed. Most films here are not. Write the
motion instead: per beat, four decisions, each with a reason.

| decision | values | the trap |
|---|---|---|
| **the one move** | morph · build · disperse · resolve · travel · focus | "text fades in" is not a move |
| **what causes what** | A moves *because* B changed | elements animating into pre-assigned slots is not choreography |
| **spatial behaviour** | flat · 2.5D plane · perspective camera · orbit | depth added for decoration reads as a screensaver |
| **density** | how many layers move at once, and which leads | one thing moving at a time is a slide-in |

The vocabulary is fixed, because a language you invent per film is not a
language:

- **Forms:** the seed (rounded square, one cut corner) recomposing into a card,
  window, cursor, chart, ring or container. All at 48 vertices, so any form
  morphs into any other.
- **Verbs:** FOCUS · ASSEMBLE · DISPERSE · RESOLVE. `RESOLVE` is spent once.
- **Curves:** `settle · snap · glide · release · discover · ambient`. No linear.
- **Transitions:** the brand `form` transition, with a direction. Never the same
  one twice in a row.

A beat that cannot be described in this vocabulary is usually a beat whose idea
is not clear yet. That is the diagnostic, not an obstacle.

## Stage 5 — Understand "premium" as a measurement

"Premium" is not a colour grade, and it is not a photograph. It is a set of
decisions you can check:

- **Motion floor:** at least 55% of the runtime is *built* as motion design.
  Photography may not exceed 50%. Enforced in `artScore()` as `motion-floor`
  and `footage-ceiling`, and measured on the rendered file by
  `scripts/motion-qc.mjs`.
- **Density:** three layers per scene, three properties per entrance, at least
  one continuous ambient motion, and more than one region of the frame moving
  at once.
- **Liveness:** if sampled frames stop changing, the scene has finished and is
  still on screen. That is dead time, not a hold.
- **Transformation over translation:** things should *become*, not slide.
  Translation-only motion is the defining tell of a template.
- **A turn:** at least three beats with a real reversal, and a `RESOLVE` that
  the film has earned.
- **Palette discipline:** four hues, one of them used once.
- **No repetition of identity:** the logo does not appear in every scene and the
  brand colour is not forced onto every object. Recognisability comes from
  behaviour.

These are enforced by `scripts/creative --shots`, by `artScore` in
`scripts/lib/creative.mjs`, and by `scripts/motion-qc.mjs` on the render. A pass
is evidence, not an opinion.

## What to do when the idea is weak

Do not add decoration. Do not add a voiceover to explain it. Do not add motion
to wake it up.

Go back to stage 1 and find a sharper insight. The most common failure in this
kit's own history is a film that is beautifully made and about nothing — and it
is always fixed at the insight, never at the render.

## Checklist before you write a single scene

- [ ] Can I state the insight in one sentence, and is it a fact about the
      audience rather than a claim about the product?
- [ ] Does the central idea oppose something?
- [ ] Can I list the evidence in the order it appears?
- [ ] Does the visual world exclude at least three tempting clichés?
- [ ] Can I state each scene's visual idea in one sentence, and does every one
      of them need *motion* rather than a still?
- [ ] Have I said what each scene moves in relation to, rather than only what
      each scene contains?
- [ ] Does every scene hand something to the next one?
- [ ] Is there a turn around the middle, and does the film earn its ending?

If any box is empty, `scripts/creative --check` will reject the brief anyway.
That is not bureaucracy — it is the cheapest possible place to catch a weak film.
