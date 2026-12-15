/* ==========================================================================
   library/motion/composition.js — how a frame is structured.

   THE PROBLEM THIS SOLVES
   -----------------------
   Five motion cards declared five different "composition families" and then
   rendered one layout: full-bleed ground, a single SVG object, type pinned
   bottom-left. The family was a label, not a structure. Rendered frames showed
   it immediately.

   A composition is not a label. It is a set of decisions about where the
   weight sits, how much of the frame is empty, and what the eye lands on first.
   Those decisions can be written as numbers, and numbers can be checked.

   So each composition here is:
     · a real geometry (where content sits, as fractions of the frame)
     · an asymmetry and a negative-space figure
     · a focal placement
     · a reading direction
     · a list of the mistakes it specifically avoids

   A card composes INTO one of these; a style selects which ones it may use.
   Nothing invents a layout per card any more.
   ========================================================================== */

/* ---- The vocabulary ----------------------------------------------------
   `band` says which part of the frame carries content. `weight` is where the
   optical mass sits. `negative` is the share of frame that should stay empty —
   a target, not a floor. `focal` is where the eye should land first. */
export const COMPOSITIONS = {
  "lower-third": {
    means: "a single mass anchored low, the upper frame left to the field",
    band: { top: 0.46, bottom: 0.90 },
    weight: { x: 0.28, y: 0.72 }, negative: 0.55, focal: [0.30, 0.68], reading: "left-to-right, then down",
    avoids: "centred type, top-heavy stacks, filling the top half with a logo",
    note: "The classic editorial anchor. Works because the eye falls into the empty upper frame first, then finds the type.",
  },
  "left-column": {
    means: "one narrow column of type, everything else in the field",
    band: { top: 0.16, bottom: 0.86, left: 0.06, right: 0.42 },
    weight: { x: 0.22, y: 0.48 }, negative: 0.50, focal: [0.24, 0.44], reading: "top-to-bottom in one column",
    avoids: "a second column, a headline that runs past 42% of the frame, centred type",
    note: "The most general composition: it leaves room for an object, a diagram or a light on the right.",
  },
  "right-column": {
    means: "the mirror of left-column — type on the right, the field on the left",
    band: { top: 0.16, bottom: 0.86, left: 0.58, right: 0.94 },
    weight: { x: 0.78, y: 0.48 }, negative: 0.50, focal: [0.74, 0.44], reading: "right column, top-to-bottom",
    avoids: "repeating left-column in the next scene",
    note: "Use it to turn the film around. Never twice in a row — the mirror is a punctuation, not a habit.",
  },
  "top-band": {
    means: "the type sits high, the frame opens beneath it",
    band: { top: 0.12, bottom: 0.42 },
    weight: { x: 0.30, y: 0.26 }, negative: 0.55, focal: [0.30, 0.24], reading: "left-to-right, then down into the field",
    avoids: "the object sitting under the type in the centre",
    note: "A declaration. The eye reads, then drops into whatever the frame opens into below.",
  },
  "split-diagonal": {
    means: "a diagonal division — claim above, evidence below, or the reverse",
    band: { top: 0.14, bottom: 0.88 }, weight: { x: 0.34, y: 0.54 }, negative: 0.38,
    focal: [0.32, 0.30], reading: "down the diagonal from upper-left to lower-right",
    avoids: "a straight vertical split at the centre",
    note: "Two halves that are different KINDS of thing: a claim and its evidence, a before and a now.",
  },
  "off-centre-focal": {
    means: "one subject object placed well off the centre, the frame mostly empty",
    band: { top: 0.18, bottom: 0.84 },
    weight: { x: 0.66, y: 0.44 }, negative: 0.62, focal: [0.68, 0.42], reading: "straight to the object, then to the type",
    avoids: "a centred subject, filling the space around the object",
    note: "The highest-craft composition in the set and the hardest. It only works if the object genuinely deserves the frame.",
  },
  "stacked-rows": {
    means: "rows stacked down the frame with a measured rhythm between them",
    band: { top: 0.14, bottom: 0.88 }, weight: { x: 0.30, y: 0.50 }, negative: 0.40,
    focal: [0.28, 0.30], reading: "top-to-bottom, one row at a time",
    avoids: "equal-weight rows, a list without a lead row, centring the stack",
    note: "For a ledger, a manifest, a set of rules. The rows are the composition — the first is the lead.",
  },
  "frame-in-frame": {
    means: "a smaller frame inside the frame, carrying the content",
    band: { top: 0.14, bottom: 0.86 }, weight: { x: 0.52, y: 0.50 }, negative: 0.46,
    focal: [0.52, 0.46], reading: "into the inner frame",
    avoids: "a rectangle centred exactly, an inner frame at 50% width",
    note: "The one composition where a rectangular container IS the idea — a window onto a system, not a box around text.",
  },
  "full-bleed": {
    means: "one form at frame scale, the composition carried by the form itself",
    band: { top: 0.08, bottom: 0.92 }, weight: { x: 0.50, y: 0.50 }, negative: 0.30,
    focal: [0.50, 0.44], reading: "the form first, then its detail",
    avoids: "type on top of the form's edge, a form that is smaller than 40% of the frame",
    note: "Bold and expensive. Use it for the form-changing beat only, or it stops meaning anything.",
  },
  radial: {
    means: "elements arranged around a centre of gravity",
    weight: { x: 0.50, y: 0.48 }, negative: 0.42, focal: [0.50, 0.46], reading: "outward from the centre",
    avoids: "a perfect ring, a centred halo, even spacing at every angle",
    note: "Riskier than it looks: a symmetric ring at the optical centre reads as a mandala. Break the spacing.",
  },
  field: {
    means: "a field of many elements with no single subject",
    weight: { x: 0.48, y: 0.46 }, negative: 0.36, focal: [0.52, 0.42], reading: "across the field, then to the point of change",
    avoids: "uniform density, a grid where every node is identical",
    note: "A network or a system. It only means something if one part of the field is visibly different.",
  },
  planar: {
    means: "a plane tilted in space — 2.5D, a surface with depth",
    weight: { x: 0.54, y: 0.46 }, negative: 0.34, focal: [0.56, 0.42], reading: "across the plane, into the depth",
    avoids: "a flat rectangle with no tilt, an arbitrary rotation",
    note: "For an interface or a document shown as a real surface in space.",
  },
};

export const COMPOSITION_NAMES = Object.keys(COMPOSITIONS);

/* ---- The composition check ---------------------------------------------
   Given a scene's declared band (or its measured content box) and its
   composition, answer whether the frame actually is that composition.

   This is what stops "five composition families, one layout": a card that
   declares `left-column` but fills the frame is a finding, not a label. */
export function compositionFit(comp, box) {
  const C = COMPOSITIONS[comp];
  if (!C) return { ok: false, why: `unknown composition "${comp}"` };
  if (!box) return { ok: true, why: "no box measured" };
  const { top = 0, bottom = 1, left = 0, right = 1 } = box;
  const w = right - left, h = bottom - top;
  const issues = [];

  /* A band that has swallowed the whole frame is not a band. */
  if (C.band) {
    const declaredH = (C.band.bottom || 1) - (C.band.top || 0);
    if (h > declaredH * 1.9)
      issues.push(`content fills ${(h * 100).toFixed(0)}% of the frame; "${comp}" wants about ${(declaredH * 100).toFixed(0)}%`);
  }
  /* A "column" that is as wide as the frame is not a column. */
  if (comp === "left-column" || comp === "right-column") {
    if (w > 0.62) issues.push(`the column is ${(w * 100).toFixed(0)}% of the frame width — that is a full-width block, not a column`);
  }
  /* Negative space has to actually be there. */
  const occupancy = w * h;
  if (C.negative >= 0.52 && occupancy > 0.52)
    issues.push(`content occupies ${(occupancy * 100).toFixed(0)}% of the frame; this composition needs ~${Math.round(C.negative * 100)}% empty`);
  return { ok: issues.length === 0, issues, occupancy: +occupancy.toFixed(2) };
}

/* ---- Asymmetry ---------------------------------------------------------
   A frame is symmetric when the ink mass is centred on both axes. Symmetry is
   not forbidden — it is a choice, and a film that makes it in every scene has
   not made a choice. Returns the offset of the ink centroid from the frame
   centre, 0..1 (0 = dead centre). */
export function asymmetryOf(centroid) {
  if (!centroid) return 0;
  const [x, y] = centroid;
  return +Math.min(1, Math.hypot(x - 0.5, y - 0.5) * 2).toFixed(3);
}

/* ---- The default for a job --------------------------------------------
   Which compositions suit which jobs, so the planner has a starting point
   that is not always the same one. */
export const COMPOSITION_FOR_JOB = {
  hook:      ["full-bleed", "off-centre-focal", "lower-third"],
  cost:      ["left-column", "frame-in-frame", "split-diagonal"],
  turn:      ["top-band", "off-centre-focal", "right-column"],
  mechanism: ["planar", "frame-in-frame", "field"],
  proof:     ["stacked-rows", "split-diagonal", "lower-third"],
  resolution:["radial", "full-bleed", "top-band"],
  close:     ["lower-third", "right-column", "full-bleed"],
};

/* A composition that is not the one just used, and not the same composition
   family twice running. Deterministic given the previous choice and an index,
   so a film's variation is reproducible rather than random. */
export function nextComposition(job, previous, index = 0) {
  const options = COMPOSITION_FOR_JOB[job] || COMPOSITION_FOR_JOB.cost;
  const viable = options.filter((c) => c !== previous);
  return viable[index % viable.length] || options[0];
}
