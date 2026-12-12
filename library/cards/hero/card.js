/* hero — the opening frame. Eyebrow, one big claim, one supporting line.
   @alo jobs=hook|statement
   @alo best=a claim with a supporting line
   @alo avoid=never twice in one film
   @alo family=typography axis=left-asym dense=airy motion=mask
   @alo sound=0.55,1.35
   Built to be legible on mute and to carry the first 0.5s of a short. */
export default function hero(host, data, ctx) {
  const { K, gsap } = ctx;
  const eyebrow = data.eyebrow || "";
  const headline = data.headline || data.title || "";
  /* Indic scripts carry descenders below the baseline and vowel signs above
     it; at display size on a 9:16 frame the last line can drop out of the safe
     area. Detecting the script here (not just styling it) lets the CSS shrink
     the display step when it has to. */
  const indic = K.hasMalayalam ? K.hasMalayalam(JSON.stringify(data)) : false;
  const sub = data.sub || "";
  const kicker = data.kicker || "";

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-hero">
      <div class="alo-wash"></div>
      <div class="alo-gridlines" style="--alo-grid:140px; opacity:.6"></div>
      <div class="alo-c-hero__motif" aria-hidden="true">
        <span class="alo-c-hero__ring"></span>
        <span class="alo-c-hero__ring alo-c-hero__ring--2"></span>
      </div>
      <div class="alo-safe alo-c-hero__safe">
        ${eyebrow ? `<div class="alo-eyebrow alo-c-hero__eyebrow">${K.escape(eyebrow)}</div>` : ""}
        <h1 class="alo-display alo-c-hero__head${indic ? " alo-indic" : ""}">${K.rich(headline)}</h1>
        ${sub ? `<p class="alo-body alo-c-hero__sub${indic ? " alo-indic" : ""}">${K.rich(sub)}</p>` : ""}
        <div class="alo-c-hero__rule"></div>
        ${kicker ? `<div class="alo-c-hero__kick">${K.escape(kicker)}</div>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const tl = gsap.timeline();
  const wrap = q(".alo-c-hero__safe");

  // Logo mark: sits top-left, scaled in like a stamp.
  if (data.mark !== false) {
    const mark = document.createElement("div");
    mark.className = "alo-c-hero__mark";
    mark.innerHTML = `<img class="alo-mark-img" src="../../brand/logo/alomato-mark.png" alt=""><span>Alomato</span>`;
    wrap.prepend(mark);
    gsap.set(mark, { opacity: 0, y: -8 });
    tl.to(mark, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter }, 0);
  }

  if (eyebrow) {
    const e = q(".alo-c-hero__eyebrow");
    gsap.set(e, { opacity: 0, x: -12 });
    tl.to(e, { opacity: 1, x: 0, duration: 0.45, ease: K.EASE.enter }, 0.12);
  }

  const head = q(".alo-c-hero__head");
  head.style.textWrap = "balance";
  K.fitText(head, { maxH: ctx.vertical ? 760 : 420, step: 3 });
  const rw = K.revealWords(head, 0.26, { stagger: 0.055, duration: 0.7 });
  if (rw) tl.add(rw, 0);

  if (sub) {
    const s = q(".alo-c-hero__sub");
    K.fitText(s, { maxH: 320, step: 2 });
    gsap.set(s, { opacity: 0, y: 18 });
    tl.to(s, { opacity: 1, y: 0, duration: 0.6, ease: K.EASE.enter }, 0.55);
  }
  const rule = q(".alo-c-hero__rule");
  gsap.set(rule, { scaleX: 0 });
  tl.to(rule, { scaleX: 1, duration: 0.8, ease: K.EASE.settle }, 0.75);
  if (kicker) {
    const k = q(".alo-c-hero__kick");
    gsap.set(k, { opacity: 0 });
    tl.to(k, { opacity: 1, duration: 0.5, ease: K.EASE.enter }, 0.95);
  }

  // Hold the hero a beat longer than the copy needs — the eye needs to land.
  tl.to({}, { duration: Math.max(0.5, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
