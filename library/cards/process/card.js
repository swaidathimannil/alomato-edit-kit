/* process — N ordered steps, connected by a drawn line. How a system works.
   @alo jobs=mechanism|process
   @alo best=four numbered steps
   @alo avoid=never for a sequence with a decision
   @alo family=diagram axis=graph dense=medium motion=sequence
   @alo sound=0.50,1.28
   data: { eyebrow, title, steps:[{n,title,note}], direction:"h"|"v" } */
export default function process(host, data, ctx) {
  const { K, gsap } = ctx;
  const steps = data.steps || [];
  const vertical = data.direction ? data.direction === "v" : ctx.vertical;

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-process">
      <div class="alo-gridlines" style="opacity:.45"></div>
      <div class="alo-safe alo-c-process__safe">
        ${data.eyebrow ? `<div class="alo-eyebrow alo-c-process__eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
        <h2 class="alo-h2 alo-c-process__title">${K.rich(data.title || "")}</h2>
        <div class="alo-c-process__flow ${vertical ? "is-v" : "is-h"}">
          <div class="alo-c-process__line"></div>
          ${steps.map((s, i) => `
            <div class="alo-c-process__step">
              <div class="alo-c-process__bullet"><span>${K.escape(String(s.n != null ? s.n : i + 1).padStart(2, "0"))}</span></div>
              <div class="alo-c-process__text">
                <div class="alo-c-process__stitle">${K.rich(s.title || "")}</div>
                ${s.note ? `<div class="alo-c-process__snote">${K.rich(s.note)}</div>` : ""}
              </div>
            </div>`).join("")}
        </div>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const eyebrow = host.querySelector(".alo-c-process__eyebrow");
  if (eyebrow) { gsap.set(eyebrow, { opacity: 0, x: -10 }); tl.to(eyebrow, { opacity: 1, x: 0, duration: 0.4, ease: K.EASE.enter }, 0); }
  const title = host.querySelector(".alo-c-process__title");
  if (data.title) { const r = K.revealWords(title, 0.1, { stagger: 0.05 }); if (r) tl.add(r, 0); }

  const line = host.querySelector(".alo-c-process__line");
  gsap.set(line, vertical ? { scaleY: 0, transformOrigin: "top center" } : { scaleX: 0, transformOrigin: "left center" });
  tl.to(line, vertical ? { scaleY: 1 } : { scaleX: 1 }, { duration: 0.5 + steps.length * 0.24, ease: "none" }, 0.35);

  host.querySelectorAll(".alo-c-process__step").forEach((step, i) => {
    const at = 0.5 + i * 0.26;
    const bullet = step.querySelector(".alo-c-process__bullet");
    gsap.set(step, { opacity: 0 });
    gsap.set(bullet, { scale: 0.4, opacity: 0 });
    tl.to(step, { opacity: 1, duration: 0.25 }, at);
    tl.to(bullet, { scale: 1, opacity: 1, duration: 0.45, ease: "back.out(1.8)" }, at);
    gsap.set(step.querySelectorAll(".alo-c-process__stitle, .alo-c-process__snote"), { opacity: 0, y: 8 });
    tl.to(step.querySelectorAll(".alo-c-process__stitle, .alo-c-process__snote"),
      { opacity: 1, y: 0, duration: 0.4, ease: K.EASE.enter, stagger: 0.05 }, at + 0.12);
  });

  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
