/* end-card — the final frame. Mark, one line, handle. Sits calm and holds.
   @alo jobs=close
   @alo best=a logo lockup with a line
   @alo avoid=never as the second scene
   @alo family=brand axis=centre dense=airy motion=settle
   @alo sound=0.25
   */
export default function endCard(host, data, ctx) {
  const { K, gsap } = ctx;
  host.innerHTML = `
    <div class="alo-c-wrap alo-c-end">
      <div class="alo-c-end__bg"></div>
      <div class="alo-safe alo-c-end__safe">
        <div class="alo-c-end__center">
          <img class="alo-c-end__mark" src="../../brand/logo/alomato-mark.png" alt="Alomato">
          <div class="alo-c-end__word">Alomato</div>
          ${(data.line || data.sub) ? `<div class="alo-c-end__line">${K.rich(data.line || data.sub)}</div>` : ""}
          <div class="alo-c-end__rule"></div>
          ${(data.handle || data.cta) ? `<div class="alo-c-end__handle">${K.escape(data.handle || data.cta)}</div>` : ""}
        </div>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const mark = host.querySelector(".alo-c-end__mark");
  gsap.set(mark, { opacity: 0, scale: 0.82, y: 10 });
  tl.to(mark, { opacity: 1, scale: 1, y: 0, duration: 0.85, ease: K.EASE.settle }, 0);
  const word = host.querySelector(".alo-c-end__word");
  gsap.set(word, { opacity: 0, y: 12 });
  tl.to(word, { opacity: 1, y: 0, duration: 0.6, ease: K.EASE.enter }, 0.25);
  const line = host.querySelector(".alo-c-end__line");
  if (line) { gsap.set(line, { opacity: 0, y: 10 }); tl.to(line, { opacity: 1, y: 0, duration: 0.55, ease: K.EASE.enter }, 0.5); }
  const rule = host.querySelector(".alo-c-end__rule");
  gsap.set(rule, { scaleX: 0 });
  tl.to(rule, { scaleX: 1, duration: 0.7, ease: K.EASE.settle }, 0.7);
  const handle = host.querySelector(".alo-c-end__handle");
  if (handle) { gsap.set(handle, { opacity: 0 }); tl.to(handle, { opacity: 1, duration: 0.5 }, 0.9); }
  tl.to({}, { duration: Math.max(0.2, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
