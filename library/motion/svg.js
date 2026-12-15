/* ==========================================================================
   library/motion/svg.js — the drawing surface.

   Cards that draw (rather than lay out text) build their composition here.
   Everything is real SVG: paths that morph, strokes that draw themselves,
   masks that reveal, gradients that move. That is what makes a scene a motion
   design instead of a div with a transition on it.

   Coordinates are in *viewBox units* on a 1000x1000 grid regardless of the
   output aspect, so a composition can be authored once and placed in any frame.
   ========================================================================== */

import { form, PRIM } from "./primitives.js";

const NS = "http://www.w3.org/2000/svg";

/* The frame's coordinate system.
   ----------------------------
   Forms are authored on a square 100 x 100 grid. If you drop that square into a
   16:9 frame with `slice`, the square is scaled up to *cover* the frame and its
   top and bottom are cropped away — so a centred form stops reading as a form
   and becomes a horizontal band. That is not a visual judgement, it is a units
   bug, and it silently ruins every composition in a wide frame.

   So the viewBox is derived from the frame's aspect instead: 100 units on the
   SHORT axis, and the long axis extended symmetrically around the square. A
   100-unit shape therefore always fits the frame exactly, in any aspect, with
   the extra width (or height) available as breathing room for the composition.
   Cards never hardcode a viewBox for this reason — they ask for "auto". */
export function boxFor(aspect = 16 / 9) {
  if (aspect >= 1) {
    const w = 100 * aspect;
    const x = (100 - w) / 2;
    return { viewBox: `${x.toFixed(3)} 0 ${w.toFixed(3)} 100`, w, h: 100, x, y: 0 };
  }
  const h = 100 / aspect;
  const y = (100 - h) / 2;
  return { viewBox: `0 ${y.toFixed(3)} 100 ${h.toFixed(3)}`, w: 100, h, x: 0, y };
}

function frameAspect(host) {
  const r = host.getBoundingClientRect();
  if (r.width > 1 && r.height > 1) return r.width / r.height;
  return 16 / 9;
}

export function svg(host, opts = {}) {
  const { cls = "", preserve = "xMidYMid meet" } = opts;
  const viewBox = opts.viewBox && opts.viewBox !== "auto"
    ? opts.viewBox
    : boxFor(opts.aspect || frameAspect(host)).viewBox;
  const el = document.createElementNS(NS, "svg");
  el.setAttribute("viewBox", viewBox);
  el.setAttribute("preserveAspectRatio", preserve);
  el.setAttribute("class", `alo-svg ${cls}`.trim());
  el.style.width = "100%";
  el.style.height = "100%";
  el.style.display = "block";
  el.style.overflow = "visible";
  host.appendChild(el);
  return el;
}

export function defs(root, id, inner) {
  let d = root.querySelector("defs");
  if (!d) { d = document.createElementNS(NS, "defs"); root.prepend(d); }
  if (d.querySelector(`#${id}`)) return id;
  /* Paint servers must be DIRECT children of <defs>. Wrapping them in a <g>
     makes them exist but never resolve, and the fill silently falls back to
     black — which reads as a flat disc rather than an error. */
  const frag = document.createElementNS(NS, "g");
  frag.innerHTML = inner;
  [...frag.childNodes].forEach((n) => d.appendChild(n));
  return id;
}

/* A morphable path. `name` is a form from primitives.js; `opts` configures it.
   Returns the element so callers can tween `attr: { d }` between forms. */
export function path(parent, name, opts = {}) {
  const p = document.createElementNS(NS, "path");
  p.setAttribute("d", typeof name === "string" ? form(name, opts) : name);
  p.setAttribute("fill", opts.fill || "var(--alo-ink)");
  if (opts.stroke) {
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", opts.stroke);
    p.setAttribute("stroke-width", opts.width || 3);
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
  }
  if (opts.opacity != null) p.setAttribute("opacity", opts.opacity);
  parent.appendChild(p);
  return p;
}

/* Draw-on: a stroke that reveals itself along its own length. The classic
   "line becomes a chart / a path / a connection" move, done properly — the
   stroke is measured, then dash-offset is released. */
export function drawOn(gsap, el, opts = {}) {
  const { duration = 1.1, ease = "power2.inOut", at = 0, tl } = opts;
  const len = el.getTotalLength ? el.getTotalLength() : 1000;
  gsap.set(el, { strokeDasharray: len, strokeDashoffset: len });
  const t = tl || gsap.timeline();
  t.to(el, { strokeDashoffset: 0, duration, ease }, at);
  return t;
}

export function group(parent, opts = {}) {
  const g = document.createElementNS(NS, "g");
  if (opts.cls) g.setAttribute("class", opts.cls);
  if (opts.transform) g.setAttribute("transform", opts.transform);
  if (opts.opacity != null) g.setAttribute("opacity", opts.opacity);
  parent.appendChild(g);
  return g;
}

/* Paint servers are built as real nodes, never as innerHTML. `innerHTML` inside
   an SVG subtree is parsed inconsistently across engines and, when it fails, the
   gradient still *exists* — so the fill silently falls back to black instead of
   throwing. That is how a glow becomes a flat disc with no error to catch. */
function paintServer(root, id, tag, attrs, stops) {
  let d = root.querySelector("defs");
  if (!d) { d = document.createElementNS(NS, "defs"); root.prepend(d); }
  if (d.querySelector(`#${id}`)) return `url(#${id})`;
  const g = document.createElementNS(NS, tag);
  g.setAttribute("id", id);
  for (const [k, v] of Object.entries(attrs)) g.setAttribute(k, v);
  for (const [off, color, a = 1] of stops) {
    const st = document.createElementNS(NS, "stop");
    st.setAttribute("offset", String(off));
    st.setAttribute("stop-color", color);
    st.setAttribute("stop-opacity", String(a));
    g.appendChild(st);
  }
  d.appendChild(g);
  return `url(#${id})`;
}

/* Radial — for glows and halos, which a linear gradient cannot make. */
export function radialGradient(root, id, stops, opts = {}) {
  const { cx = "50%", cy = "50%", r = "50%", fx, fy } = opts;
  /* `fx`/`fy` move the brightest point away from the geometric centre. A glow
     whose hotspot is exactly at the centre of a circle is a halo; the same glow
     with the hotspot pushed off-axis is just light in a room. Use it. */
  const attrs = { cx, cy, r };
  if (fx) attrs.fx = fx;
  if (fy) attrs.fy = fy;
  return paintServer(root, id, "radialGradient", attrs, stops);
}

/* Linear — for sweeps and surface light. */
export function gradient(root, id, stops, opts = {}) {
  const { x1 = 0, y1 = 0, x2 = 1, y2 = 1 } = opts;
  return paintServer(root, id, "linearGradient", { x1, y1, x2, y2 }, stops);
}

/* An orbit of `n` elements around a centre — used by connection, network and
   "information flowing" compositions. Returns the group so the caller can
   animate the whole orbit. */
export function orbit(parent, { n = 6, r = 22, cx = 50, cy = 50 }) {
  const g = group(parent, { cls: "alo-orbit" });
  const nodes = [];
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(ang) * r;
    const y = cy + Math.sin(ang) * r;
    const node = path(g, "seed-dot", {
      cx: 0, cy: 0, r: 1.4, fill: "currentColor",
    });
    node.setAttribute("transform", `translate(${x} ${y})`);
    nodes.push(node);
  }
  return { group: g, nodes };
}

export { form, PRIM, NS };
