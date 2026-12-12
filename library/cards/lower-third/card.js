/* lower-third — a name/title or a labelled takeaway over footage or a plate.
   @alo jobs=interface|caption
   @alo best=naming something inside a frame
   @alo avoid=never as a full scene
   @alo family=interface axis=left-asym dense=dense motion=slide
   data: { kind:"name"|"note", name, role, text, at } */
export default function lowerThird(host, data, ctx) {
  const { K, gsap } = ctx;
  const isName = (data.kind || "name") === "name";
  host.innerHTML = `
    <div class="alo-c-wrap alo-c-lt">
      <div class="alo-c-lt__anchor">
        <div class="alo-c-lt__bar">
          <span class="alo-c-lt__chip">${K.escape(isName ? (data.kicker || "Alomato") : (data.kicker || "Takeaway"))}</span>
          ${isName
            ? `<div class="alo-c-lt__name">${K.rich(data.name || "")}</div>
               ${data.role ? `<div class="alo-c-lt__role">${K.rich(data.role)}</div>` : ""}`
            : `<div class="alo-c-lt__note">${K.rich(data.text || "")}</div>`}
        </div>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const bar = host.querySelector(".alo-c-lt__bar");
  gsap.set(bar, { x: -40, opacity: 0 });
  tl.to(bar, { x: 0, opacity: 1, duration: 0.55, ease: K.EASE.enter }, 0);
  const chip = host.querySelector(".alo-c-lt__chip");
  gsap.set(chip, { opacity: 0, scale: 0.9 });
  tl.to(chip, { opacity: 1, scale: 1, duration: 0.4, ease: "back.out(1.5)" }, 0.15);
  const detail = host.querySelector(".alo-c-lt__name, .alo-c-lt__note");
  if (detail) { gsap.set(detail, { opacity: 0, y: 8 }); tl.to(detail, { opacity: 1, y: 0, duration: 0.45, ease: K.EASE.enter }, 0.3); }
  const role = host.querySelector(".alo-c-lt__role");
  if (role) { gsap.set(role, { opacity: 0 }); tl.to(role, { opacity: 1, duration: 0.4 }, 0.45); }

  // Default life for a lower third: hold, then leave. Never sits to the cut.
  const life = data.life != null ? data.life : Math.min(ctx.duration, 4.2);
  const exitAt = Math.max(0.9, Math.min(life, ctx.duration) - 0.4);
  gsap.set(host.querySelector(".alo-c-lt__anchor"), { opacity: 1 });
  if (exitAt < ctx.duration - 0.05) {
    tl.to(host.querySelector(".alo-c-lt__anchor"), { opacity: 0, duration: 0.35, ease: K.EASE.exit }, exitAt);
  }
  tl.to({}, { duration: Math.max(0.2, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
