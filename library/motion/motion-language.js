/* ==========================================================================
   library/motion/motion-language.js — Alomato's motion identity.

   This file is the brand expressed as behaviour. Colours and type live in
   brand/tokens.css; this is the *how it moves* half of the identity.

   The organizing idea, taken from the reference study and re-expressed for
   Alomato: an identity can be a TRANSFORMATION RULE rather than a fixed mark.
   The other brands in the reference set have a logo you stamp on frames. We have
   a form that recomposes.

   THE SEED
   ---------
   Alomato sells a system that answers when nobody is awake — a small thing that
   becomes something complete. The motion primitive for that is the *lens*: a
   rounded square with one corner cut, the shape a viewfinder makes when it is
   focusing. It is also a card, a window, a message bubble, a chart panel, a
   cursor, a container — the same form recomposed.

   Every scene in a motion-led film must be derivable from a seed transforming.
   If a scene cannot be expressed that way, it is a layout, not a motion design.

   THE FOUR VERBS (borrowed structurally from the reference analysis, expressed
   in our own shapes): FOCUS, ASSEMBLE, DISPERSE, RESOLVE.
   ========================================================================== */

/* ---- 1. The curve set ---------------------------------------------------
   Two rules, both from the reference study and both non-negotiable:

     · ASYMMETRIC. The velocity peaks past the midpoint and decelerates hard. A
       symmetric curve reads as mechanical; this is the single clearest signal
       of whether motion was designed or defaulted.
     · NAMED, NOT AD HOC. Every move in the system draws from this set. Random
       beziers per card is how a film ends up with no identity.

   `feel` is what the curve communicates — the reason to pick it. */

export const CURVES = {
  /* The house curve. Arrives with intent, settles without drama. Most things. */
  settle:     { css: "cubic-bezier(0.16, 1, 0.30, 1)",      feel: "confidence", use: "default entrance for anything that matters" },
  /* Steeper, faster out. For UI-scale elements and micro-interactions. */
  snap:       { css: "cubic-bezier(0.20, 0.90, 0.24, 1.00)", feel: "precision", use: "interface construction, cursors, toggles" },
  /* Slow acceleration, long settle. Hero reveals and camera moves. */
  glide:      { css: "cubic-bezier(0.25, 0.10, 0.25, 1.00)", feel: "elegance", use: "camera travel, large form changes" },
  /* Leaves gently, arrives with weight. Exits and scene endings. */
  release:    { css: "cubic-bezier(0.40, 0.00, 0.20, 1.00)", feel: "restraint", use: "exits, dissolves, handing off" },
  /* Deliberate acceleration into the target. For arrivals that should feel found. */
  discover:   { css: "cubic-bezier(0.70, 0.00, 0.30, 1.00)", feel: "revelation", use: "the last 20% of a push-in" },
  /* Continuous, for Ambient only. Never for an entrance. */
  ambient:    { css: "cubic-bezier(0.40, 0.00, 0.60, 1.00)", feel: "breathing", use: "background drift, idle float" },
};

export const EASE = {
  settle: "expo.out",
  snap: "power3.out",
  glide: "power2.inOut",
  release: "power2.in",
  discover: "power4.in",
  ambient: "sine.inOut",
  /* Real overshoot. `back.out` is the only GSAP curve that actually passes the
     target and returns — the brand caps the amplitude at 8% (OVERSHOOT), which
     is the difference between arrival with weight and a cartoon bounce. */
  land: "back.out(1.12)",
  /* Anticipation: the small move AGAINST the direction before the move. */
  anticipateOut: "back.in(1.1)",
  /* Follow-through: things that trail the thing that moved them. */
  trail: "power1.out",
};

/* ---- The motion primitives a designed arrival is made of ----------------
   Every entry is a physical behaviour with a reason. A scene picks one; it
   does not invent a tween. This is the difference between motion that was
   designed and motion that was defaulted. */
export const BEHAVIOURS = {
  /* The element draws back a little before it travels. Anticipation is what
     makes a move read as *decided* rather than as *triggered*. */
  anticipate: { means: "a small move against the direction, then the move", for: "anything that has weight and intent — a lens, a panel, a verdict" },
  /* The main mass arrives; a dependent element arrives a moment later and
     slightly past it. Follow-through is the single clearest signal that
     elements are in a relationship rather than on a timeline. */
  followThrough: { means: "a dependent element trails the one that caused it", for: "a label to its form, a shadow to its object, a rule to its headline" },
  /* The element overshoots its resting position by ≤8% and returns. */
  land: { means: "arrive, pass the mark by a few percent, settle back", for: "forms with mass; never text blocks" },
  /* Continuous low-amplitude life after arrival, so nothing dead-freezes. */
  secondary: { means: "a slow, small drift that continues after the entrance", for: "every composition — nothing in a real frame is perfectly still" },
  /* The element is built rather than placed: its parts arrive in construction
     order. */
  construct: { means: "the element assembles from its parts in order", for: "an interface, a diagram, a chart" },
};

/* ---- 2. The duration ladder ---------------------------------------------
   Not one duration for everything. The RATIO is what reads as intentional:
   small things move quickly, large things move slowly, and the difference
   communicates mass. */

export const DUR = {
  micro:   0.18,   // a dot, a toggle, a caret
  quick:   0.32,   // a card, a chip, a cursor move
  base:    0.55,   // a panel, a headline word group
  slow:    0.90,   // a scene-scale form change
  hero:    1.60,   // a camera travel, a full-screen composition
};

/* Overshoot is expressed as a fraction. The reference study is unambiguous:
   5–8% reads as physical, 20% reads as cartoony. We allow up to 8 and no more,
   and the QC gate checks the rendered result rather than trusting the author. */
export const OVERSHOOT = { min: 0.03, max: 0.08 };

/* ---- 3. The stagger ----------------------------------------------------
   Direction carries meaning. Choosing the direction is part of directing. */

export const STAGGER = {
  tight: 0.045,   // dense UI elements that should read as one mass
  base:  0.08,    // the default for a group of siblings
  loose: 0.14,    // deliberate, editorial, one thing at a time
};

export const STAGGER_DIRECTION = {
  forward:  "reading order — hierarchy, top to bottom",
  sequence: "cause and effect — left to right",
  radial:   "radiance from a centre — attention spreading outward",
  reverse:  "unwinding — undoing, closing, resolving back to a source",
  seeded:   "growth from one point — the seed becoming the composition",
};

/* ---- 4. Transform origins ----------------------------------------------
   Things grow from where they belong. This is the most neglected detail in
   generated motion and one of the five things that actually reads as premium. */

export const ORIGIN = {
  corner:  "a card unfolding from where it was created",
  edge:    "a panel sliding out from a surface it belongs to",
  centre:  "a form expanding around its own centre of gravity",
  seed:    "growth from the originating point — the primary brand move",
  point:   "a precise origin: the tip of a line, the end of a cursor",
};

/* ---- 5. The four verbs -------------------------------------------------
   A scene is a sequence of verb applications on a seed. This is the whole
   grammar. Anything that cannot be written as one of these four is decoration
   and should be cut.

   FOCUS     — the seed narrows toward a subject. Everything else recedes.
   ASSEMBLE  — parts arrive and lock into a structure. The interface verb.
   DISPERSE  — a whole breaks into parts and the parts take positions. The
               "information becomes overwhelming" verb.
   RESOLVE   — disorder snaps into order. The payoff verb. Used once per film,
               at the moment the argument turns.
   ========================================================================== */

export const VERBS = {
  focus: {
    means: "narrowing attention onto one thing",
    does: "other elements retreat in scale and opacity; the subject advances",
    curve: "discover",
    duration: "slow",
    because: "the viewer should feel the film decide what matters.",
  },
  assemble: {
    means: "parts becoming a structure",
    does: "elements arrive from spatial positions and lock into a grid",
    curve: "snap",
    duration: "base",
    because: "construction is legible: the viewer watches the system being built.",
  },
  disperse: {
    means: "a whole breaking apart",
    does: "a composition scatters into its parts, which move outward and multiply",
    curve: "release",
    duration: "base",
    because: "overwhelm has to be spatial, not just more things on screen.",
  },
  resolve: {
    means: "disorder becoming order",
    does: "scattered elements converge on a new structure in a single gesture",
    curve: "settle",
    duration: "slow",
    because: "this is the payoff. Spending it twice spends it away.",
  },
};

/* ---- 6. The primitives -------------------------------------------------
   Three, like the reference set, and deliberately few. Fewer primitives with
   more transformations beats many primitives with one transformation each —
   it is what makes a film feel like a language instead of a grab bag. */

export const PRIMITIVES = {
  lens:    "a rounded square with one corner cut — the viewfinder, the card, the window",
  thread:  "a line with a travelling node — a message, a path, a connection",
  ring:    "a circle that can open, close, or orbit — a state, a cycle, an orbit",
};

/* ---- 7. Ambient life ---------------------------------------------------
   Nothing in a frame should be completely static, and nothing should be
   visibly busy. The reference study calls this the background layer: slow,
   low-amplitude, continuous, and never competing with content. */

export const AMBIENT = {
  drift:      { amplitude: "8-20px", duration: "18-30s", feel: "the world is alive" },
  breathe:    { amplitude: "1.5-3% scale", duration: "9-16s", feel: "the frame is a body" },
  grain:      { amplitude: "static", duration: "—", feel: "material, not a render" },
  caustic:    { amplitude: "opacity 0.04-0.10", duration: "12-20s", feel: "light moving through glass" },
};

/* ---- 8. The density floor ----------------------------------------------
   These are the numbers that separate a designed film from a fade-in. The
   motion gate measures the rendered result against them. */

export const DENSITY = {
  minPropertiesPerEntrance: 3,     // opacity + transform + filter at minimum
  minLayersPerScene: 3,            // background + content + atmosphere
  minLayers: 3,                    // alias used by the QC gate
  minAmbientMotionsPerScene: 1,
  maxSamePatternRun: 1,            // consecutive scenes may not repeat a pattern
  maxOvershoot: OVERSHOOT.max,
  maxLinearMoves: 0,               // linear easing is a finding, not a choice
  minConcurrentRegions: 1.6,       // frame regions moving at the same time
  minMotionShare: 0.55,            // runtime built as motion, not photographs
  maxResolvePerFilm: 1,            // DISPERSE may repeat; RESOLVE may not
};

/* ---- 9. Type behaviour -------------------------------------------------
   Kinetic type is meaning-aligned or it is noise. Each entry states what
   moving that way communicates, so the choice can be argued rather than
   defaulted. */

export const TYPE_MOTION = {
  rise:       { feels: "arrival", use: "a statement landing", properties: ["y", "opacity", "blur"] },
  mask:       { feels: "revelation", use: "a line revealed from behind its own edge", properties: ["clip", "opacity"] },
  scale:      { feels: "emphasis", use: "one word growing into the argument", properties: ["scale", "opacity", "letterSpacing"] },
  morph:      { feels: "transformation", use: "a word becoming its object", properties: ["path", "opacity"] },
  scatter:    { feels: "overwhelm", use: "too many words at once", properties: ["x", "y", "rotation", "opacity"] },
  converge:   { feels: "resolution", use: "words returning to a sentence", properties: ["x", "y", "opacity"] },
  track:      { feels: "precision", use: "technical, measured, a label assembling", properties: ["letterSpacing", "opacity"] },
};

/* Indic scripts are never split below the word. A cursive join broken in the
   middle of a glyph is not a stylistic choice, it is broken text. Latin may be
   split to letters when the idea calls for it; Malayalam may not. */
export const SCRIPT_RULES = {
  latin:     { splitTo: "letters", allowed: true },
  malayalam: { splitTo: "words", allowed: true, because: "conjuncts and chillu break into nonsense below the word" },
  arabic:    { splitTo: "words", allowed: true, because: "cursive joins are destroyed by letter-level spans" },
};

/* ---- 10. What the film must never do ----------------------------------
   Named here so the QC gate can report them by name, and so an agent reading
   this file cannot claim it did not know. */

export const REFUSED = [
  /* ---- FORBIDDEN RELIGIOUS SYMBOLISM — non-negotiable -------------------
     Alomato's audience and brand are Muslim. Nothing in a film may read as
     Christian, and nothing may read as an idol or a devotional image. This is
     not a style preference; it is a boundary, and it is not arguable.

     The trap is that these forms enter as "neutral graphic design" and only
     become visible when someone looks at the frame:
       - a full-height vertical rule crossed by a full-width horizontal rule
         IS a cross, however it was intended
       - a glowing perfect circle centred behind a subject IS a halo/aura
       - a perfect circle around a small centred dot reads as a sun-disc or a
         monstrance, and a centred figure inside a circle reads as an icon
       - an arched portal, a triptych of three panels, a pointed gothic arch
       - a cup, a flame, a crescent used decoratively (the crescent is sacred,
         not a design element to be sprinkled into compositions)

     The safe replacements are already in the language and should be used
     instead: an OFFSET arc that is visibly incomplete, a soft rectangular
     light-fall rather than a circular glow, and rules that are partial and
     never crossed. */
  "cross-hair-rules",
  "halo-or-aura-glow",
  "centred-circular-halo-or-sun-disc",
  "idol-or-devotional-image",
  "religious-architecture (arches, triptychs, gothic portals)",
  "sacred-symbols-as-decoration (crescent, star, cup, flame used decoratively)",

  "ken-burns-on-stills",
  "uniform-fade-up",
  "linear-easing",
  "centre-scale-everything",
  "bounce-over-8-percent",
  "meaningless-particles",
  "transition-as-camouflage",
  "twelve-identical-rounded-rectangles",
  "motion-contradicting-the-words",
  "indic-split-to-letters",
];
