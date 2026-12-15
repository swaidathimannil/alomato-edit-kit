/* mo-kinetic — typography as the scene, not as a caption on it.
   @alo jobs=statement|turn|emphasis|thesis
   @alo best=a sentence whose *meaning* changes as it is read
   @alo avoid=never two kinetic cards in a row; never over an interface scene
   @alo family=motion axis=horizontal dense=medium motion=sweep composition=horizontal
   @alo sound=0.35,0.6
   @alo kind=motion

   THE ONE MOVE
   ------------
   Not "words fade in one after another". A sentence is set, then *re-set*: the
   clause is struck through, the words that no longer hold are thrown out of
   the line, and the second sentence inherits the first one's position on the
   page and assembles from it.

   The technique is measurement, not a template. State A is rendered and
   measured, state B is rendered and measured, and the transition between them
   is built from those two measurements — so the re-set is one sentence
   changing its mind rather than two unrelated title cards.

   Words are the atom. Never letters: letter-level splitting breaks Malayalam
   and Arabic joining (see SCRIPT_RULES in motion-language.js).

   data: { lines: [string, string], turn: number, kicker?, tone? }
*/

import { svg, radialGradient } from "../../motion/svg.js";
import { enter, ambient } from "../../motion/verbs.js";
import { DUR, EASE } from "../../motion/motion-language.js";

export default function moKinetic(host, data, ctx) {
  const { gsap, K } = ctx;
  const tone = data.tone || "dark";
  const lines = Array.isArray(data.lines) && data.lines.length >= 2
    ? data.lines.slice(0, 2)
    : ["The work does not wait", "until morning."];
  const turn = Number(data.turn) || 2.2;
  const kicker = data.kicker || "";
  const indic = K && K.hasMalayalam ? K.hasMalayalam(JSON.stringify(data)) : false;

  host.innerHTML = `
    <div class="alo-mo alo-c-kin alo-c-kin--${tone}" data-comp="${data.composition || ''}" data-tone="${tone}">
      <div class="alo-mo-bg"><div class="alo-mo-field alo-c-kin__field"></div></div>
      <div class="alo-mo-content">
        <div class="alo-c-kin__canvas"></div>
        <div class="alo-c-kin__stack alo-mo-copy">
          ${kicker ? `<div class="alo-mo-type alo-mo-type--label alo-c-kin__kick">${K.escape(kicker)}</div>` : ""}
          <div class="alo-c-kin__slot${indic ? " alo-indic" : ""}"></div>
        </div>
      </div>
      <div class="alo-mo-atmosphere">
        <div class="alo-mo-grain"></div>
        <div class="alo-mo-sweep alo-c-kin__sweep"></div>
      </div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const slot = q(".alo-c-kin__slot");

  /* --- field -------------------------------------------------------------
     The red radial wash used to be painted unconditionally, on BOTH tones.
     On a light-tone scene that put a red disc over the paper ground and the
     rendered frame measured #F2CCC5 where the brand ground is #FBF3EE — with
     the eyebrow label all but invisible on it (about 1.3:1).

     Fix, two parts:
       1. the wash only exists on a dark tone. A light scene is lit by the
          style, not by a red glow;
       2. the tone's ink colours are driven by the --light class as well, so
          the label is never light-on-light. */
  const root = svg(q(".alo-c-kin__canvas"), { viewBox: "auto" });
  const wash = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  if (tone !== "light") {
    const washFill = radialGradient(root, "kinGlow", [
      [0, "#E8563C", 0.26], [46, "#A11A22", 0.10], [100, "#000000", 0],
    ], { cx: "16%", cy: "26%", r: "82%", fx: "22%", fy: "18%" });
    wash.setAttribute("x", "-100"); wash.setAttribute("y", "-100");
    wash.setAttribute("width", "400"); wash.setAttribute("height", "400");
    wash.setAttribute("fill", washFill);
    root.appendChild(wash);
  }

  /* --- two states, both measured -----------------------------------------
     Each state is a block: a line, a strike rule and an underline rule of its
     own. They occupy the same slot, so the second can be matched to the first
     exactly. */
  const mkState = (text, key) => {
    const box = document.createElement("div");
    box.className = `alo-c-kin__state alo-c-kin__state--${key}`;
    const line = document.createElement("div");
    line.className = "alo-c-kin__line";
    line.textContent = text;
    box.appendChild(line);
    const strike = document.createElement("div");
    strike.className = "alo-c-kin__strike";
    box.appendChild(strike);
    const rule = document.createElement("div");
    rule.className = "alo-c-kin__rule";
    box.appendChild(rule);
    slot.appendChild(box);
    /* splitWords wraps every word and returns the inner spans — the transform
       targets. Called after insertion so measurement is real. */
    const words = K.splitWords(line);
    return { box, line, strike, rule, words, text };
  };

  const A = mkState(lines[0], "a");
  const B = mkState(lines[1], "b");

  /* Measurement must happen after layout, so read the boxes once here. */
  const aRect = A.box.getBoundingClientRect();
  const bRect = B.box.getBoundingClientRect();
  const delta = { x: aRect.left - bRect.left, y: aRect.top - bRect.top };

  gsap.set(B.box, { opacity: 0 });

  const tl = gsap.timeline();

  /* Act 1 — the sentence is set. Words arrive in reading order, each slightly
     rotated and out of focus, so the line reads as being written rather than
     faded up. */
  enter(gsap, A.words, {
    tl, at: 0.1, y: 44, scale: 0.9, blur: 11, rotate: -1.4,
    duration: 0.8, stagger: 0.048, direction: "sequence", origin: "seed",
  });
  if (kicker) enter(gsap, q(".alo-c-kin__kick"), {
    tl, at: 0, y: 10, blur: 4, duration: DUR.quick, stagger: 0,
  });

  /* Act 2 — the strike. A rule draws through the clause because the sentence
     is about to withdraw it. Drawn, not faded: something is being crossed out
     in front of the viewer. */
  tl.fromTo(A.strike, { scaleX: 0 },
    { scaleX: 1, duration: 0.55, ease: EASE.snap, transformOrigin: "0% 50%" }, turn - 0.6);
  tl.to(A.line, { opacity: 0.34, duration: 0.4, ease: "power2.out" }, turn - 0.4);

  /* Act 3 — DISPERSE. The first sentence's words leave on their own
     trajectories, each with the direction of its own index, because they are
     being rejected — not a group fade, which would read as a slide change. */
  A.words.forEach((w, i) => {
    tl.to(w, {
      y: (i % 2 ? 1 : -1) * (24 + i * 6),
      x: (i % 2 ? -1 : 1) * (8 + i * 5),
      rotate: (i % 2 ? 1 : -1) * 7,
      opacity: 0, filter: "blur(10px)",
      duration: 0.62, ease: EASE.release,
    }, turn + i * 0.032);
  });

  /* Act 4 — the re-set. State B starts in state A's measured position and
     travels to its own, so the second sentence is a continuation of the first.
     No other card in the kit uses this move. */
  tl.fromTo(B.box,
    { opacity: 0, x: delta.x, y: delta.y, scale: 0.96, filter: "blur(14px)" },
    { opacity: 1, x: 0, y: 0, scale: 1, filter: "blur(0px)", duration: 0.95, ease: EASE.settle },
    turn + 0.12);
  enter(gsap, B.words, {
    tl, at: turn + 0.26, y: 20, scale: 1.04, blur: 8,
    duration: 0.72, stagger: 0.06, direction: "sequence",
  });

  /* Act 5 — the emphasis: one drawn rule under the sentence that survived. */
  tl.fromTo(B.rule, { scaleX: 0 },
    { scaleX: 1, duration: 0.75, ease: EASE.snap, transformOrigin: "0% 50%" }, turn + 0.95);

  /* Ambient + one sweep. The sweep is timed to land *after* the turn, so the
     scene is lit at the moment its meaning changes. */
  if (wash.parentNode) ambient(gsap, wash, { tl, at: 0, kind: "drift", duration: 26 });
  ambient(gsap, q(".alo-c-kin__field"), { tl, at: 0, kind: "breathe", duration: 28 });
  tl.fromTo(q(".alo-c-kin__sweep"), { x: "-45%", opacity: 0 },
    { x: "55%", opacity: 1, duration: 1.8, ease: "power2.inOut" }, turn + 0.55);
  tl.to(q(".alo-c-kin__sweep"), { opacity: 0, duration: 1.0, ease: "power1.out" }, turn + 1.7);

  return tl;
}

/* The handoff: this card ends on type, so the next scene inherits the baseline
   the sentence sits on rather than starting from a blank frame. */
export const moKinetic_handoff = {
  baseline: 0.74,
  ruleAt: 0.74,
  form: "thread-line",
};
