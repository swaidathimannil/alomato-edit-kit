/* cta — the ask. One action, one line of reason, brand present.
   @alo jobs=close
   @alo best=the ask, with an action
   @alo avoid=never before the mechanism is proven
   @alo family=brand axis=centre dense=airy motion=settle
   @alo sound=0.80
   */
export default function cta(host, data, ctx) {
  const { K, gsap } = ctx;
  host.innerHTML = `
    <div class="alo-c-wrap alo-c-cta">
      <div class="alo-c-cta__bg"></div>
      <div class="alo-safe alo-c-cta__safe">
        <div class="alo-c-cta__top">
          <div class="alo-lockup">
            <img class="alo-mark-img" src="../../brand/logo/alomato-mark.png" alt="" style="width:64px">
            <span class="alo-lockup__word">Alomato</span>
          </div>
        </div>
        <div class="alo-c-cta__mid">
          ${data.eyebrow ? `<div class="alo-eyebrow alo-c-cta__eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
          <h2 class="alo-h1 alo-c-cta__head">${K.rich(data.headline || "")}</h2>
          ${data.sub ? `<p class="alo-body alo-c-cta__sub">${K.rich(data.sub)}</p>` : ""}
        </div>
        <div class="alo-c-cta__foot">
          <div class="alo-c-cta__btn">${K.escape(data.action || "Book a free audit")}<span aria-hidden="true">→</span></div>
          ${data.detail ? `<div class="alo-c-cta__detail">${K.rich(data.detail)}</div>` : ""}
        </div>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const lock = host.querySelector(".alo-lockup");
  gsap.set(lock, { opacity: 0, y: -10 });
  tl.to(lock, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter }, 0);

  const eyebrow = host.querySelector(".alo-c-cta__eyebrow");
  if (eyebrow) { gsap.set(eyebrow, { opacity: 0 }); tl.to(eyebrow, { opacity: 1, duration: 0.4 }, 0.15); }
  const head = host.querySelector(".alo-c-cta__head");
  head.style.textWrap = "balance";
  K.fitText(head, { maxH: ctx.vertical ? 620 : 400, step: 3 });
  const rw = K.revealWords(head, 0.2, { stagger: 0.05 });
  if (rw) tl.add(rw, 0);
  const sub = host.querySelector(".alo-c-cta__sub");
  if (sub) { gsap.set(sub, { opacity: 0, y: 14 }); tl.to(sub, { opacity: 1, y: 0, duration: 0.55, ease: K.EASE.enter }, 0.55); }

  const btn = host.querySelector(".alo-c-cta__btn");
  gsap.set(btn, { opacity: 0, y: 18, scale: 0.98 });
  tl.to(btn, { opacity: 1, y: 0, scale: 1, duration: 0.6, ease: "back.out(1.5)" }, 0.8);
  const detail = host.querySelector(".alo-c-cta__detail");
  if (detail) { gsap.set(detail, { opacity: 0 }); tl.to(detail, { opacity: 1, duration: 0.5 }, 1.05); }

  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
