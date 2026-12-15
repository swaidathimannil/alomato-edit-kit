/* statement — one sentence, full frame. The workhorse for narration beats
   @alo jobs=turn|reframe|quiet
   @alo best=one sentence with air around it
   @alo avoid=never with two claims
   @alo family=typography axis=left-asym dense=airy motion=mask
   that need emphasis but nothing more than type. */
export default function statement(host, data, ctx) {
  const { K, gsap } = ctx;
  const tone = data.tone || "warm"; // warm | surface | ink
  host.innerHTML = `
    <div class="alo-c-wrap alo-c-statement is-${tone}">
      <div class="alo-wash ${tone === "ink" ? "alo-c-statement__wash-dark" : "alo-wash--quiet"}"></div>
      <div class="alo-safe alo-c-statement__safe">
        ${data.eyebrow ? `<div class="alo-eyebrow alo-c-statement__eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
        <h2 class="alo-c-statement__text">${K.rich(data.text || data.headline || "")}</h2>
        ${data.sub ? `<p class="alo-body alo-c-statement__sub">${K.rich(data.sub)}</p>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const eyebrow = host.querySelector(".alo-c-statement__eyebrow");
  if (eyebrow) { gsap.set(eyebrow, { opacity: 0, x: -10 }); tl.to(eyebrow, { opacity: 1, x: 0, duration: .4, ease: K.EASE.enter }, 0); }
  const text = host.querySelector(".alo-c-statement__text");
  text.style.textWrap = "balance";
  K.fitText(text, { maxH: ctx.vertical ? 980 : 520, step: 3 });
  const rw = K.revealWords(text, 0.1, { stagger: data.pace === "slow" ? 0.09 : 0.05, duration: 0.65 });
  if (rw) tl.add(rw, 0);
  const sub = host.querySelector(".alo-c-statement__sub");
  if (sub) { gsap.set(sub, { opacity: 0, y: 12 }); tl.to(sub, { opacity: 1, y: 0, duration: .5, ease: K.EASE.enter }, 0.55); }
  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
