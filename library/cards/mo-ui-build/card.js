/* mo-ui-build — an interface is constructed, not displayed.
   @alo jobs=product|mechanism|proof|workflow
   @alo best=a scene that has to show a system doing something
   @alo avoid=never immediately after mo-kinetic; never as the film's opening
   @alo family=motion axis=planar dense=dense motion=build composition=planar
   @alo sound=0.5,0.85
   @alo kind=motion

   THE ONE MOVE
   ------------
   The window does not slide in. It is *drawn*: the frame's four corners arrive
   from four different directions, the chrome draws on along its own edges, the
   rows materialise as the camera settles, and then the data enters — bars grow
   out of the baseline in sequence, a cursor travels to the row it is about to
   act on, and that row responds.

   The last beat matters most: the interface does something. A dashboard that
   only assembles is a screenshot with a transition. A dashboard where a cursor
   causes a change is a *system being demonstrated*, and that is the difference
   the brief keeps pointing at.

   The whole composition sits on a 2.5D stage: the plane is tilted and lifted
   so the build has depth, and the camera eases in through it over the scene.

   data: { title, rows, kpi, tone? }
*/

import { svg, path, group, radialGradient, drawOn } from "../../motion/svg.js";
import { form } from "../../motion/primitives.js";
import { enter, assemble, ambient } from "../../motion/verbs.js";
import { DUR, EASE, STAGGER } from "../../motion/motion-language.js";

export default function moUiBuild(host, data, ctx) {
  const { gsap, K } = ctx;
  const tone = data.tone || "dark";
  const indic = K && K.hasMalayalam ? K.hasMalayalam(JSON.stringify(data)) : false;

  host.innerHTML = `
    <div class="alo-mo alo-c-uib alo-c-uib--${tone}" data-comp="${data.composition || ''}" data-tone="${tone}">
      <div class="alo-mo-bg"><div class="alo-mo-field alo-c-uib__field"></div></div>
      <div class="alo-mo-content">
        <div class="alo-c-uib__canvas"></div>
        <div class="alo-mo-stage alo-c-uib__stage">
          <div class="alo-mo-plane alo-c-uib__plane">
            <div class="alo-mo-ui alo-c-uib__win">
              <div class="alo-mo-ui__bar">
                <span class="alo-mo-ui__dot"></span><span class="alo-mo-ui__dot"></span><span class="alo-mo-ui__dot"></span>
              </div>
              <div class="alo-c-uib__body"></div>
            </div>
            <div class="alo-c-uib__cursor"></div>
          </div>
        </div>
        <div class="alo-c-uib__copy alo-mo-copy">
          <div class="alo-mo-type alo-mo-type--label alo-c-uib__kick">${K.escape(data.kicker || "The system")}</div>
          <h2 class="alo-mo-type alo-mo-type--h1 alo-c-uib__head${indic ? " alo-indic" : ""}">${K.rich(data.title || "Every message becomes a decision.")}</h2>
        </div>
      </div>
      <div class="alo-mo-atmosphere">
        <div class="alo-mo-grain"></div>
        <div class="alo-mo-sweep alo-c-uib__sweep"></div>
      </div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const body = q(".alo-c-uib__body");

  /* --- the interface's contents -----------------------------------------
     Built from data because the rows are what the film is arguing about. */
  const rows = Array.isArray(data.rows) && data.rows.length
    ? data.rows
    : ["Enquiry · Chennai", "Enquiry · Dubai", "Enquiry · Alappuzha", "Enquiry · Muscat"];
  body.innerHTML = `
    <div class="alo-c-uib__kpis">
      ${["14", "6", "2.4h"].map((v) => `<div class="alo-c-uib__kpi"><b>${K.escape(v)}</b><i></i></div>`).join("")}
    </div>
    <div class="alo-c-uib__chart">
      ${[38, 62, 47, 74, 56, 88].map((h) => `<div class="alo-c-uib__bar" style="--h:${h}%"></div>`).join("")}
    </div>
    <div class="alo-c-uib__rows">
      ${rows.map((r, i) => `
        <div class="alo-c-uib__row${i === 2 ? " alo-c-uib__row--live" : ""}">
          <span class="alo-c-uib__dot"></span>
          <span class="alo-c-uib__label">${K.escape(r)}</span>
          <span class="alo-c-uib__pill">${i === 2 ? "answered" : "waiting"}</span>
        </div>`).join("")}
    </div>`;

  /* --- the drawn frame --------------------------------------------------- */
  const root = svg(q(".alo-c-uib__canvas"), { viewBox: "auto" });
  const glowId = radialGradient(root, "uibGlow", [
    [0, "#E8563C", 0.22], [50, "#8E1218", 0.08], [100, "#000000", 0],
  ], { cx: "62%", cy: "46%", r: "64%", fx: "70%", fy: "34%" });
  const wash = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  ["x", "y"].forEach((k) => wash.setAttribute(k, "-100"));
  wash.setAttribute("width", "400"); wash.setAttribute("height", "400");
  wash.setAttribute("fill", glowId);
  root.appendChild(wash);

  /* The window's frame is a real path that draws itself — the same cut-corner
     form the whole film is built from, so the interface is recognisably part
     of the same world rather than a generic rounded rectangle. */
  const planeLayer = group(root, { cls: "alo-c-uib__frame" });
  const frame = path(planeLayer, "card-soft", {
    fill: "none", stroke: "rgba(240,196,168,.42)", width: 0.3,
  });
  frame.setAttribute("transform", "translate(36 6) scale(0.86)");

  const tl = gsap.timeline();

  /* Act 1 (0–0.9): the frame draws. Corners first, then the edges between
     them, so the window is *built* in the order a window is built. */
  drawOn(gsap, frame, { tl, at: 0.05, duration: 1.15, ease: "power2.inOut" });

  /* The stage rises into place: the 2.5D plane starts tilted back and low and
     settles, so the build has somewhere to arrive from. */
  tl.fromTo(q(".alo-c-uib__plane"),
    { rotateX: 26, y: 60, scale: 0.9, transformOrigin: "50% 100%" },
    { rotateX: 9, y: 0, scale: 1, duration: 1.4, ease: EASE.glide }, 0.1);

  /* Act 2 (0.5–1.6): the window's chrome and body arrive in the *order the
     interface is actually composed*: shell, then metrics, then chart, then the
     list. Each block enters with its own origin, so they do not read as one
     group sliding up. */
  tl.fromTo(q(".alo-c-uib__win"),
    { opacity: 0, y: 26, scale: 0.97, filter: "blur(10px)" },
    { opacity: 1, y: 0, scale: 1, filter: "blur(0px)", duration: DUR.slow, ease: EASE.settle }, 0.5);

  enter(gsap, [...body.querySelectorAll(".alo-c-uib__kpi")], {
    tl, at: 0.95, y: 22, scale: 0.9, blur: 8,
    duration: 0.6, stagger: 0.09, direction: "center",
  });

  /* Act 3 (1.3–2.4): the data enters. Bars grow out of the baseline in
     sequence — a chart that scales in from its own bottom edge reads as data
     arriving; one that fades in reads as an image of a chart. */
  tl.fromTo(body.querySelectorAll(".alo-c-uib__bar"),
    { scaleY: 0, transformOrigin: "50% 100%" },
    { scaleY: 1, duration: 0.75, ease: EASE.snap, stagger: 0.075 }, 1.35);

  enter(gsap, [...body.querySelectorAll(".alo-c-uib__row")], {
    tl, at: 1.6, x: -22, y: 0, scale: 1, blur: 6,
    duration: 0.55, stagger: 0.1, direction: "sequence", origin: "left",
  });

  /* Act 4 (2.4–3.4): THE INTERFACE DOES SOMETHING.
     A cursor travels to the live row. That row responds — it lifts, its pill
     changes state, and a single ring expands from the click. Nothing here is
     decoration: cause and effect are the content of the scene. */
  const live = q(".alo-c-uib__row--live");
  const cursor = q(".alo-c-uib__cursor");
  tl.fromTo(cursor, { opacity: 0, scale: 0.6 },
    { opacity: 1, scale: 1, duration: 0.35, ease: EASE.settle }, 2.3);
  tl.to(cursor, { x: 118, y: 96, duration: 0.85, ease: "power2.inOut" }, 2.45);
  tl.to(cursor, { scale: 0.86, duration: 0.12, ease: "power2.in" }, 3.28);
  tl.to(cursor, { scale: 1, duration: 0.3, ease: EASE.settle }, 3.4);

  tl.to(live, { y: -5, scale: 1.015, duration: 0.4, ease: EASE.snap }, 3.32);
  tl.to(live.querySelector(".alo-c-uib__pill"), {
    backgroundColor: "rgba(192,32,40,.92)", color: "#FBF3EE",
    duration: 0.3, ease: EASE.snap,
  }, 3.34);
  tl.to(live.querySelector(".alo-c-uib__dot"), { scale: 1.6, duration: 0.25, ease: EASE.snap }, 3.34);

  /* The click made visible. Deliberately NOT a perfect ring closing around the
     point: a small circle that grows and vanishes, placed off the frame's centre
     and off the composition's axis, reads as an interface event. A centred
     circle reads as a halo. Scale up, then let it dissipate unevenly. */
  const ring = document.createElementNS("http://www.w3.org/2000/svg", "path");
  ring.setAttribute("d", "M -9 6 A 11 9 0 0 1 8 -5");
  ring.setAttribute("fill", "none");
  ring.setAttribute("stroke", "rgba(232,120,90,.9)");
  ring.setAttribute("stroke-width", "0.34");
  ring.setAttribute("stroke-linecap", "round");
  planeLayer.appendChild(ring);
  gsap.set(ring, { opacity: 0, x: 34, y: 13, scale: 0.5, transformOrigin: "50% 50%" });
  tl.to(ring, { opacity: 0.95, duration: 0.12 }, 3.32);
  tl.to(ring, { x: 36, y: 12, scale: 1.35, opacity: 0, duration: 0.9, ease: "power2.out" }, 3.36);

  /* Act 5: the camera. It eases in and settles slightly off-centre, so the
     frame is re-composed by the movement rather than the subject moving. */
  tl.fromTo(q(".alo-c-uib__stage"),
    { scale: 1.0, x: 0 },
    { scale: 1.06, x: -18, duration: 4.2, ease: "power1.inOut" }, 0.2);

  /* The headline lands at 1.6s, not 3.0s. At 3.0s it began its entry with
     under a second of the scene left, so a 4s beat rendered the interface
     complete and the words only half-arrived - the card's copy was effectively
     unreadable in every scene it was used in. The build is the cause and the
     words are the point; the words must be settled before the scene ends. */
  if (q(".alo-c-uib__head")) enter(gsap, K.splitWords(q(".alo-c-uib__head")), {
    tl, at: 1.6, y: 30, scale: 0.95, blur: 9,
    duration: 0.7, stagger: STAGGER.base, direction: "sequence",
  });

  ambient(gsap, q(".alo-c-uib__field"), { tl, at: 0, kind: "breathe", duration: 26 });
  tl.fromTo(q(".alo-c-uib__sweep"), { x: "-50%", opacity: 0 },
    { x: "55%", opacity: 1, duration: 1.9, ease: "power2.inOut" }, 2.9);
  tl.to(q(".alo-c-uib__sweep"), { opacity: 0, duration: 1.1, ease: "power1.out" }, 4.0);

  return tl;
}

/* The handoff: the scene ends on a settled, tilted interface. The next scene
   inherits the plane so the cut happens *inside* the world rather than between
   two worlds. */
export const moUiBuild_handoff = {
  plane: { rotateX: 9, scale: 1.06, x: -18 },
  form: "card-soft",
};
