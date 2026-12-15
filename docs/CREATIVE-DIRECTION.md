# Creative direction

A film's direction is authored for that film. There is no catalogue of styles,
no ranker, no preset to select — and no direction-shape step either. The agent
making the film is the creative director: the direction file carries **colour
and brand only**, and every other decision about the picture is made from the
message-side brief.

## Why there is no library

A style library asks the agent to choose. Choosing from fifteen presets produces
fifteen films, and by the third the agent has learned that "after-hours nocturne"
means "dark ground, bottom-left type, one red accent" — the library has become a
template with a longer name. The same is true of any prescribed creative
vocabulary: cards, composition families, motion floors, shot language. Numbers
and word-lists can be gamed; judgement cannot.

So the direction is written per project, from the brief, by the agent making the
film. The kit validates the *mechanism* (can a viewer read it, is the accent the
brand hue, is the display family bundled, does the Malayalam rule hold) and
never the taste.

## Where it lives

`projects/<slug>/direction.json`, referenced by `"direction": "direction.json"`
in `plan.json`, or an inline object under `"direction"`. One file, both engines.

## What a direction contains

| part | fields | what it decides |
|---|---|---|
| **colour** | `background`, `primary`, `secondary`, `accent`, `highlight`, `shadow`, `surface`, `contrast`, `relationships`, `shifts[]` | the named palette, the reason for each colour, and any narrative colour shift |
| **brand** | `logo`, `typography{families, indic, indicRule}`, `boundaries[]` | the logo, the type the brand owns, what the film refuses to do |
| **quality** | prose | what an exceptional result looks like for this film |
| **_briefEcho** | `centralIdea`, `audience` | the brief this direction answers |

Required by the validator: `colour` (background, primary, secondary, accent,
highlight, shadow), `brand`, `quality`. Everything else about the picture —
world, light, composition, motion, camera — is **not in this file**, because it
is decided later from the brief.

## Commands

```bash
npm run direction -- <slug> --scaffold   # prints the required fields as questions, writes nothing
npm run direction -- <slug> --check      # validates the direction against the mechanism rules
npm run direction -- <slug> --brief      # the message-side creative handoff (read it before you design)
npm run direction -- <slug> --show       # prints the tokens the direction compiles to
```

## What the validator checks

- **contrast** — background vs primary ≥ 4.5:1 (a viewer must be able to read it)
- **relationships** — each non-background role declares a length (the runtime
  sizes text from it); the primary/secondary relationship ≥ 8 characters
- **accent** — hue within ±14° of brand red (356°) or gold (33°), saturation ≥
  0.35; blue/purple refused
- **logo** — path resolves inside the project
- **type** — both families bundled in `brand/fonts/`; `indic.rule` must be
  `word` or `line`, never per-character
- **quality** — at least 10 characters (a bar someone can be held to)

The validator does not check whether the direction is good. That is the
critique's job, against the rendered frames.

## How it reaches the render

`library/motion/direction.js` compiles the direction into `--alo-*` CSS custom
properties (`directionTokens`), applies them to the document (`applyDirection`),
and the runtime reads `plan.direction` (inline or file) via `loadDirection`.
Engine B's MCP server binds component colour inputs from
`plan.direction.colour` (`_component_colour_bindings`).

## The message-side handoff

`direction --brief` prints the creative handoff the agent works from:

1. Client · 2. Product · 3. Audience · 4. Core belief · 5. Objective ·
6. Consumer insight · 7. Central idea · 8. Emotional tension · 9. Sound ·
10. Audience psychology

Plus a preamble stating the freedom: the look is decided later from this
message, the only colour rule is the palette in `direction.json`, and the two
hard rules are **no women on screen and no music**.

It is concise by design: no hundreds of instructions, no per-frame contents, and
**no look, motion, composition, card or camera vocabulary** — the handoff must
never hint at the picture, or the creative work is already half-inherited from
the person who wrote the hint.

## Quality control of the direction

The critique reads the rendered frames against the direction:

- `direction-drift` — a majority of settled frames render on a ground that is
  not the direction's background (a dark↔light tone switch is legitimate; a
  different colour is drift)
- `ground-off-brand` — with no direction, the ground falls outside the brand's
  warm neutrals
- `palette-off-brand` — saturated pixels outside the palette the project
  declared (brand red/gold plus every saturated colour in its direction)
- `unrelated-stock`, `logo-in-every-scene` — the two message-side criticals

When one fires, the fix is a different visual idea, not faster animation, a
different background colour or moved text.
