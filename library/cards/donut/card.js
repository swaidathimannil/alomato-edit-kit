/* donut — one proportion, drawn as an arc with the share stated in centre.
   @alo jobs=proof|share
   @alo best=one proportion of a whole
   @alo avoid=never for more than one ring
   @alo family=data axis=centre dense=medium motion=sweep
   @alo sound=0.20
   */
export default function donut(host, data, ctx) {
  const { K, gsap } = ctx;
  const pct = Math.max(0, Math.min(100, +data.percent || 0));
  const R = 210, C = 2 * Math.PI * R;
  host.innerHTML = `
    <div class="alo-c-wrap alo-c-donut">
      <div class="alo-safe alo-c-donut__safe">
        <div class="alo-c-donut__copy">
          ${data.eyebrow ? `<div class="alo-eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
          <h2 class="alo-h2">${K.rich(data.title || "")}</h2>
          ${data.note ? `<p class="alo-body alo-c-donut__note">${K.rich(data.note)}</p>` : ""}
          ${data.source ? `<div class="alo-mono alo-c-donut__src">${K.escape(data.source)}</div>` : ""}
        </div>
        <div class="alo-c-donut__chart">
          <svg viewBox="-250 -250 500 500">
            <circle cx="0" cy="0" r="${R}" fill="none" stroke="rgba(46,13,8,.07)" stroke-width="46"/>
            <circle class="alo-c-donut__arc" cx="0" cy="0" r="${R}" fill="none" stroke="url(#aloDonutGrad)"
              stroke-width="46" stroke-linecap="round" transform="rotate(-90)" />
            <defs><linearGradient id="aloDonutGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#C02028"/><stop offset="100%" stop-color="#8E1218"/>
            </linearGradient></defs>
          </svg>
          <div class="alo-c-donut__center">
            <span class="alo-c-donut__pct">0</span><span class="alo-c-donut__pc">%</span>
            ${data.centerLabel ? `<div class="alo-c-donut__clabel">${K.escape(data.centerLabel)}</div>` : ""}
          </div>
        </div>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const copy = host.querySelector(".alo-c-donut__copy");
  gsap.set(copy, { opacity: 0, y: 14 });
  tl.to(copy, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter }, 0);

  const arc = host.querySelector(".alo-c-donut__arc");
  gsap.set(arc, { strokeDasharray: C, strokeDashoffset: C });
  tl.to(arc, { strokeDashoffset: C * (1 - pct / 100), duration: 1.1, ease: K.EASE.settle }, 0.2);
  const pctNode = host.querySelector(".alo-c-donut__pct");
  tl.add(K.count(pctNode, pct, 0.25, { duration: 1.0 }), 0);
  const pc = host.querySelector(".alo-c-donut__pc");
  gsap.set(pc, { opacity: 0 }); tl.to(pc, { opacity: 1, duration: 0.3 }, 0.25);
  const cl = host.querySelector(".alo-c-donut__clabel");
  if (cl) { gsap.set(cl, { opacity: 0 }); tl.to(cl, { opacity: 1, duration: 0.4 }, 0.9); }
  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
