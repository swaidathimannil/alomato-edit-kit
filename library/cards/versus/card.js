/* versus — myth vs reality. Two stacked claims, the second one corrected.
   @alo jobs=cost|compare
   @alo best=a myth struck through
   @alo avoid=never for a list of three
   @alo family=split axis=rows dense=airy motion=strike
   @alo sound=0.60,0.72
   */
export default function versus(host, data, ctx) {
  const { K, gsap } = ctx;
  host.innerHTML = `
    <div class="alo-c-wrap alo-c-versus">
      <div class="alo-safe alo-c-versus__safe">
        ${data.eyebrow ? `<div class="alo-eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
        <div class="alo-c-versus__stack">
          <div class="alo-c-versus__row is-myth">
            <div class="alo-c-versus__tag">${K.escape(data.mythLabel || "The assumption")}</div>
            <div class="alo-c-versus__text">${K.rich(data.myth || "")}</div>
          </div>
          <div class="alo-c-versus__divider"><span></span></div>
          <div class="alo-c-versus__row is-reality">
            <div class="alo-c-versus__tag">${K.escape(data.realityLabel || "What actually happens")}</div>
            <div class="alo-c-versus__text">${K.rich(data.reality || "")}</div>
          </div>
        </div>
        ${data.takeaway ? `<div class="alo-c-versus__take">${K.rich(data.takeaway)}</div>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const eyebrow = host.querySelector(".alo-eyebrow");
  if (eyebrow) { gsap.set(eyebrow, { opacity: 0 }); tl.to(eyebrow, { opacity: 1, duration: .4 }, 0); }

  host.querySelectorAll(".alo-c-versus__text").forEach((n) => { n.style.textWrap = "balance"; });
  const myth = host.querySelector(".is-myth");
  gsap.set(myth, { opacity: 0, y: 16 });
  tl.to(myth, { opacity: 1, y: 0, duration: 0.55, ease: K.EASE.enter }, 0.1);
  const strike = host.querySelector(".alo-c-versus__divider span");
  gsap.set(strike, { scaleX: 0, transformOrigin: "left center" });
  tl.to(strike, { scaleX: 1, duration: 0.5, ease: K.EASE.exit }, 0.6);

  const reality = host.querySelector(".is-reality");
  gsap.set(reality, { opacity: 0, y: 18 });
  tl.to(reality, { opacity: 1, y: 0, duration: 0.6, ease: K.EASE.enter }, 0.72);
  const rw = K.revealWords(host.querySelector(".is-reality .alo-c-versus__text"), 0.85, { stagger: 0.045 });
  if (rw) tl.add(rw, 0);

  const take = host.querySelector(".alo-c-versus__take");
  if (take) { gsap.set(take, { opacity: 0, y: 12 }); tl.to(take, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter }, 1.3); }
  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
