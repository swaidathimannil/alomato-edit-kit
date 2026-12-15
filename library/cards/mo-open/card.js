/* mo-open — the film begins as a point and becomes a world.
   @alo jobs=hook|opening|statement
   @alo best=a film that wants to announce a system, not a product photo
   @alo avoid=never twice; never as a transition between two other motion scenes
   @alo family=motion axis=radial dense=airy motion=grow composition=radial
   @alo sound=0.4,0.9
   @alo kind=motion

   THE ONE MOVE
   ------------
   A seed dot sits in a dark field. It unfurls into the lens — the Alomato form —
   and the lens opens outward into the composition's first structure while the
   field lifts from ink to warm. The headline arrives last, from inside the
   form, which is the point: the words are part of the world, not pasted on it.

   Everything is one continuous gesture: seed -> lens -> structure -> type. The
   viewer should not be able to point at a frame and say "this is where scene
   one started", which is exactly what a poster cannot do.

   data: { headline, kicker?, sub?, tone?: "dark"|"light" } */

import { svg, path, group, radialGradient, drawOn } from "../../motion/svg.js";
import { enter, assemble, ambient, originFor } from "../../motion/verbs.js";
import { DUR, EASE, STAGGER } from "../../motion/motion-language.js";

export default function moOpen(host, data, ctx) {
  const { gsap, K } = ctx;
  const tone = data.tone || "dark";
  const headline = data.headline || data.title || "";
  const kicker = data.kicker || "";
  const sub = data.sub || "";
  const indic = K && K.hasMalayalam ? K.hasMalayalam(JSON.stringify(data)) : false;

  host.innerHTML = `
    <div class="alo-mo alo-c-open alo-c-open--${tone}" data-comp="${data.composition || ''}" data-tone="${tone}">
      <div class="alo-mo-bg">
        <div class="alo-mo-field alo-c-open__field"></div>
      </div>
      <div class="alo-mo-content">
        <div class="alo-c-open__canvas"></div>
        <div class="alo-c-open__copy alo-mo-copy">
          ${kicker ? `<div class="alo-mo-type alo-mo-type--label alo-c-open__kick">${K.escape(kicker)}</div>` : ""}
          ${headline ? `<h1 class="alo-mo-type alo-mo-type--display alo-c-open__head${indic ? " alo-indic" : ""}">${K.rich(headline)}</h1>` : ""}
          ${sub ? `<p class="alo-mo-type alo-mo-type--body alo-c-open__sub${indic ? " alo-indic" : ""}">${K.rich(sub)}</p>` : ""}
        </div>
      </div>
      <div class="alo-mo-atmosphere">
        <div class="alo-mo-grain"></div>
        <div class="alo-mo-sweep alo-c-open__sweep"></div>
      </div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const canvas = q(".alo-c-open__canvas");
  /* "auto" derives the box from the frame, so the forms stay forms in any aspect. */
  const root = svg(canvas, { viewBox: "auto" });
  /* The box is derived from the frame, so the composition's travel must be too.
     A fixed 54 units was 30% of a 16:9 box and 54% of a portrait one — which
     walked the form straight off the right edge of a vertical film. Travel is
     now a fraction of the box the card was actually given. */
  const boxW = parseFloat(String(root.getAttribute("viewBox")).split(/\s+/)[2]) || 177.78;
  /* The travel is what carries the form off toward the word that follows it.
     On a wide box that is a short step; on a tall/narrow box the same fraction
     would leave the form in the middle of the frame with the composition off
     balance. The fraction is smaller on narrow boxes, and the form is pulled
     back toward centre so it reads as *ending* rather than drifting. */
  const narrow = boxW < 120;
  const travelX = boxW * (narrow ? 0.115 : 0.302);

  /* --- the world the seed grows into ------------------------------------ */
  const world = group(root, { cls: "alo-c-open__world" });
  /* NO HALO.
     There was a glowing perfect circle centred directly behind the seed. That is
     a lightFall: a luminous disc with a form at its centre, which is the oldest
     devotional composition there is. It was invisible to me as "a radial glow"
     and unmistakable to anyone looking at it.

     Light-fall replaces it: a soft, off-centre, UNEVEN wash anchored low-right
     of the form, drifting. Light in a room does not arrange itself into a
     perfect disc around one object — only an aura does. */
  /* The light-fall is a dark-field device: a soft warm wash anchored low-right
     rather than a halo behind the seed. On a light tone it would be a red disc
     over paper, which is exactly the defect the audit measured on mo-kinetic.
     When a style supplies the light, that light is already on the field layer
     and this would double it. */
  const showFall = tone !== "light" && !window.__ALO_DIRECTION__;
  let lightFall = null;
  if (showFall) {
    const glowId = radialGradient(root, "openGlow", [
      [0, "#E8563C", 0.34], [55, "#8E1218", 0.10], [100, "#000000", 0],
    ], { cx: "70%", cy: "74%", r: "78%" });
    lightFall = document.createElementNS("http://www.w3.org/2000/svg", "ellipse");
    lightFall.setAttribute("cx", 72); lightFall.setAttribute("cy", 76);
    lightFall.setAttribute("rx", 46); lightFall.setAttribute("ry", 26);
    lightFall.setAttribute("fill", glowId);
    lightFall.setAttribute("opacity", "0");
  }

  /* The lens sits dead centre and is the only form in the scene at t=0. */
  const lensG = group(world, { cls: "alo-c-open__lens" });
  if (lightFall) lensG.appendChild(lightFall);
  const lens = path(lensG, "seed-dot", { cx: 50, cy: 50, r: 3.2, fill: "var(--alo-red)" });

  /* The form has a second life: the same path, unfilled, as an outline. The
     outline is what turns the solid shape into a *window frame* — the moment
     the world stops being an object and becomes a view onto something. */
  const lensEdge = lens.cloneNode();
  lensEdge.setAttribute("fill", "none");
  lensEdge.setAttribute("stroke", "rgba(240,196,168,.72)");
  lensEdge.setAttribute("stroke-width", "0.34");
  lensEdge.setAttribute("stroke-linejoin", "round");
  lensG.appendChild(lensEdge);

  /* NO CROSS-HAIR.
     These were a full-height vertical rule crossed by a full-width horizontal
     rule, meeting at the centre of the frame. Whatever the intent — "drafting
     scaffolding", "the grid the type sits on" — what is on screen is a cross
     laid over the whole composition, in every beat of the scene.

     Replaced with a single OFFSET ARC: an incomplete sweep at the composition's
     optical centre, off to one side, which cannot be read as a cross, an icon,
     a triptych or a portal. It still does the job the rails did — it gives the
     type a structural baseline and the form a frame — without the reading. */
  const rails = group(world, { cls: "alo-c-open__rails" });
  const railPaths = [
    "M 34 62 Q 46 44 62 46",
    "M 30 82 L 56 82",
  ].map((d) => {
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", d);
    p.setAttribute("stroke", "rgba(251,243,238,.22)");
    p.setAttribute("stroke-width", "0.14");
    p.setAttribute("fill", "none");
    rails.appendChild(p);
    return p;
  });

  const tl = gsap.timeline();

  /* Act 1 (0.0–0.9): the seed. It arrives by growing, not by fading — a fade
     would say "an image appeared", growth says "something began". */
  tl.fromTo(lensG,
    { x: 0, y: 0, scale: 0.2, opacity: 0, rotate: -30, transformOrigin: "50% 50%" },
    { scale: 1, opacity: 1, rotate: 0, duration: DUR.base, ease: EASE.settle }, 0);

  /* A single pulse of light, timed to the seed landing. One is enough. */
  /* A light-fall, not a pulse of radiance. It fades up unevenly and stays
     faint, so it reads as a lit plane rather than as a blessing. */
  if (lightFall) {
    tl.fromTo(lightFall, { opacity: 0 }, { opacity: 0.5, duration: 1.4, ease: "power2.out" }, 0.1);
    tl.to(lightFall, { opacity: 0.16, duration: 2.2, ease: "power1.in" }, 1.4);
  }

  /* Act 2 (0.6–1.8): the seed becomes the lens. This is a real path morph —
     the same 48 vertices travel from a dot to the cut-corner form. */
  tl.to(lens, { attr: { d: pathData("seed-lens") }, duration: 1.05, ease: EASE.glide }, 0.6);
  /* The path morph carries the size change; the group stays near 1. */
  tl.to(lensG, { scale: 1.15, duration: 0.9, ease: EASE.glide }, 0.6);

  /* Act 3 (1.5–3.2): the form becomes a window, and *makes room*.
     -------------------------------------------------------------
     Two things happen at once and they are causally linked: the form opens
     from a solid into a cut-corner frame, and it travels to the right of the
     frame. It moves because the words are about to arrive on the left — the
     composition is negotiated between the two elements rather than each one
     animating into its allotted slot. That relationship is the difference
     between choreography and a pile of entrance tweens.

     The fill gives way and the outline takes over: an outline can enclose a
     composition, a solid can only cover one. */
  tl.to(lens, { attr: { d: pathData("lens-open") }, duration: 0.8, ease: EASE.glide }, 1.32);
  tl.to(lens, { opacity: 0, duration: 0.55, ease: "power2.in" }, 1.38);

  tl.fromTo(lensEdge, { attr: { d: pathData("lens-open") }, opacity: 0 },
    { opacity: 1, duration: 0.55, ease: "power2.out" }, 1.5);
  tl.to(lensEdge, { attr: { d: pathData("lens-cut") }, duration: 1.3, ease: EASE.settle }, 1.95);

  /* The travel. One tween owns x, y and scale for the group — never two tweens
     on the same property of the same element, which is what silently cancels
     the second one. */
  tl.to(lensG, {
    x: travelX, y: -3, scale: 0.82,
    duration: 1.7, ease: EASE.glide, transformOrigin: "50% 50%",
  }, 1.75);

  /* Act 4: the scaffolding draws on, revealing the composition the film will
     live in. Draw-on rather than fade so the structure feels constructed. */
  railPaths.forEach((p, i) => drawOn(gsap, p, { tl, at: 1.25 + i * 0.16, duration: 1.1, ease: "power2.inOut" }));

  /* Act 5 (2.2+): the words arrive from inside the structure. Each line gets
     its own transform-origin at the seed point, so type grows out of the world
     rather than sliding in from off-frame. */
  /* The words arrive while the form is still settling, not after it is over.
     In a 4s scene the old timing (headline at 1.9s, six words at 0.08s
     stagger, 0.85s each) left the last word still moving at 3.1s, so the card
     was never readable at rest for more than a moment. */
  if (kicker) enter(gsap, q(".alo-c-open__kick"), {
    tl, at: 1.35, y: 14, blur: 6, duration: DUR.base, stagger: 0, origin: "seed",
  });
  if (headline) {
    const words = K.splitWords(el(q(".alo-c-open__head")));
    enter(gsap, words, {
      tl, at: 1.5, y: 46, scale: 0.9, blur: 12,
      duration: 0.8, stagger: STAGGER.base, direction: "sequence", origin: "seed",
    });
  }
  if (sub) enter(gsap, q(".alo-c-open__sub"), {
    tl, at: 2.15, y: 18, blur: 7, duration: DUR.base, stagger: 0,
  });

  /* The light sweep: once, after the composition has settled, so the surface
     reads as lit rather than printed. */
  tl.fromTo(q(".alo-c-open__sweep"), { x: "-60%", opacity: 0 },
    { x: "60%", opacity: 1, duration: 1.6, ease: "power2.inOut" }, 2.4);
  tl.to(q(".alo-c-open__sweep"), { opacity: 0, duration: 1.1, ease: "power1.out" }, 3.1);

  /* Ambient: the field breathes for the whole scene so the frame is never
     completely static. Low amplitude — this should be felt, not watched. */
  ambient(gsap, q(".alo-c-open__field"), { tl, at: 0, kind: "breathe", duration: 22 });

  return tl;
}

/* Resolve a form to raw path data without creating an element. */
import { form } from "../../motion/primitives.js";
function pathData(name) { return form(name); }
function el(x) { return x; }

/* -------------------------------------------------------------------------
   THE HANDOFF
   -----------
   Every motion card that does not end the film must declare where its form
   leaves the frame, in frame-box units, so the next card can begin from
   exactly that state. Without this the cut is a cut; with it the cut is a
   continuation, which is the whole difference between a slideshow of good
   shots and a film.

   Exported as data rather than read from the DOM because a headless render
   never guarantees the DOM survives the scene swap.
   ------------------------------------------------------------------------- */
export const moOpen_handoff = {
  form: "lens-cut",
  /* Where the frame sits at the end of the scene. Expressed as a FRACTION of
     the frame box, not in absolute units: the absolute version only described
     a 16:9 frame, and every other aspect inherited a handoff pointing off the
     edge. Multiply by the target box to place it. */
  unit: "fraction",
  cx: 0.585, cy: 0.47, scale: 0.82,
  stroke: "rgba(240,196,168,.72)",
  width: 0.34,
};
