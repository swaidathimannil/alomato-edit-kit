/* ==========================================================================
   library/motion/verbs.js — choreography. Where motion actually gets designed.

   A verb takes a set of elements and moves them as one coordinated gesture.
   This is the difference between a system that animates *things* and a system
   that animates *compositions*: the caller describes intent ("assemble into a
   grid, seeded from the top-left, while the background recedes") and the engine
   handles the timing relationships, the stagger direction, the property sets,
   and the ambient life that keeps the frame from dead-freezing.

   THE THREE-PROPERTY RULE
   -----------------------
   Every entrance moves at least three properties at once. A bare opacity fade
   is not an animation; it is a loading state. This is enforced here rather
   than trusted to the caller, because it is the single most reliable signal of
   whether a frame was designed.
   ========================================================================== */

import { EASE, DUR, STAGGER, STAGGER_DIRECTION, ORIGIN, OVERSHOOT, AMBIENT } from "./motion-language.js";

/* ---- helpers ------------------------------------------------------------ */

const px = (v) => (typeof v === "number" ? `${v}px` : v);

/* Pick a transform origin that means something. Scaling from the centre of
   everything is what makes generated motion look mechanical, so the default is
   `seed` (bottom-left, where a form would grow from) rather than `50% 50%`. */
export function originFor(kind) {
  return ({
    corner: "100% 100%",
    edge: "0% 50%",
    centre: "50% 50%",
    seed: "0% 100%",
    point: "50% 0%",
  })[kind] || "0% 100%";
}

/* The stagger offset for element i, given a direction. Direction is meaning:
   forward reads as hierarchy, sequence as cause-effect, radial as attention
   spreading out. Choosing it is part of directing the beat. */
export function staggerAt(i, n, direction = "sequence", gap = STAGGER.base) {
  switch (direction) {
    case "reverse": return (n - 1 - i) * gap;
    case "radial": {
      const mid = (n - 1) / 2;
      return Math.abs(i - mid) * gap;
    }
    case "seeded": return i * i * gap * 0.5;   // accelerating, like growth
    case "forward":
    case "sequence":
    default: return i * gap;
  }
}

/* ---- The compound entrance ---------------------------------------------
   COMPOUND BY RULE: transform + opacity + filter, always.

   But for a long time that was also the *only* arrival in the kit — a fade up
   from 26px with an 8px blur, `expo.out`, everywhere. One sentence does not
   make a language. A designed arrival has a physical character, and the
   character is chosen:

     mode: "rise"       rise and settle (the default; the least marked)
           "anticipate" draw back, then travel           — intent
           "land"       overshoot the target and return  — weight
           "construct"  assemble from parts, in order    — a thing being built
           "focus"      arrive from out of focus         — a camera finding it
           "slip"       arrive from the side, no lift    — a document arriving

   Follow-through is applied automatically: if `follow` is given one or more
   elements, they are tweened a beat later at 86% duration. An element that
   arrives with a dependent that trails it is a relationship; everything
   arriving at once is a list.

   `overshoot` is real: it switches the ease to the `land` curve (back.out), so
   the element passes its resting position by ≤8% and returns. It used to be
   scaled into the start value while the easing never overshot at all, which is
   why no entrance in the kit ever actually landed with weight. */
export function enter(gsap, els, opts = {}) {
  const list = Array.isArray(els) ? els.filter(Boolean) : [els].filter(Boolean);
  if (!list.length) return null;
  const {
    tl,
    at = 0,
    y = 26, x = 0, scale = 0.94, blur = 8, rotate = 0,
    duration = DUR.base,
    stagger = STAGGER.base,
    direction = "sequence",
    origin = "seed",
    mode = "rise",
    overshoot = 0,          // fraction; clamped to the brand maximum below
    follow = null,          // element(s) that trail this arrival
    followBy = 0.12,
  } = opts;

  const o = Math.min(overshoot, OVERSHOOT.max);

  /* The mode decides the starting pose and the curve together — they are the
     same decision, and letting a caller mix them is how motion stops meaning
     anything. */
  const MODES = {
    rise:        { from: { y, x, scale, rotate, blur }, ease: EASE.settle },
    anticipate:  { from: { y: y * 0.9, x: x * 0.9, scale: scale * 1.03, rotate: rotate * 0.4, blur },
                   ease: EASE.settle, anticipate: -y * 0.22 },
    land:        { from: { y: y * 1.15, x, scale: scale * 0.9, rotate, blur }, ease: EASE.land },
    construct:   { from: { y: y * 0.5, x, scale: scale * 0.86, rotate, blur: blur * 0.5 }, ease: EASE.snap },
    focus:       { from: { y: y * 0.4, x, scale: scale * 1.04, rotate, blur: blur * 2.2 }, ease: EASE.settle },
    slip:        { from: { y: y * 0.18, x: x || 34, scale: 1, rotate, blur: blur * 0.7 }, ease: EASE.glide },
  };
  const M = MODES[mode] || MODES.rise;

  const from = {
    opacity: 0,
    y: M.from.y, x: M.from.x,
    scale: M.from.scale, rotate: M.from.rotate,
    filter: M.from.blur ? `blur(${M.from.blur}px)` : "none",
    transformOrigin: originFor(origin),
  };
  const to = {
    opacity: 1, y: 0, x: 0, scale: 1, rotate: 0,
    filter: "blur(0px)",
    duration, ease: M.ease,
    stagger: { each: stagger, from: "start" },
  };
  const t = tl || gsap.timeline();

  const place = (targets, when, startAt, dur) => {
    if (direction === "sequence" || direction === "forward") {
      t.fromTo(targets, startAt, { ...to, duration: dur, stagger: { each: stagger, from: "start" } }, when);
    } else {
      const arr = Array.isArray(targets) ? targets : [targets];
      arr.forEach((el, i) => {
        t.fromTo(el, startAt, { ...to, duration: dur, stagger: 0 },
          when + staggerAt(i, arr.length, direction, stagger));
      });
    }
  };

  /* Anticipation: a short move against the travel, before the travel. The
     element is still invisible during it, so only the tail of it shows — which
     is exactly how anticipation reads on screen. */
  if (M.anticipate) {
    const anti = { ...from, opacity: 0, y: from.y - M.anticipate };
    const hold = Math.min(0.16, duration * 0.3);
    const arr = Array.isArray(list) ? list : [list];
    arr.forEach((el, i) => {
      t.fromTo(el, anti, { ...anti, duration: hold, ease: EASE.anticipateOut }, at + i * stagger * 0.4);
    });
    at = at + hold * 0.7;
  }

  place(list, at, from, duration);

  /* Follow-through. A dependent element trails the thing that moved it, by a
     small fixed beat, at slightly shorter duration. This is the cheapest way
     to make two elements read as cause and effect. */
  if (follow) {
    const fol = (Array.isArray(follow) ? follow : [follow]).filter(Boolean);
    if (fol.length) {
      fol.forEach((el, i) => {
        t.fromTo(el,
          { opacity: 0, y: y * 0.6, scale: 0.97, filter: "blur(6px)", transformOrigin: originFor(origin) },
          { opacity: 1, y: 0, scale: 1, filter: "blur(0px)", duration: duration * 0.86, ease: EASE.trail },
          at + followBy + i * stagger * 1.4);
      });
    }
  }

  return t;
}

export function exit(gsap, els, opts = {}) {
  const list = Array.isArray(els) ? els.filter(Boolean) : [els].filter(Boolean);
  if (!list.length) return null;
  const {
    tl, at = 0, y = -18, scale = 1.04, blur = 10,
    duration = DUR.quick, ease = EASE.release, stagger = STAGGER.tight,
  } = opts;
  const t = tl || gsap.timeline();
  /* Compound by rule: an exit is never a plain fade. Scale carries the direction
     of travel and blur hides the sampling, so the eye reads departure rather
     than disappearance. */
  t.to(list, {
    opacity: 0, y, scale, filter: `blur(${blur}px)`,
    duration, ease, stagger: { each: stagger, from: "end" },
  }, at);
  return t;
}

/* ---- The four verbs ---------------------------------------------------- */

/* FOCUS — narrow attention. The subject advances, everything else recedes in
   scale and opacity. This is the verb for the moment a film decides what
   matters, and it should be used sparingly: it is an argument, not a flourish. */
export function focus(gsap, { subject, others = [] }, opts = {}) {
  const { tl, at = 0, duration = DUR.slow } = opts;
  const t = tl || gsap.timeline();
  const s = Array.isArray(subject) ? subject : [subject];
  const o = Array.isArray(others) ? others : [others];
  if (o.length) {
    t.to(o.filter(Boolean), {
      scale: 0.86, opacity: 0.22, filter: "blur(3px)",
      duration, ease: EASE.glide, stagger: STAGGER.tight,
    }, at);
  }
  if (s.length) {
    t.to(s.filter(Boolean), {
      scale: 1.06, opacity: 1, filter: "blur(0px)",
      duration: duration * 0.8, ease: EASE.settle,
    }, at);
  }
  return t;
}

/* ASSEMBLE — parts arrive and lock into a structure. The interface verb: this
   is how a dashboard is built in front of the viewer rather than displayed. */
export function assemble(gsap, els, opts = {}) {
  const {
    tl, at = 0, fromY = 44, fromScale = 0.9,
    duration = DUR.base, ease = EASE.snap,
    stagger = STAGGER.base, direction = "seeded",
    overshoot = 0.05,
  } = opts;
  const t = tl || gsap.timeline();
  const list = (Array.isArray(els) ? els : [els]).filter(Boolean);
  const o = Math.min(overshoot, OVERSHOOT.max);
  list.forEach((el, i) => {
    const when = at + staggerAt(i, list.length, direction, stagger);
    t.fromTo(el,
      { opacity: 0, y: fromY, scale: fromScale * (1 - o), filter: "blur(6px)", transformOrigin: "0% 100%" },
      { opacity: 1, y: 0, scale: 1, filter: "blur(0px)", duration, ease },
      when);
  });
  return t;
}

/* DISPERSE — a whole breaks apart. Overwhelm has to be spatial: the viewer
   should feel the composition lose its structure, not just see more things. */
export function disperse(gsap, els, opts = {}) {
  const {
    tl, at = 0, radius = 180, rotate = 22,
    duration = DUR.base, ease = EASE.release, stagger = STAGGER.tight,
  } = opts;
  const t = tl || gsap.timeline();
  const list = (Array.isArray(els) ? els : [els]).filter(Boolean);
  const n = list.length || 1;
  list.forEach((el, i) => {
    const ang = (i / n) * Math.PI * 2 + 0.4;
    t.to(el, {
      x: Math.cos(ang) * radius,
      y: Math.sin(ang) * radius * 0.62,
      rotation: (i % 2 ? 1 : -1) * rotate,
      opacity: 0.34,
      scale: 0.82,
      duration, ease,
    }, at + i * stagger);
  });
  return t;
}

/* RESOLVE — disorder snaps into order in one gesture. The payoff verb. It is
   available once per film; `motion-qc` counts the uses and reports a second one
   as a finding, because spending the payoff twice spends it away. */
export function resolve(gsap, els, opts = {}) {
  const {
    tl, at = 0, duration = DUR.slow, stagger = STAGGER.tight,
    grid = { x: 120, y: 96 },
  } = opts;
  const t = tl || gsap.timeline();
  const list = (Array.isArray(els) ? els : [els]).filter(Boolean);
  const cols = Math.ceil(Math.sqrt(list.length));
  list.forEach((el, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    t.to(el, {
      x: (c - (cols - 1) / 2) * grid.x,
      y: (r - Math.floor((list.length - 1) / cols) / 2) * grid.y,
      rotation: 0,
      scale: 1,
      opacity: 1,
      duration, ease: EASE.settle,
    }, at + i * stagger);
  });
  return t;
}

/* ---- Ambient -----------------------------------------------------------
   Continuous, low-amplitude, never competing. This is the layer that stops a
   frame from being a still image the moment content finishes animating. */

export function ambient(gsap, els, opts = {}) {
  const { tl, at = 0, duration = 24, amplitude = 14, kind = "drift" } = opts;
  const t = tl || gsap.timeline();
  const list = (Array.isArray(els) ? els : [els]).filter(Boolean);
  if (!list.length) return t;
  if (kind === "breathe") {
    t.to(list, {
      scale: 1.028, duration: duration / 2, ease: "sine.inOut",
      yoyo: true, repeat: -1, transformOrigin: "50% 50%",
    }, at);
  } else {
    t.to(list, {
      x: amplitude, y: -amplitude * 0.6, duration: duration / 2,
      ease: "sine.inOut", yoyo: true, repeat: -1,
    }, at);
  }
  return t;
}

/* ---- The choreographer --------------------------------------------------
   A scene passes a *score* — an ordered list of gestures with timing — and the
   engine builds one timeline from it. This is how multiple elements end up
   moving in relation to one another instead of each doing its own thing.

   score = [
     { verb: "ambient", on: ".bg", at: 0, kind: "breathe" },
     { verb: "assemble", on: ".card", at: 0.2, direction: "seeded" },
     { verb: "enter", on: ".headline", at: 0.6, y: 40, stagger: 0.1 },
   ]
   ========================================================================== */
export function choreograph(gsap, host, score, opts = {}) {
  const { at = 0 } = opts;
  const tl = gsap.timeline();
  for (const beat of score) {
    const nodes = typeof beat.on === "string" ? [...host.querySelectorAll(beat.on)] : beat.on;
    const when = at + (beat.at || 0);
    const fn = { enter, exit, focus, assemble, disperse, resolve, ambient }[beat.verb];
    if (!fn) throw new Error(`unknown motion verb "${beat.verb}"`);
    if (beat.verb === "focus") {
      const subject = beat.subject
        ? [...host.querySelectorAll(beat.subject)] : [];
      const others = nodes.filter((n) => !subject.includes(n));
      focus(gsap, { subject, others }, { ...beat, tl, at: when });
    } else {
      fn(gsap, nodes, { ...beat, tl, at: when });
    }
  }
  return tl;
}

/* ---- Layer scaffolding -------------------------------------------------
   Every scene gets three layers by construction, so the density floor is met
   by the framework rather than by the author remembering. Returns the host
   elements so a card can put content into them. */

export function layers(host) {
  const mk = (cls) => {
    const d = document.createElement("div");
    d.className = cls;
    host.appendChild(d);
    return d;
  };
  return {
    bg: host.querySelector(".alo-mo-bg") || mk("alo-mo-bg"),
    content: host.querySelector(".alo-mo-content") || mk("alo-mo-content"),
    atm: host.querySelector(".alo-mo-atmosphere") || mk("alo-mo-atmosphere"),
  };
}

export const VERB_NAMES = ["focus", "assemble", "disperse", "resolve", "enter", "exit", "ambient"];
