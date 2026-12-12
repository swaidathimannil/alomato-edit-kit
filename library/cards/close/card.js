/* close — the branded closing. Earned, not asserted: the mark appears here
   because the story has finished, never at the start.
   @alo jobs=close
   @alo best=the final frame
   @alo avoid=never mid-film, never with a CTA button
   @alo family=brand axis=centre dense=airy motion=settle
   @alo sound=0.7,1.4

   Different from `end-card` (a logo lockup) and `cta` (an ask with a button):
   this is the *final frame of a film*. One line that completes the argument,
   the mark, the handle, and a rule that draws. It holds still, because the
   last thing a viewer sees should be at rest.

   data: {
     line: "…",                     // the closing sentence — resolves the hook
     mark?: true,                   // show the logo mark (default true)
     handle?: "@alomato",
     site?: "alomato.com",
     kicker?: "…",
     tone?: "warm" | "ink"
   } */
export default function close(host, data, ctx) {
  const { K, gsap } = ctx;
  const tone = data.tone || "warm";
  const indic = K.hasMalayalam(data.line || "");

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-close alo-c-close--${tone}">
      <div class="alo-wash ${tone === "ink" ? "alo-wash--quiet" : ""}"></div>
      <div class="alo-c-close__ring" aria-hidden="true"></div>
      <div class="alo-safe alo-c-close__safe">
        ${data.mark !== false ? `<div class="alo-c-close__mark">
          <img class="alo-mark-img" src="../../brand/logo/alomato-mark.png" alt="Alomato">
        </div>` : ""}
        <div class="alo-c-close__line ${indic ? "alo-indic" : ""}">${K.rich(data.line || "")}</div>
        <div class="alo-c-close__rule"></div>
        <div class="alo-c-close__meta">
          ${data.handle ? `<span class="alo-c-close__handle">${K.escape(data.handle)}</span>` : ""}
          ${data.site ? `<span class="alo-c-close__site">${K.escape(data.site)}</span>` : ""}
        </div>
        ${data.kicker ? `<div class="alo-c-close__kicker">${K.escape(data.kicker)}</div>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const tl = gsap.timeline();

  const mark = q(".alo-c-close__mark");
  if (mark) {
    gsap.set(mark, { opacity: 0, scale: 0.9 });
    tl.to(mark, { opacity: 1, scale: 1, duration: 0.85, ease: K.M.ease.settle }, 0.1);
  }

  const line = q(".alo-c-close__line");
  K.fitText(line, { maxH: ctx.vertical ? 520 : 320, step: 3, min: 28 });
  tl.add(K.maskReveal(line, 0.28, { per: "line", duration: 0.8, stagger: 0.1 }), 0);

  const rule = q(".alo-c-close__rule");
  gsap.set(rule, { scaleX: 0, transformOrigin: "center center" });
  tl.to(rule, { scaleX: 1, duration: 0.9, ease: K.M.ease.settle }, 0.62);

  const meta = q(".alo-c-close__meta");
  gsap.set(meta, { opacity: 0, y: 8 });
  tl.to(meta, { opacity: 1, y: 0, duration: 0.6, ease: K.M.ease.out }, 0.85);

  if (data.kicker) {
    const k = q(".alo-c-close__kicker");
    gsap.set(k, { opacity: 0 });
    tl.to(k, { opacity: 1, duration: 0.5 }, 1.05);
  }

  /* A single ring, breathing outward at 2% — the only ambient motion in the
     last frame, and it stops. The final image must be at rest. */
  const ring = q(".alo-c-close__ring");
  if (ring) {
    gsap.set(ring, { scale: 0.86, opacity: 0 });
    tl.to(ring, { scale: 1, opacity: 1, duration: 1.6, ease: K.M.ease.settle }, 0.2);
  }

  tl.to({}, { duration: Math.max(0.4, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
