/* bars — horizontal bar chart. Comparison of magnitudes, honestly labelled.
   @alo jobs=proof|compare
   @alo best=magnitude across categories
   @alo avoid=never for a single value
   @alo family=data axis=rows dense=medium motion=growth
   @alo sound=0.25
   data: { eyebrow, title, unit, max, series:[{label,value,highlight}], source } */
export default function bars(host, data, ctx) {
  const { K, gsap } = ctx;
  const series = data.series || [];
  const max = data.max != null ? data.max : Math.max(...series.map((s) => +s.value || 0), 1);

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-bars">
      <div class="alo-safe alo-c-bars__safe">
        <div class="alo-c-bars__head">
          ${data.eyebrow ? `<div class="alo-eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
          <h2 class="alo-h2">${K.rich(data.title || "")}</h2>
          ${data.unit ? `<div class="alo-label">${K.escape(data.unit)}</div>` : ""}
        </div>
        <div class="alo-c-bars__plot">
          ${series.map((s, i) => `
            <div class="alo-c-bars__row ${s.highlight ? "is-hl" : ""}">
              <div class="alo-c-bars__label">${K.rich(s.label)}</div>
              <div class="alo-c-bars__track">
                <div class="alo-c-bars__fill" style="--w:${Math.max(2, Math.min(100, (+s.value / max) * 100))}%"></div>
                <div class="alo-c-bars__num">${K.escape(String(s.display != null ? s.display : s.value))}${K.escape(data.unitShort || "")}</div>
              </div>
            </div>`).join("")}
        </div>
        ${data.source ? `<div class="alo-c-bars__src alo-mono">${K.escape(data.source)}</div>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const head = host.querySelector(".alo-c-bars__head");
  gsap.set(head, { opacity: 0, y: 14 });
  tl.to(head, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter }, 0);

  host.querySelectorAll(".alo-c-bars__row").forEach((row, i) => {
    const fill = row.querySelector(".alo-c-bars__fill");
    const num = row.querySelector(".alo-c-bars__num");
    const label = row.querySelector(".alo-c-bars__label");
    gsap.set(row, { opacity: 0 });
    gsap.set(label, { x: -10 });
    gsap.set(fill, { scaleX: 0, transformOrigin: "left center" });
    gsap.set(num, { opacity: 0 });
    const at = 0.25 + i * 0.11;
    tl.to(row, { opacity: 1, duration: 0.25 }, at);
    tl.to(label, { x: 0, duration: 0.4, ease: K.EASE.enter }, at);
    tl.to(fill, { scaleX: 1, duration: 0.7, ease: K.EASE.settle }, at + 0.05);
    tl.to(num, { opacity: 1, duration: 0.35 }, at + 0.4);
  });
  const src = host.querySelector(".alo-c-bars__src");
  if (src) { gsap.set(src, { opacity: 0 }); tl.to(src, { opacity: 1, duration: 0.4 }, 0.9); }

  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
