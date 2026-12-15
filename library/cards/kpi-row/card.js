/* kpi-row — 2-4 numbers in a row, each with a label. Receipts, not decoration.
   @alo jobs=proof
   @alo best=three or four numbers together
   @alo avoid=never without a source on every cell
   @alo family=data axis=rows dense=medium motion=counter
   @alo sound=0.25,0.41,0.57
   */
export default function kpiRow(host, data, ctx) {
  const { K, gsap } = ctx;
  const items = data.items || [];
  host.innerHTML = `
    <div class="alo-c-wrap alo-c-kpi">
      <div class="alo-wash alo-wash--quiet"></div>
      <div class="alo-safe alo-c-kpi__safe">
        ${data.eyebrow ? `<div class="alo-eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
        ${data.title ? `<h2 class="alo-h2 alo-c-kpi__title">${K.rich(data.title)}</h2>` : ""}
        <div class="alo-c-kpi__row" style="--n:${items.length}">
          ${items.map((it) => `
            <div class="alo-c-kpi__cell">
              <div class="alo-c-kpi__val"><span class="alo-c-kpi__pre">${K.escape(it.prefix || "")}</span><span class="alo-c-kpi__num" data-to="${K.escape(String(it.value))}">${K.escape(String(it.value))}</span><span class="alo-c-kpi__suf">${K.escape(it.suffix || "")}</span></div>
              <div class="alo-c-kpi__rule"></div>
              <div class="alo-c-kpi__label">${K.rich(it.label || "")}</div>
            </div>`).join("")}
        </div>
        ${data.source ? `<div class="alo-c-kpi__src alo-mono">${K.escape(data.source)}</div>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const eyebrow = host.querySelector(".alo-eyebrow");
  if (eyebrow) { gsap.set(eyebrow, { opacity: 0 }); tl.to(eyebrow, { opacity: 1, duration: .35 }, 0); }
  const title = host.querySelector(".alo-c-kpi__title");
  if (title) { gsap.set(title, { opacity: 0, y: 12 }); tl.to(title, { opacity: 1, y: 0, duration: .5, ease: K.EASE.enter }, .1); }

  host.querySelectorAll(".alo-c-kpi__cell").forEach((cell, i) => {
    const at = 0.25 + i * 0.16;
    gsap.set(cell, { opacity: 0, y: 20 });
    tl.to(cell, { opacity: 1, y: 0, duration: 0.55, ease: K.EASE.enter }, at);
    const num = cell.querySelector(".alo-c-kpi__num");
    const to = parseFloat(String(num.dataset.to).replace(/[^0-9.]/g, ""));
    if (!isNaN(to)) {
      const dec = String(num.dataset.to).includes(".") ? 1 : 0;
      num.textContent = "0";
      tl.add(K.count(num, to, at + 0.15, { decimals: dec, duration: 0.9 }), 0);
    }
    const rule = cell.querySelector(".alo-c-kpi__rule");
    gsap.set(rule, { scaleX: 0, transformOrigin: "left center" });
    tl.to(rule, { scaleX: 1, duration: 0.55, ease: K.EASE.settle }, at + 0.2);
  });
  const src = host.querySelector(".alo-c-kpi__src");
  if (src) { gsap.set(src, { opacity: 0 }); tl.to(src, { opacity: 1, duration: .4 }, 1.0); }
  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
