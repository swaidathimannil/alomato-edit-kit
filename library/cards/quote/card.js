/* quote — a stated principle or a source quote. Calm, typographic, one idea.
   @alo jobs=proof|quiet
   @alo best=a human voice, attributed
   @alo avoid=never without an attribution
   @alo family=typography axis=left-asym dense=airy motion=mask
   data: { text, attribution, role, eyebrow, size:"xl" } */
export default function quote(host, data, ctx) {
  const { K, gsap } = ctx;
  host.innerHTML = `
    <div class="alo-c-wrap alo-c-quote">
      <div class="alo-c-quote__glow"></div>
      <div class="alo-safe alo-c-quote__safe">
        <div class="alo-c-quote__glyph" aria-hidden="true">&ldquo;</div>
        ${data.eyebrow ? `<div class="alo-eyebrow alo-c-quote__eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
        <blockquote class="alo-c-quote__text ${data.size === "xl" ? "is-xl" : ""}">${K.rich(data.text || "")}</blockquote>
        ${data.attribution ? `<div class="alo-c-quote__attr">
            <span class="alo-c-quote__rule"></span>
            <span class="alo-c-quote__name">${K.escape(data.attribution)}</span>
            ${data.role ? `<span class="alo-c-quote__role">${K.escape(data.role)}</span>` : ""}
          </div>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const glyph = host.querySelector(".alo-c-quote__glyph");
  gsap.set(glyph, { opacity: 0, scale: 0.8, y: 20 });
  tl.to(glyph, { opacity: 1, scale: 1, y: 0, duration: 0.7, ease: K.EASE.settle }, 0);

  const eyebrow = host.querySelector(".alo-c-quote__eyebrow");
  if (eyebrow) { gsap.set(eyebrow, { opacity: 0 }); tl.to(eyebrow, { opacity: 1, duration: 0.4 }, 0.1); }

  const text = host.querySelector(".alo-c-quote__text");
  text.style.textWrap = "balance";
  K.fitText(text, { maxH: ctx.vertical ? 900 : 480, step: 3 });
  const rw = K.revealWords(text, 0.2, { stagger: 0.045, duration: 0.6 });
  if (rw) tl.add(rw, 0);

  const attr = host.querySelector(".alo-c-quote__attr");
  if (attr) {
    gsap.set(attr.children, { opacity: 0, y: 10 });
    tl.to(attr.children, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter, stagger: 0.06 }, 0.75);
    const rule = attr.querySelector(".alo-c-quote__rule");
    gsap.set(rule, { scaleX: 0, transformOrigin: "left center" });
    tl.to(rule, { scaleX: 1, duration: 0.6, ease: K.EASE.settle }, 0.75);
  }
  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
