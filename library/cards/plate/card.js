/* plate — a quiet, picture-free beat that is allowed to exist on purpose.
   @alo jobs=transition|breath|chapter
   @alo best=one line, held, with nothing else in the frame
   @alo avoid=never more than one in a short film; never as a scene you forgot to fill
   @alo family=typography axis=centre-ish dense=airy motion=hold
   @alo sound=0|0.8

   A film needs places to breathe. Without one, a run of photographs becomes a
   slideshow with a pace problem — every cut the same weight. This card is the
   opposite of the `shot` card: no media, no decoration, one line, and it
   arrives and stays.

   It is deliberately NOT a "graphic scene" in the poster sense. One per film,
   used at the point where the argument needs silence, and a plan cannot be
   built out of them because the footage floor will fail.

   data: { line, kicker?, align?: "left"|"centre", tone?: "light"|"dark" } */
export default function plate(host, data, ctx) {
  const { K, gsap } = ctx;
  const line = data.line || data.title || "";
  const kicker = data.kicker || "";
  const align = data.align || "left";
  const tone = data.tone || "light";
  const indic = K.hasMalayalam ? K.hasMalayalam(JSON.stringify(data)) : false;

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-plate alo-c-plate--${align} alo-c-plate--${tone}">
      <div class="alo-c-plate__rule"></div>
      ${kicker ? `<div class="alo-eyebrow alo-c-plate__kick">${K.escape(kicker)}</div>` : ""}
      <p class="alo-c-plate__line${indic ? " alo-indic" : ""}">${K.rich(line)}</p>
    </div>`;

  const tl = gsap.timeline();
  tl.fromTo(host.querySelector(".alo-c-plate__rule"),
    { scaleX: 0, opacity: 0 },
    { scaleX: 1, opacity: 1, duration: 0.9, ease: K.EASE.enter,
      transformOrigin: align === "centre" ? "50% 50%" : "0% 50%" }, 0);
  if (kicker) tl.fromTo(host.querySelector(".alo-c-plate__kick"),
    { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter }, 0.3);
  K.revealLines(host.querySelector(".alo-c-plate__line"), 0.45, { duration: 0.9 });
  return tl;
}
