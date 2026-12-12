/* artobject — an object-led scene. Something *made* carries the idea: a phone in
   the dark, a stack of unanswered threads, a clock face, a doorway of light.
   @alo jobs=hook|cost|turn|mechanism
   @alo best=one physical thing carries the beat
   @alo avoid=never with no object that means something
   @alo family=object axis=asymmetric dense=airy motion=layered
   @alo sound=0.5,1.5

   This is the card that stops a faceless film from being a deck of slides: one
   spatial object, composed off-centre, with type set against it rather than
   above it. Depth comes from layers moving at different rates, never from
   filters.

   data: {
     object: "phone" | "clock" | "stack" | "door" | "rings",
     label?, title, sub?,
     value?: "11:47",          // printed on the object where it makes sense
     tone?: "warm" | "ink",
     side?: "left" | "right" | "top",   // where the type sits relative to the object
     objects?: [ { title, meta } ]      // stack variant: the layered tiles
   } */
export default function artobject(host, data, ctx) {
  const { K, gsap } = ctx;
  const kind = data.object || "phone";
  const tone = data.tone || "warm";
  const side = data.side || "right";
  const indic = K.hasMalayalam(`${data.title || ""} ${data.sub || ""}`);

  const objects = () => {
    if (kind === "clock") {
      return `<div class="alo-obj alo-obj--clock">
        <div class="alo-obj__dial"></div>
        <div class="alo-obj__hand alo-obj__hand--h"></div>
        <div class="alo-obj__hand alo-obj__hand--m"></div>
        <div class="alo-obj__pin"></div>
        ${data.value ? `<div class="alo-obj__clockval">${K.escape(data.value)}</div>` : ""}
      </div>`;
    }
    if (kind === "stack") {
      const items = data.objects || [];
      return `<div class="alo-obj alo-obj--stack">
        ${items.map((o, i) => `
          <div class="alo-obj__tile" data-i="${i}" style="--i:${i}">
            <div class="alo-obj__t-t">${K.rich(o.title || "")}</div>
            ${o.meta ? `<div class="alo-obj__t-m">${K.rich(o.meta)}</div>` : ""}
            ${o.state ? `<div class="alo-obj__t-s">${K.escape(o.state)}</div>` : ""}
          </div>`).join("")}
      </div>`;
    }
    if (kind === "door") {
      return `<div class="alo-obj alo-obj--door">
        <div class="alo-obj__slab"></div>
        <div class="alo-obj__light"></div>
      </div>`;
    }
    if (kind === "rings") {
      return `<div class="alo-obj alo-obj--rings">
        <span class="alo-obj__ring" style="--r:0"></span>
        <span class="alo-obj__ring" style="--r:1"></span>
        <span class="alo-obj__ring" style="--r:2"></span>
        <span class="alo-obj__core"></span>
      </div>`;
    }
    // phone (default)
    return `<div class="alo-obj alo-obj--phone">
      <div class="alo-obj__body">
        <div class="alo-obj__notch"></div>
        <div class="alo-obj__screen">
          <div class="alo-obj__time">${K.escape(data.value || "")}</div>
          <div class="alo-obj__threads">
            ${(data.objects || [{ title: "Studio A" }, { title: "Studio B" }, { title: "Studio C" }])
              .map((o, i) => `<div class="alo-obj__thread" data-i="${i}">
                <span class="alo-obj__dot"></span>
                <span class="alo-obj__th-t">${K.rich(o.title || "")}</span>
                <span class="alo-obj__th-m">${K.escape(o.meta || "")}</span>
              </div>`).join("")}
          </div>
          <div class="alo-obj__glow"></div>
        </div>
      </div>
    </div>`;
  };

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-artobj alo-c-artobj--${tone} alo-c-artobj--${side}">
      <div class="alo-wash ${tone === "ink" ? "alo-wash--quiet" : ""}"></div>
      <div class="alo-c-artobj__scene" data-layer="back">
        <div class="alo-c-artobj__glowpatch"></div>
      </div>
      <div class="alo-c-artobj__scene" data-layer="mid">
        ${objects()}
      </div>
      <div class="alo-safe alo-c-artobj__type" data-layer="front">
        ${data.label ? `<div class="alo-eyebrow alo-c-artobj__label">${K.escape(data.label)}</div>` : ""}
        <h2 class="alo-c-artobj__title ${indic ? "alo-indic" : ""}">${K.rich(data.title || "")}</h2>
        ${data.sub ? `<p class="alo-c-artobj__sub ${indic ? "alo-indic" : ""}">${K.rich(data.sub)}</p>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const tl = gsap.timeline();

  /* The object arrives first and furthest — it is the thing the scene is about.
     The type follows. Reversing that order makes the object decoration. */
  const obj = q(".alo-obj");
  if (obj) {
    gsap.set(obj, { opacity: 0, y: 46, scale: 0.965 });
    tl.to(obj, { opacity: 1, y: 0, scale: 1, duration: 1.0, ease: K.M.ease.settle }, 0.04);
  }

  if (kind === "clock") {
    const hh = q(".alo-obj__hand--h"), mm = q(".alo-obj__hand--m");
    // 11:47 → hour hand just before 12, minute hand at 47 minutes (282°).
    gsap.set([hh, mm], { rotate: -90, transformOrigin: "50% 100%" });
    tl.to(hh, { rotate: -90 + 353, duration: 1.5, ease: K.M.ease.settle }, 0.2);
    tl.to(mm, { rotate: -90 + 282, duration: 1.7, ease: K.M.ease.settle }, 0.2);
    const cv = q(".alo-obj__clockval");
    if (cv) { gsap.set(cv, { opacity: 0 }); tl.to(cv, { opacity: 1, duration: 0.5 }, 1.5); }
  }

  if (kind === "phone") {
    const threads = [...host.querySelectorAll(".alo-obj__thread")];
    threads.forEach((t, i) => {
      gsap.set(t, { opacity: 0, x: -12 });
      tl.to(t, { opacity: 1, x: 0, duration: 0.45, ease: K.M.ease.out }, 0.55 + i * 0.24);
    });
    const glow = q(".alo-obj__glow");
    if (glow) tl.fromTo(glow, { opacity: 0.05 }, { opacity: 0.22, duration: 1.6, ease: K.M.ease.soft }, 0.4);
  }

  if (kind === "stack") {
    const tiles = [...host.querySelectorAll(".alo-obj__tile")];
    // Layered: each tile sits lower and further back, so the stack has depth.
    tiles.forEach((t, i) => {
      gsap.set(t, { opacity: 0, y: 26 + i * 8, rotate: (i - 1) * 1.4, scale: 1 - i * 0.03 });
      tl.to(t, { opacity: 1, y: 0, rotate: (i - 1) * 1.4, scale: 1 - i * 0.03,
        duration: 0.7, ease: K.M.ease.out }, 0.35 + i * 0.16);
    });
  }

  if (kind === "door") {
    const light = q(".alo-obj__light");
    if (light) tl.fromTo(light, { scaleY: 0.1, opacity: 0 }, { scaleY: 1, opacity: 1, duration: 1.3, ease: K.M.ease.settle }, 0.35);
  }

  if (kind === "rings") {
    const rings = [...host.querySelectorAll(".alo-obj__ring")];
    rings.forEach((r, i) => {
      gsap.set(r, { scale: 0.5, opacity: 0 });
      tl.to(r, { scale: 1, opacity: 1, duration: 1.0, ease: K.M.ease.settle }, 0.2 + i * 0.18);
    });
  }

  /* Parallax across the three layers, driven by the scene clock. */
  const layers = [...host.querySelectorAll("[data-layer]")];
  if (layers.length > 1 && ctx.duration > 1.6) {
    tl.add(K.parallax(layers.reverse(), ctx.duration, { distance: 26, axis: side === "top" ? "x" : "y" }), 0);
  }

  const title = q(".alo-c-artobj__title");
  if (title) {
    K.fitText(title, { maxH: ctx.vertical ? 420 : 260, step: 3, min: 30 });
    tl.add(K.maskReveal(title, 0.4, { per: "line", duration: 0.8, stagger: 0.1 }), 0);
  }
  if (data.sub) {
    const s = q(".alo-c-artobj__sub");
    gsap.set(s, { opacity: 0, y: 12 });
    tl.to(s, { opacity: 1, y: 0, duration: 0.6, ease: K.M.ease.out }, 0.72);
  }
  if (data.label) {
    const l = q(".alo-c-artobj__label");
    gsap.set(l, { opacity: 0 });
    tl.to(l, { opacity: 1, duration: 0.45 }, 0.32);
  }

  tl.to({}, { duration: Math.max(0.35, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
