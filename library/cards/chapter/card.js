/* chapter — a mid-film beat marker. Larger than a section, sparser than a stat.
   @alo jobs=turn|section
   @alo best=a change of register
   @alo avoid=never more than twice a minute
   @alo family=typography axis=left-asym dense=airy motion=mask
   data: { index, total, label, title } */
export default function chapter(host, data, ctx) {
  const { K, gsap } = ctx;
  const idx = data.index != null ? +data.index : 1;
  const total = data.total != null ? +data.total : null;
  host.innerHTML = `
    <div class="alo-c-wrap alo-c-chapter">
      <div class="alo-c-chapter__bg"></div>
      <div class="alo-safe alo-c-chapter__safe">
        <div class="alo-c-chapter__meta">
          <span class="alo-c-chapter__idx">${K.escape(String(idx).padStart(2, "0"))}</span>
          ${total ? `<span class="alo-c-chapter__of">/ ${K.escape(String(total).padStart(2, "0"))}</span>` : ""}
          ${data.label ? `<span class="alo-c-chapter__label">${K.escape(data.label)}</span>` : ""}
        </div>
        <h2 class="alo-c-chapter__title">${K.rich(data.title || "")}</h2>
        <div class="alo-c-chapter__ticks">
          ${Array.from({ length: total || 3 }, (_, i) => `<i class="${i < idx ? "is-done" : ""}"></i>`).join("")}
        </div>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const meta = host.querySelector(".alo-c-chapter__meta");
  gsap.set(meta.children, { opacity: 0, y: 10 });
  tl.to(meta.children, { opacity: 1, y: 0, duration: 0.45, ease: K.EASE.enter, stagger: 0.07 }, 0);
  const title = host.querySelector(".alo-c-chapter__title");
  title.style.textWrap = "balance";
  K.fitText(title, { maxH: ctx.vertical ? 900 : 500, step: 3 });
  const rw = K.revealWords(title, 0.2, { stagger: 0.06, duration: 0.7 });
  if (rw) tl.add(rw, 0);
  const ticks = host.querySelectorAll(".alo-c-chapter__ticks i");
  gsap.set(ticks, { scaleX: 0, transformOrigin: "left center" });
  tl.to(ticks, { scaleX: 1, duration: 0.45, ease: K.EASE.settle, stagger: 0.06 }, 0.75);
  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
