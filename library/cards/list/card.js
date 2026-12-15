/* list — a short set of points, each with a marker that draws in.
   @alo jobs=list|rules
   @alo best=three to five short items
   @alo avoid=never more than five
   @alo family=typography axis=rows dense=medium motion=stagger
   @alo sound=0.34,0.47,0.60
   data: { eyebrow, title, items:[string|{title,note}], columns:1|2, numbered } */
export default function list(host, data, ctx) {
  const { K, gsap } = ctx;
  const items = data.items || [];
  const numbered = !!data.numbered;
  const cols = data.columns || (items.length > 4 ? 2 : 1);

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-list">
      <div class="alo-safe alo-c-list__safe">
        ${data.eyebrow ? `<div class="alo-eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
        ${data.title ? `<h2 class="alo-h2 alo-c-list__title">${K.rich(data.title)}</h2>` : ""}
        <ul class="alo-c-list__items" style="--cols:${cols}">
          ${items.map((it, i) => {
            const t = typeof it === "string" ? it : it.title;
            const note = typeof it === "string" ? "" : it.note;
            return `<li class="alo-c-list__item">
              <span class="alo-c-list__mark">${numbered ? K.escape(String(i + 1).padStart(2, "0")) : ""}</span>
              <span class="alo-c-list__body">
                <span class="alo-c-list__t">${K.rich(t)}</span>
                ${note ? `<span class="alo-c-list__n">${K.rich(note)}</span>` : ""}
              </span>
            </li>`;
          }).join("")}
        </ul>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const eyebrow = host.querySelector(".alo-eyebrow");
  if (eyebrow) { gsap.set(eyebrow, { opacity: 0, x: -10 }); tl.to(eyebrow, { opacity: 1, x: 0, duration: 0.4 }, 0); }
  const title = host.querySelector(".alo-c-list__title");
  if (title) { const r = K.revealWords(title, 0.08, { stagger: 0.05 }); if (r) tl.add(r, 0); }

  const base = title ? 0.34 : 0.1;
  host.querySelectorAll(".alo-c-list__item").forEach((li, i) => {
    const at = base + i * 0.13;
    const mark = li.querySelector(".alo-c-list__mark");
    gsap.set(li, { opacity: 0, y: 14 });
    tl.to(li, { opacity: 1, y: 0, duration: 0.45, ease: K.EASE.enter }, at);
    gsap.set(mark, { scale: 0.5, opacity: 0 });
    tl.to(mark, { scale: 1, opacity: 1, duration: 0.4, ease: "back.out(1.7)" }, at + 0.05);
  });

  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
