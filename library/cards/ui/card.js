/* ui — a product or interface simulation in an Alomato-framed window.
   @alo jobs=proof|mechanism
   @alo best=an inbox or list working
   @alo avoid=never as the only interface card in a film
   @alo family=interface axis=right dense=medium motion=sequence
   @alo sound=0.55,0.69,1.25
   data: { eyebrow, title, app:{name, rows:[{icon,title,meta,state}]}, callout, side:"right" } */
export default function ui(host, data, ctx) {
  const { K, gsap } = ctx;
  const app = data.app || { name: "Inbox", rows: [] };
  const rows = app.rows || [];

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-ui">
      <div class="alo-wash alo-wash--quiet"></div>
      <div class="alo-safe alo-c-ui__safe">
        <div class="alo-c-ui__copy">
          ${data.eyebrow ? `<div class="alo-eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
          <h2 class="alo-h2">${K.rich(data.title || "")}</h2>
          ${data.callout ? `<div class="alo-c-ui__callout">${K.rich(data.callout)}</div>` : ""}
        </div>
        <div class="alo-c-ui__window">
          <div class="alo-c-ui__chrome">
            <span class="alo-c-ui__dot"></span><span class="alo-c-ui__dot"></span><span class="alo-c-ui__dot"></span>
            <span class="alo-c-ui__appname">${K.escape(app.name)}</span>
            <span class="alo-c-ui__live"><i></i>live</span>
          </div>
          <div class="alo-c-ui__rows">
            ${rows.map((r, i) => `
              <div class="alo-c-ui__row" data-i="${i}">
                <div class="alo-c-ui__avatar">${K.escape((r.icon || r.title || "?").trim().charAt(0).toUpperCase())}</div>
                <div class="alo-c-ui__rtext">
                  <div class="alo-c-ui__rtitle">${K.rich(r.title || "")}</div>
                  ${r.meta ? `<div class="alo-c-ui__rmeta">${K.rich(r.meta)}</div>` : ""}
                </div>
                ${r.state ? `<div class="alo-c-ui__state">${K.escape(r.state)}</div>` : ""}
              </div>`).join("")}
          </div>
          <div class="alo-c-ui__scanner"></div>
        </div>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const copy = host.querySelector(".alo-c-ui__copy");
  gsap.set(copy, { opacity: 0, y: 16 });
  tl.to(copy, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter }, 0);

  const win = host.querySelector(".alo-c-ui__window");
  gsap.set(win, { opacity: 0, y: 42, scale: 0.985 });
  tl.to(win, { opacity: 1, y: 0, scale: 1, duration: 0.7, ease: K.EASE.settle }, 0.2);

  const rowsEls = host.querySelectorAll(".alo-c-ui__row");
  rowsEls.forEach((r, i) => {
    gsap.set(r, { opacity: 0, x: -14 });
    tl.to(r, { opacity: 1, x: 0, duration: 0.4, ease: K.EASE.enter }, 0.55 + i * 0.14);
  });
  // A state badge "resolving" is the proof beat: the last row changes.
  const lastState = rowsEls[rowsEls.length - 1]?.querySelector(".alo-c-ui__state");
  if (lastState && data.resolveTo) {
    tl.call(() => { lastState.textContent = data.resolveTo; lastState.classList.add("is-done"); },
      null, 0.55 + rows.length * 0.14 + 0.3);
  }
  const scanner = host.querySelector(".alo-c-ui__scanner");
  gsap.set(scanner, { opacity: 0.9, y: 0 });
  tl.to(scanner, { opacity: 0, y: () => host.querySelector(".alo-c-ui__rows").offsetHeight,
    duration: 1.0, ease: "power1.inOut" }, 0.5);

  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
