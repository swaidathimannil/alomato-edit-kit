/* mechanism — labeled parts of one system, each part proven by one line.
   @alo jobs=mechanism
   @alo best=labelled parts of one system
   @alo avoid=never as a list of steps
   @alo family=diagram axis=graph dense=medium motion=sequence
   @alo sound=0.30,0.46
   Data-dense but ordered: a grid of 2-4 parts with an index number. */
export default function mechanism(host, data, ctx) {
  const { K, gsap } = ctx;
  const parts = data.parts || [];
  host.innerHTML = `
    <div class="alo-c-wrap alo-c-mech">
      <div class="alo-gridlines" style="opacity:.35"></div>
      <div class="alo-safe alo-c-mech__safe">
        <div class="alo-c-mech__head">
          ${data.eyebrow ? `<div class="alo-eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
          <h2 class="alo-h2">${K.rich(data.title || "")}</h2>
        </div>
        <div class="alo-c-mech__grid" style="--n:${parts.length}">
          ${parts.map((p, i) => `
            <div class="alo-c-mech__part">
              <div class="alo-c-mech__idx">${String(i + 1).padStart(2, "0")}</div>
              <div class="alo-c-mech__ptitle">${K.rich(p.title || "")}</div>
              ${p.note ? `<div class="alo-c-mech__pnote">${K.rich(p.note)}</div>` : ""}
            </div>`).join("")}
        </div>
        ${data.foot ? `<div class="alo-c-mech__foot">${K.rich(data.foot)}</div>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const head = host.querySelector(".alo-c-mech__head");
  gsap.set(head, { opacity: 0, y: 14 });
  tl.to(head, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter }, 0);

  host.querySelectorAll(".alo-c-mech__part").forEach((p, i) => {
    const at = 0.3 + i * 0.16;
    gsap.set(p, { opacity: 0, y: 22 });
    tl.to(p, { opacity: 1, y: 0, duration: 0.55, ease: K.EASE.enter }, at);
    const idx = p.querySelector(".alo-c-mech__idx");
    gsap.set(idx, { scaleX: 0, transformOrigin: "left center" });
    tl.to(idx, { scaleX: 1, duration: 0.5, ease: K.EASE.settle }, at + 0.05);
  });
  const foot = host.querySelector(".alo-c-mech__foot");
  if (foot) { gsap.set(foot, { opacity: 0 }); tl.to(foot, { opacity: 1, duration: 0.5 }, 1.1); }
  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
