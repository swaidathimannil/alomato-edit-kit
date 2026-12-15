/* mo-morph — one form, many jobs.
   @alo jobs=thesis|explain|system|sequence
   @alo best=an argument about what a single system does in different contexts
   @alo avoid=never in the same film as mo-open (both are form-led openings)
   @alo family=motion axis=orbit dense=medium motion=morph composition=orbit
   @alo sound=0.45,0.8
   @alo kind=motion

   THE ONE MOVE
   ------------
   The form does not travel; it *becomes*. One shape morphs through a sequence
   of roles — card, window, chart, ring — and each role is named as it arrives.
   The point of the scene is the sentence under it: the same thing is a message
   inbox, a project, a report, a loop, depending on which corner you cut.

   This only works because every form in primitives.js carries exactly 48
   vertices (see VERTICES in that file). Constant topology is what makes a morph
   a morph instead of a cross-fade between two drawings, and it is why the kit
   does not need MorphSVG: the path data is tweened as one interpolable string.

   A ghost of the previous form is left behind for a beat each time, so the
   viewer sees the shape *change* rather than a shape be replaced.

   data: { kicker?, roles?: [{form, label}], tone? }
*/

import { svg, path, group, radialGradient, boxFor } from "../../motion/svg.js";
import { form } from "../../motion/primitives.js";
import { enter, ambient } from "../../motion/verbs.js";
import { DUR, EASE } from "../../motion/motion-language.js";

const DEFAULT_ROLES = [
  { form: "lens-cut", label: "a project" },
  { form: "chart-field", label: "a report" },
  { form: "window-tall", label: "a conversation" },
  { form: "window-wide", label: "a handoff" },
];

export default function moMorph(host, data, ctx) {
  const { gsap, K } = ctx;
  const tone = data.tone || "dark";
  const roles = Array.isArray(data.roles) && data.roles.length ? data.roles : DEFAULT_ROLES;
  const indic = K && K.hasMalayalam ? K.hasMalayalam(JSON.stringify(data)) : false;

  host.innerHTML = `
    <div class="alo-mo alo-c-mor alo-c-mor--${tone}" data-comp="${data.composition || ''}" data-tone="${tone}">
      <div class="alo-mo-bg"><div class="alo-mo-field alo-c-mor__field"></div></div>
      <div class="alo-mo-content">
        <div class="alo-c-mor__canvas"></div>
        <div class="alo-c-mor__copy alo-mo-copy">
          ${data.kicker ? `<div class="alo-mo-type alo-mo-type--label alo-c-mor__kick">${K.escape(data.kicker)}</div>` : ""}
          <h2 class="alo-mo-type alo-mo-type--h1 alo-c-mor__head${indic ? " alo-indic" : ""}">${K.rich(data.title || "The same thing, depending on which corner you cut.")}</h2>
          <div class="alo-c-mor__roles">
            ${roles.map((r, i) => `<span class="alo-c-mor__role" data-i="${i}">${K.escape(r.label)}</span>`).join("")}
          </div>
        </div>
        <div class="alo-c-mor__index"></div>
      </div>
      <div class="alo-mo-atmosphere">
        <div class="alo-mo-grain"></div>
        <div class="alo-mo-sweep alo-c-mor__sweep"></div>
      </div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const canvasEl = q(".alo-c-mor__canvas");
  const box = boxFor(canvasEl.getBoundingClientRect().width / canvasEl.getBoundingClientRect().height);
  const root = svg(canvasEl, { viewBox: "auto" });

  const styled = !!(window.__ALO_DIRECTION__);
  let wash = null;
  if (tone !== "light" && !styled) {
    const glow = radialGradient(root, "morGlow", [
      [0, "#E8563C", 0.20], [52, "#8E1218", 0.07], [100, "#000000", 0],
    ], { cx: "72%", cy: "44%", r: "58%", fx: "64%", fy: "58%" });
    wash = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    wash.setAttribute("x", "-100"); wash.setAttribute("y", "-100");
    wash.setAttribute("width", "400"); wash.setAttribute("height", "400");
    wash.setAttribute("fill", glow);
    root.appendChild(wash);
  }

  /* The stage. A constant reference is what lets the audience read a change —
     without something fixed, a morph is just noise.
     It is NOT a ring. A closed circle with a subject at its centre is an
     aureole, and it was reading that way. An open bracket does the same job:
     it is unmistakably unfinished, so it can only be read as a frame. */
  /* Where the stage sits follows the scene's composition, because the stage and
     the copy are the two masses of the frame and they must stay apart. It used
     to be hardcoded at 66% across - the right third - which is exactly where a
     right-column copy block sits, so that composition rendered the form on top
     of the words. Left-side compositions put the stage right; right-side and
     centred compositions put it right-of-centre or high; the rest default to
     the right third. */
  const comp = (data && data.composition) || "";
  const stageX = (
    comp === "right-column" ? box.x + box.w * 0.34 :
    comp === "planar"       ? box.x + box.w * 0.68 :
    comp === "top-band"     ? box.x + box.w * 0.66 :
    comp === "full-bleed"   ? box.x + box.w * 0.5 :
                              box.x + box.w * 0.66
  );
  const stageY = comp === "right-column" || comp === "planar" ? 40 : 47;
  const stage = group(root, { cls: "alo-c-mor__stage", transform: `translate(${stageX} ${stageY}) scale(0.52)` });
  const orbit = document.createElementNS("http://www.w3.org/2000/svg", "path");
  orbit.setAttribute("d", "M -74 -50 L -74 -66 L 54 -66 M 74 -50 L 74 50 L 54 66 M -54 66 L -74 50");
  orbit.setAttribute("fill", "none");
  orbit.setAttribute("stroke", "rgba(240,196,168,.22)");
  orbit.setAttribute("stroke-width", "0.34");
  orbit.setAttribute("stroke-linecap", "square");
  stage.appendChild(orbit);

  const formG = group(stage, { cls: "alo-c-mor__form" });
  const body = path(formG, roles[0].form, { fill: "var(--alo-red)" });
  /* The ghost: the form the shape just was, left behind at low opacity. */
  const ghost = path(stage, roles[0].form, { fill: "none", stroke: "rgba(240,196,168,.5)", width: 0.3 });
  gsap.set(ghost, { opacity: 0 });

  const tl = gsap.timeline();

  /* Act 1 — arrival. The form grows into the stage while the orbit draws on
     around it, so the scene has a frame before it has a subject. */
  tl.fromTo(orbit, { opacity: 0, scale: 0.9 },
    { opacity: 1, scale: 1, duration: 1.1, ease: EASE.settle, transformOrigin: "50% 50%" }, 0);
  tl.fromTo(formG, { scale: 0.2, opacity: 0, rotate: -24 },
    { scale: 1, opacity: 1, rotate: 0, duration: 0.85, ease: EASE.settle, transformOrigin: "50% 50%" }, 0.1);

  /* Act 2 — the sequence. Each role holds long enough to be read, then a short
     transition; the ghost snaps to the old form at the start of each change and
     fades, which is what makes the change legible as *change*.

     The sequence has to FINISH INSIDE THE SCENE. A fixed 1.05s hold on four
     roles ran to ~6.2s and a 3.4s scene cut the film off after two labels — the
     form you actually saw at rest was the second role, not the last. The hold
     is derived from the scene's own length so every role arrives and the last
     one is on screen as the settled frame. */
  const sceneDur = (ctx && Number(ctx.duration)) || 9;
  const seqBudget = Math.max(1.1, sceneDur - 1.75);          /* after the arrival, before the exit */
  const wanted = roles.length - 1;
  /* Each role gets an equal slice of the budget; the gap is a share of the
     slice, so the sum of all slices equals the budget exactly and the last
     role is always on screen before the scene ends. */
  const STEP = wanted > 0 ? seqBudget / wanted : 1.67;
  const GAP = Math.max(0.28, Math.min(0.62, STEP * 0.42));
  const HOLD = Math.max(0.2, STEP - GAP);
  let t = 1.15;
  roles.forEach((r, i) => {
    if (i === 0) return;
    const at = t;
    tl.set(ghost, { attr: { d: form(roles[i - 1].form) }, opacity: 0.55 }, at);
    tl.to(body, { attr: { d: form(r.form) }, duration: GAP, ease: EASE.glide }, at);
    tl.to(ghost, { opacity: 0, scale: 1.06, duration: GAP * 1.5, ease: "power1.out", transformOrigin: "50% 50%" }, at);
    /* the orbit echoes the change: a single ring pulse, not a bounce */
    tl.fromTo(orbit, { scale: 1 }, { scale: 1.05, duration: GAP * 0.8, ease: "power2.out", yoyo: true, repeat: 1, transformOrigin: "50% 50%" }, at);
    t += GAP + HOLD;
  });

  /* Act 3 — the labels. Each role names itself as the form becomes it, in the
     same order, so the words and the shape argue the same point. */
  const labels = [...host.querySelectorAll(".alo-c-mor__role")];
  let lt = 1.3;
  roles.forEach((r, i) => {
    if (i === 0) return;
    enter(gsap, labels[i], { tl, at: lt + GAP, y: 12, blur: 6, duration: 0.42, stagger: 0 });
    tl.to(labels[i - 1], { opacity: 0.25, y: -6, duration: 0.4, ease: "power2.out" }, lt + GAP);
    lt += GAP + HOLD;
  });

  enter(gsap, K.splitWords(q(".alo-c-mor__head")), {
    tl, at: 0.6, y: 34, scale: 0.94, blur: 10,
    duration: 0.8, stagger: 0.05, direction: "sequence",
  });
  if (data.kicker) enter(gsap, q(".alo-c-mor__kick"), {
    tl, at: 0.45, y: 8, blur: 4, duration: DUR.quick, stagger: 0,
  });

  /* The index: a small counter that tracks which role is on screen. It is a
     typographic device, not a widget — it tells the viewer this is a sequence. */
  tl.fromTo(q(".alo-c-mor__index"), { opacity: 0 }, { opacity: 1, duration: 0.4 }, 1.2);
  tl.to(q(".alo-c-mor__index"), { opacity: 1, duration: 0.2 }, 0);
  host.querySelector(".alo-c-mor__index").textContent = String(roles.length).padStart(2, "0");

  if (wash) ambient(gsap, wash, { tl, at: 0, kind: "drift", duration: 26 });
  ambient(gsap, q(".alo-c-mor__field"), { tl, at: 0, kind: "breathe", duration: 24 });
  tl.fromTo(q(".alo-c-mor__sweep"), { x: "-50%", opacity: 0 },
    { x: "55%", opacity: 1, duration: 1.7, ease: "power2.inOut" }, 1.6);
  tl.to(q(".alo-c-mor__sweep"), { opacity: 0, duration: 1.0 }, 2.7);

  return tl;
}

/* The handoff: the scene ends on the last role's form, still on the stage. */
export const moMorph_handoff = { form: "window-wide", on: "stage" };
