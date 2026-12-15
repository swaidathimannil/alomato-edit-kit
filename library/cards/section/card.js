/* section — a chapter divider. Number, title, one-line promise.
   @alo jobs=section
   @alo best=a numbered part of an argument
   @alo avoid=never as the opening
   @alo family=typography axis=left-asym dense=airy motion=mask
   */
export default function section(host, data, ctx) {
  const { K, gsap } = ctx;
  host.innerHTML = `
    <div class="alo-c-wrap alo-c-section">
      <div class="alo-c-section__band"></div>
      <div class="alo-gridlines" style="opacity:.35"></div>
      <div class="alo-safe alo-c-section__safe">
        <div class="alo-c-section__num">${K.escape(data.number != null ? String(data.number).padStart(2, "0") : "")}</div>
        <div class="alo-c-section__copy">
          ${data.label ? `<div class="alo-eyebrow">${K.escape(data.label)}</div>` : ""}
          <h2 class="alo-h1 alo-c-section__title">${K.rich(data.title || "")}</h2>
          ${data.sub ? `<p class="alo-body alo-c-section__sub">${K.rich(data.sub)}</p>` : ""}
        </div>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const band = host.querySelector(".alo-c-section__band");
  gsap.set(band, { scaleY: 0, transformOrigin: "top center" });
  tl.to(band, { scaleY: 1, duration: 0.7, ease: K.EASE.settle }, 0);

  const num = host.querySelector(".alo-c-section__num");
  gsap.set(num, { opacity: 0, x: -30 });
  tl.to(num, { opacity: 1, x: 0, duration: 0.6, ease: K.EASE.settle }, 0.1);

  const label = host.querySelector(".alo-eyebrow");
  if (label) { gsap.set(label, { opacity: 0 }); tl.to(label, { opacity: 1, duration: 0.4 }, 0.25); }
  const title = host.querySelector(".alo-c-section__title");
  title.style.textWrap = "balance";
  K.fitText(title, { maxH: ctx.vertical ? 560 : 320, step: 3 });
  const rw = K.revealWords(title, 0.3, { stagger: 0.055, duration: 0.6 });
  if (rw) tl.add(rw, 0);
  const sub = host.querySelector(".alo-c-section__sub");
  if (sub) { gsap.set(sub, { opacity: 0, y: 12 }); tl.to(sub, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter }, 0.7); }
  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
