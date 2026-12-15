/* timeline — events along a horizontal (or vertical) rail, each with a tick.
   @alo jobs=process|history
   @alo best=events along a rail
   @alo avoid=never fewer than three events
   @alo family=diagram axis=rows dense=medium motion=sequence
   @alo sound=0.45,0.69,0.93
   data: { eyebrow, title, events:[{label,title,note,highlight}], direction } */
export default function timeline(host, data, ctx) {
  const { K, gsap } = ctx;
  const events = data.events || [];
  const vertical = data.direction ? data.direction === "v" : ctx.vertical;

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-tl">
      <div class="alo-gridlines" style="opacity:.4"></div>
      <div class="alo-safe alo-c-tl__safe">
        ${data.eyebrow ? `<div class="alo-eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
        ${data.title ? `<h2 class="alo-h2 alo-c-tl__title">${K.rich(data.title)}</h2>` : ""}
        <div class="alo-c-tl__rail ${vertical ? "is-v" : "is-h"}">
          <div class="alo-c-tl__line"></div>
          ${events.map((e, i) => `
            <div class="alo-c-tl__event ${e.highlight ? "is-hl" : ""}">
              <div class="alo-c-tl__tick"></div>
              <div class="alo-c-tl__content">
                ${e.label ? `<div class="alo-c-tl__label">${K.escape(e.label)}</div>` : ""}
                <div class="alo-c-tl__etitle">${K.rich(e.title || "")}</div>
                ${e.note ? `<div class="alo-c-tl__note">${K.rich(e.note)}</div>` : ""}
              </div>
            </div>`).join("")}
        </div>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const eyebrow = host.querySelector(".alo-eyebrow");
  if (eyebrow) { gsap.set(eyebrow, { opacity: 0, x: -10 }); tl.to(eyebrow, { opacity: 1, x: 0, duration: 0.4 }, 0); }
  const title = host.querySelector(".alo-c-tl__title");
  if (title) { const r = K.revealWords(title, 0.06, { stagger: 0.05 }); if (r) tl.add(r, 0); }

  const line = host.querySelector(".alo-c-tl__line");
  gsap.set(line, vertical ? { scaleY: 0, transformOrigin: "top center" } : { scaleX: 0, transformOrigin: "left center" });
  tl.to(line, vertical ? { scaleY: 1 } : { scaleX: 1 }, { duration: 0.4 + events.length * 0.22, ease: "none" }, 0.35);

  host.querySelectorAll(".alo-c-tl__event").forEach((ev, i) => {
    const at = 0.45 + i * 0.24;
    const tick = ev.querySelector(".alo-c-tl__tick");
    gsap.set(ev, { opacity: 0, y: 12 });
    gsap.set(tick, { scale: 0 });
    tl.to(ev, { opacity: 1, y: 0, duration: 0.4, ease: K.EASE.enter }, at);
    tl.to(tick, { scale: 1, duration: 0.4, ease: "back.out(2)" }, at);
  });

  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
