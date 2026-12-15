/* mo-field — a network that thinks: connections form, information flows.
   @alo jobs=technology|mechanism|network|scale
   @alo best=an idea about many parts acting as one system
   @alo avoid=never as a literal org chart; never with people icons
   @alo family=motion axis=field dense=dense motion=flow composition=field
   @alo sound=0.5,0.9
   @alo kind=motion

   THE ONE MOVE
   ------------
   A field of nodes. They are the seed at small scale — the same form, not a
   generic circle, so the network is recognisably Alomato's.
   Nothing arrives all at once: nodes appear in a wave from one corner, edges
   draw themselves between nodes that are *near each other* (so the topology
   means something), and then a signal travels the graph — a single bright dot
   with a trail, moving along real edges, node to node.

   The signal is the scene's idea. A network diagram that only assembles is a
   poster of a network; a network where information visibly moves is a
   demonstration of one.

   data: { kicker?, title?, nodes?, tone? }
*/

import { svg, path, group, radialGradient, boxFor } from "../../motion/svg.js";
import { form } from "../../motion/primitives.js";
import { enter, ambient } from "../../motion/verbs.js";
import { DUR, EASE } from "../../motion/motion-language.js";

export default function moField(host, data, ctx) {
  const { gsap, K } = ctx;
  const tone = data.tone || "dark";
  const indic = K && K.hasMalayalam ? K.hasMalayalam(JSON.stringify(data)) : false;
  const N = Math.max(6, Math.min(14, Number(data.nodes) || 11));

  host.innerHTML = `
    <div class="alo-mo alo-c-fld alo-c-fld--${tone}" data-comp="${data.composition || ''}" data-tone="${tone}">
      <div class="alo-mo-bg"><div class="alo-mo-field alo-c-fld__field"></div></div>
      <div class="alo-mo-content">
        <div class="alo-c-fld__canvas"></div>
        <div class="alo-c-fld__copy alo-mo-copy">
          ${data.kicker ? `<div class="alo-mo-type alo-mo-type--label alo-c-fld__kick">${K.escape(data.kicker)}</div>` : ""}
          <h2 class="alo-mo-type alo-mo-type--h1 alo-c-fld__head${indic ? " alo-indic" : ""}">${K.rich(data.title || "One enquiry touches every part of the system.")}</h2>
        </div>
      </div>
      <div class="alo-mo-atmosphere">
        <div class="alo-mo-grain"></div>
        <div class="alo-mo-sweep alo-c-fld__sweep"></div>
      </div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const canvasEl = q(".alo-c-fld__canvas");
  const box = boxFor(canvasEl.getBoundingClientRect().width / canvasEl.getBoundingClientRect().height);
  const root = svg(canvasEl, { viewBox: "auto" });

  /* A red radial over the ground, on both tones — which is what turned the
     light-tone scene pink. Now: on a dark tone only, and only when no style
     is supplying the light (a style's light is already painted on the field
     layer beneath this canvas). */
  const toned = tone !== "light";
  const styled = !!(window.__ALO_DIRECTION__);
  let wash = null;
  if (toned && !styled) {
    const glow = radialGradient(root, "fldGlow", [
      [0, "#E8563C", 0.18], [50, "#8E1218", 0.06], [100, "#000000", 0],
    ], { cx: "54%", cy: "50%", r: "60%", fx: "66%", fy: "38%" });
    wash = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    wash.setAttribute("x", "-100"); wash.setAttribute("y", "-100");
    wash.setAttribute("width", "400"); wash.setAttribute("height", "400");
    wash.setAttribute("fill", glow);
    root.appendChild(wash);
  }

  /* --- the topology -------------------------------------------------------
     Positions are chosen so the graph reads as a system rather than a grid:
     a dense core, a few satellites, and one node deliberately further out to
     give the composition a direction. Nothing here is random — a random
     scatter looks like a screensaver, and the eye cannot follow a signal
     through it. */
  /* Centre of the real box, not of the 100x100 square the forms are authored on.
     The centre follows the scene's composition: the network is one mass and the
     copy is the other, so a left-column scene puts the network right, a
     right-column scene puts it left, and a centred composition puts it high. */
  const comp = (data && data.composition) || "";
  const cxFrac = (
    comp === "left-column"  ? 0.64 :
    comp === "right-column" ? 0.36 :
    comp === "left-column"  ? 0.64 :
    comp === "planar"       ? 0.62 :
    comp === "radial" || comp === "field" || comp === "full-bleed" ? 0.5 :
    0.58
  );
  const cyFrac = (comp === "radial" || comp === "field" || comp === "full-bleed") ? 42 : 46;
  const CENTRE = { x: box.x + box.w * cxFrac, y: cyFrac };
  const nodes = [];
  for (let i = 0; i < N; i++) {
    const ring = i < 4 ? 0 : i < 8 ? 1 : 2;
    const inRing = ring === 0 ? 4 : 4;
    const k = ring === 0 ? i : (i - 4) % inRing;
    const ang = (k / inRing) * Math.PI * 2 + ring * 0.42;
    const rad = ring === 0 ? 13 : ring === 1 ? 27 : 41;
    nodes.push({
      x: CENTRE.x + Math.cos(ang) * rad * 1.45,
      y: CENTRE.y + Math.sin(ang) * rad * 0.95,
      ring,
    });
  }

  /* Edges connect a node to the two nearest nodes in the ring inside it, so the
     graph's shape comes from geometry rather than from a hand-written list. */
  const edges = [];
  nodes.forEach((a, i) => {
    const candidates = nodes
      .map((b, j) => ({ j, d: Math.hypot(a.x - b.x, a.y - b.y) }))
      .filter((c) => c.j !== i)
      .sort((x, y) => x.d - y.d)
      .slice(0, a.ring === 0 ? 3 : 2);
    candidates.forEach((c) => {
      const key = [i, c.j].sort().join("-");
      if (!edges.some((e) => e.key === key)) edges.push({ key, a: i, b: c.j });
    });
  });

  const edgeLayer = group(root, { cls: "alo-c-fld__edges" });
  const nodeLayer = group(root, { cls: "alo-c-fld__nodes" });

  const edgeEls = edges.map((e) => {
    const A = nodes[e.a], B = nodes[e.b];
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    /* A slight curve rather than a straight line: real connections have sag,
       and a straight lattice reads as a wireframe, not a system. */
    const mx = (A.x + B.x) / 2 + (B.y - A.y) * 0.12;
    const my = (A.y + B.y) / 2 - (B.x - A.x) * 0.12;
    p.setAttribute("d", `M ${A.x} ${A.y} Q ${mx} ${my} ${B.x} ${B.y}`);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "rgba(232,160,130,.5)");
    p.setAttribute("stroke-width", "0.16");
    edgeLayer.appendChild(p);
    return p;
  });

  /* Nodes are positioned through GSAP, never through the SVG `transform`
     attribute. A CSS transform tween on an SVG element REPLACES the attribute,
     so placement written as `transform="translate(...)"` is silently destroyed
     the first time the element is animated — every node collapses to the origin
     at its animated scale, which is what made the first version of this scene a
     cluster of blobs. gsap.set(x, y, scale) composes translate and scale into
     one matrix and survives later tweens. */
  const nodeEls = nodes.map((n) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", "path");
    el.setAttribute("d", form("seed-dot"));
    el.setAttribute("fill", n.ring === 0 ? "var(--alo-red)" : "rgba(240,196,168,.55)");
    nodeLayer.appendChild(el);
    /* The primitive forms are authored CENTRED on (50, 50), not on the origin.
       Translating to an absolute coordinate therefore lands the shape at
       (50 + x, 50 + y). Subtract the form's own centre. */
    gsap.set(el, { x: n.x - 50, y: n.y - 50, scale: n.ring === 0 ? 0.2 : 0.125, transformOrigin: "50% 50%" });
    return el;
  });

  /* The signal: one bright dot with a trail, travelling the graph. Its path is
     built from real edges, so it is *following* the network rather than
     floating over it. */
  const trail = document.createElementNS("http://www.w3.org/2000/svg", "path");
  trail.setAttribute("fill", "none");
  trail.setAttribute("stroke", "rgba(255,180,140,.85)");
  trail.setAttribute("stroke-width", "0.3");
  trail.setAttribute("stroke-linecap", "round");
  root.appendChild(trail);
  const signal = document.createElementNS("http://www.w3.org/2000/svg", "path");
  signal.setAttribute("d", form("seed-dot"));
  signal.setAttribute("fill", "#FFF1E8");
  gsap.set(signal, { scale: 0.22, transformOrigin: "50% 50%", opacity: 0 });
  root.appendChild(signal);

  /* A route through the graph: core → one mid node → one outer node → back to
     the core. Ordered, so the signal tells a story. */
  const route = [0, 5, N - 1, 0].filter((v, i, arr) => i === 0 || v !== arr[i - 1]);
  const routePts = route.map((i) => nodes[i]);
  const routeD = routePts.map((p, i) => `${i ? "L" : "M"} ${p.x} ${p.y}`).join(" ");

  const tl = gsap.timeline();

  /* Act 1 — the wave. Nodes arrive from the centre outward, so the graph
     assembles in the order a system grows. */
  tl.fromTo(nodeEls, { opacity: 0, scale: 0 },
    { opacity: 1, scale: (i) => (nodes[i].ring === 0 ? 0.2 : 0.125), duration: 0.62, ease: EASE.settle, stagger: 0.045 }, 0.15);

  /* Act 2 — the edges draw. Stroke-dash reveal along the real path length, so
     the connections are *made* rather than faded in. */
  edgeEls.forEach((e, i) => {
    const len = e.getTotalLength ? e.getTotalLength() : 30;
    gsap.set(e, { strokeDasharray: len, strokeDashoffset: len });
    tl.to(e, { strokeDashoffset: 0, duration: 0.8, ease: "power2.inOut" }, 1.15 + i * 0.035);
  });

  /* Act 3 — the signal. It travels the route, the trail draws behind it, and
     each node it passes pulses. This is the scene's argument made visible. */
  tl.to(signal, { opacity: 1, duration: 0.25 }, 2.35);
  tl.to(signal, {
    motionPath: { path: routeD, align: routeD, alignOrigin: [0.5, 0.5], autoRotate: false },
    duration: 2.2, ease: "power1.inOut",
  }, 2.4);
  tl.fromTo(trail, { strokeDasharray: 200, strokeDashoffset: 200 },
    { strokeDashoffset: 0, duration: 2.2, ease: "power1.inOut" }, 2.4);

  /* Nodes pulse as the signal reaches them — timed to the route's own legs. */
  route.forEach((idx, i) => {
    if (i === 0) return;
    const at = 2.4 + (2.2 * i) / (route.length - 1);
    const rest = nodes[idx].ring === 0 ? 0.2 : 0.125;
    tl.to(nodeEls[idx], { scale: rest * 1.9, duration: 0.18, ease: EASE.snap }, at);
    tl.to(nodeEls[idx], { scale: rest, duration: 0.45, ease: EASE.settle }, at + 0.2);
  });

  enter(gsap, K.splitWords(q(".alo-c-fld__head")), {
    tl, at: 0.75, y: 32, scale: 0.95, blur: 10,
    duration: 0.78, stagger: 0.05, direction: "sequence",
  });
  if (data.kicker) enter(gsap, q(".alo-c-fld__kick"), {
    tl, at: 0.6, y: 8, blur: 4, duration: DUR.quick, stagger: 0,
  });

  if (wash) ambient(gsap, wash, { tl, at: 0, kind: "drift", duration: 26 });
  ambient(gsap, q(".alo-c-fld__field"), { tl, at: 0, kind: "breathe", duration: 24 });
  tl.fromTo(q(".alo-c-fld__sweep"), { x: "-50%", opacity: 0 },
    { x: "55%", opacity: 1, duration: 1.8, ease: "power2.inOut" }, 2.0);
  tl.to(q(".alo-c-fld__sweep"), { opacity: 0, duration: 1.0 }, 3.2);

  return tl;
}

export const moField_handoff = { form: "thread-arc", signal: "out" };
