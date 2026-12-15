/* stat — one number, stated plainly. The most-used card in explainers.
   @alo jobs=proof|cost
   @alo best=one number, sourced
   @alo avoid=never without a source
   @alo family=data axis=left-asym dense=medium motion=counter
   @alo sound=0.25
   data: { label, value, prefix, suffix, note, source, decimals, color } */
export default function stat(host, data, ctx) {
  const { K, gsap } = ctx;
  const value = data.value != null ? data.value : data.stat;
  const numeric = value != null && String(value).replace(/[^0-9.]/g, "") !== "";
  const color = data.color === "red" ? "alo-red" : data.color === "gold" ? "" : "";

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-stat">
      <div class="alo-wash alo-wash--quiet"></div>
      <div class="alo-safe alo-c-stat__safe">
        <div class="alo-c-stat__top">
          ${data.label ? `<div class="alo-eyebrow">${K.escape(data.label)}</div>` : ""}
          <div class="alo-c-sig"><img src="../../brand/logo/alomato-mark.png" alt=""><span>Alomato</span></div>
        </div>
        <div class="alo-c-stat__body">
          <div class="alo-stat alo-c-stat__num ${color}" ${data.color === "grad" ? 'style="background:var(--alo-grad-brand);-webkit-background-clip:text;-webkit-text-fill-color:transparent"' : ""}>${
            numeric ? `<span class="alo-c-stat__pre">${K.escape(data.prefix || "")}</span><span class="alo-c-stat__val">0</span><span class="alo-c-stat__suf">${K.escape(data.suffix || "")}</span>`
            : K.escape(value)
          }</div>
          ${data.note ? `<p class="alo-h3 alo-c-stat__note">${K.rich(data.note)}</p>` : ""}
        </div>
        <div class="alo-c-stat__foot">
          <div class="alo-c-stat__rule"></div>
          ${data.source ? `<div class="alo-c-mono alo-c-stat__src">${K.escape(data.source)}</div>` : ""}
        </div>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const top = host.querySelector(".alo-c-stat__top");
  gsap.set(top, { opacity: 0 });
  tl.to(top, { opacity: 1, duration: 0.4, ease: K.EASE.enter }, 0);

  const num = host.querySelector(".alo-c-stat__num");
  // Only shrink when the copy is genuinely long (e.g. "₹1.5 lakh"); a short
  // numeral must keep the full display size — that is the whole point of it.
  if (String(value).length > 6) K.fitText(num, { maxH: ctx.vertical ? 420 : 340, step: 4 });
  gsap.set(num, { opacity: 0, y: 20, scale: 0.97 });
  tl.to(num, { opacity: 1, y: 0, scale: 1, duration: 0.6, ease: K.EASE.enter }, 0.1);

  if (numeric) {
    const valNode = host.querySelector(".alo-c-stat__val");
    const raw = String(value).replace(/,/g, "");
    const target = parseFloat(raw);
    if (!isNaN(target)) tl.add(K.count(valNode, target, 0.25, {
      decimals: data.decimals || 0, duration: 1.0,
    }), 0);
  }

  const note = host.querySelector(".alo-c-stat__note");
  if (note) {
    gsap.set(note, { opacity: 0, y: 14 });
    tl.to(note, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter }, 0.5);
  }
  const rule = host.querySelector(".alo-c-stat__rule");
  gsap.set(rule, { scaleX: 0, transformOrigin: "left center" });
  tl.to(rule, { scaleX: 1, duration: 0.6, ease: K.EASE.settle }, 0.6);
  const src = host.querySelector(".alo-c-stat__src");
  if (src) { gsap.set(src, { opacity: 0 }); tl.to(src, { opacity: 1, duration: 0.4 }, 0.8); }

  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
