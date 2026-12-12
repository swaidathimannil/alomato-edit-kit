/* compare — two states side by side (problem → solution).
   @alo jobs=compare|cost
   @alo best=matched before/after columns
   @alo avoid=never with asymmetric content
   @alo family=split axis=split dense=medium motion=stagger
   @alo sound=0.15,0.35,1.05
   data: { left:{label,title,note,tone}, right:{label,title,note,tone}, verdict } */
export default function compare(host, data, ctx) {
  const { K, gsap } = ctx;
  const L = data.left || {};
  const R = data.right || {};

  const side = (s, cls) => `
    <div class="alo-c-compare__side ${cls}">
      <div class="alo-c-compare__tag">${K.escape(s.label || "")}</div>
      <div class="alo-c-compare__title">${K.rich(s.title || "")}</div>
      ${s.note ? `<div class="alo-c-compare__note">${K.rich(s.note)}</div>` : ""}
      ${s.items ? `<ul class="alo-c-compare__items">${s.items.map((i) => `<li>${K.rich(i)}</li>`).join("")}</ul>` : ""}
    </div>`;

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-compare">
      <div class="alo-safe alo-c-compare__safe">
        <div class="alo-eyebrow alo-c-compare__eyebrow">${K.escape(data.eyebrow || "Before / After")}</div>
        <div class="alo-c-compare__grid">
          ${side(L, "is-before")}
          <div class="alo-c-compare__arrow" aria-hidden="true">
            <svg viewBox="0 0 64 64" fill="none"><path d="M8 32h40M36 18l14 14-14 14" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </div>
          ${side(R, "is-after")}
        </div>
        ${data.verdict ? `<div class="alo-c-compare__verdict">${K.rich(data.verdict)}</div>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const eyebrow = host.querySelector(".alo-c-compare__eyebrow");
  gsap.set(eyebrow, { opacity: 0, x: -10 });
  tl.to(eyebrow, { opacity: 1, x: 0, duration: 0.4, ease: K.EASE.enter }, 0);

  const before = host.querySelector(".is-before");
  const after = host.querySelector(".is-after");
  const arrow = host.querySelector(".alo-c-compare__arrow");

  host.querySelectorAll(".alo-c-compare__title").forEach((t) => K.fitText(t, { maxH: 260, step: 2 }));

  gsap.set(before, { opacity: 0, x: -28 });
  tl.to(before, { opacity: 1, x: 0, duration: 0.6, ease: K.EASE.enter }, 0.15);
  gsap.set(after, { opacity: 0, x: 28 });
  tl.to(after, { opacity: 1, x: 0, duration: 0.6, ease: K.EASE.enter }, 0.35);
  gsap.set(arrow, { opacity: 0, scale: 0.7 });
  tl.to(arrow, { opacity: 1, scale: 1, duration: 0.45, ease: "back.out(1.6)" }, 0.6);

  // Items arrive after their side lands — reads as evidence, not decoration.
  host.querySelectorAll(".is-before li").forEach((li, i) => {
    gsap.set(li, { opacity: 0, y: 10 });
    tl.to(li, { opacity: 1, y: 0, duration: 0.35, ease: K.EASE.enter }, 0.55 + i * 0.08);
  });
  host.querySelectorAll(".is-after li").forEach((li, i) => {
    gsap.set(li, { opacity: 0, y: 10 });
    tl.to(li, { opacity: 1, y: 0, duration: 0.35, ease: K.EASE.enter }, 0.8 + i * 0.08);
  });

  const verdict = host.querySelector(".alo-c-compare__verdict");
  if (verdict) {
    gsap.set(verdict, { opacity: 0, y: 16 });
    tl.to(verdict, { opacity: 1, y: 0, duration: 0.55, ease: K.EASE.enter }, 1.05);
  }
  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
