/* artsplit — an asymmetric split screen where the two halves are different
   *kinds* of thing: a claim against evidence, a "before" against a "now", a
   number against its consequence.
   @alo jobs=cost|compare|resolution
   @alo best=two states held against each other
   @alo avoid=never for two unrelated ideas
   @alo family=split axis=split dense=medium motion=wipe
   @alo sound=0.5,1.4

   Unlike `compare` (two matched columns, badges) and `versus` (myth struck
   through), this one is composed: one side is type, the other is an object.
   The divider is drawn, not implied, and it moves once.

   data: {
     eyebrow?,
     left:  { kicker?, title, sub?, tone?: "ink" },
     right: { kicker?, value?, title?, items?: [], note? },
     divider?: "vertical" | "diagonal",
     focus?: "left" | "right",      // which side the eye lands on first
     verdict?: "…"                  // a single line across the foot
   } */
export default function artsplit(host, data, ctx) {
  const { K, gsap } = ctx;
  const L = data.left || {};
  const R = data.right || {};
  const focus = data.focus || "left";
  const diag = data.divider === "diagonal";
  const indicL = K.hasMalayalam(`${L.title || ""} ${L.sub || ""}`);
  const indicR = K.hasMalayalam(`${R.title || ""} ${(R.items || []).join(" ")}`);

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-artsplit ${diag ? "alo-c-artsplit--diag" : ""}">
      <div class="alo-wash alo-wash--quiet"></div>
      <div class="alo-c-artsplit__panel alo-c-artsplit__panel--a">
        <div class="alo-c-artsplit__pad">
          ${L.kicker ? `<div class="alo-eyebrow alo-c-artsplit__kick">${K.escape(L.kicker)}</div>` : ""}
          <h2 class="alo-c-artsplit__title ${indicL ? "alo-indic" : ""}">${K.rich(L.title || "")}</h2>
          ${L.sub ? `<p class="alo-c-artsplit__sub ${indicL ? "alo-indic" : ""}">${K.rich(L.sub)}</p>` : ""}
        </div>
      </div>
      <div class="alo-c-artsplit__panel alo-c-artsplit__panel--b">
        <div class="alo-c-artsplit__pad">
          ${R.kicker ? `<div class="alo-eyebrow alo-eyebrow--bare alo-c-artsplit__kick">${K.escape(R.kicker)}</div>` : ""}
          ${R.value != null ? `<div class="alo-c-artsplit__value">${K.escape(R.value)}</div>` : ""}
          ${R.title ? `<div class="alo-c-artsplit__rtitle ${indicR ? "alo-indic" : ""}">${K.rich(R.title)}</div>` : ""}
          ${(R.items || []).length ? `<ul class="alo-c-artsplit__items ${indicR ? "alo-indic" : ""}">
            ${R.items.map((i) => `<li>${K.rich(typeof i === "string" ? i : i.text || "")}</li>`).join("")}
          </ul>` : ""}
          ${R.note ? `<div class="alo-c-artsplit__note">${K.rich(R.note)}</div>` : ""}
        </div>
      </div>
      <div class="alo-c-artsplit__divider" aria-hidden="true"></div>
      ${data.verdict ? `<div class="alo-c-artsplit__verdict">${K.rich(data.verdict)}</div>` : ""}
      ${data.eyebrow ? `<div class="alo-eyebrow alo-c-artsplit__eb">${K.escape(data.eyebrow)}</div>` : ""}
      <div class="alo-grain"></div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const tl = gsap.timeline();
  const pa = q(".alo-c-artsplit__panel--a");
  const pb = q(".alo-c-artsplit__panel--b");

  /* The two halves arrive from opposite sides, but only by a little — 40px, not
     a swoosh across the frame. The divider draws between them, which is the
     moment the comparison becomes visible. */
  gsap.set(pa, { opacity: 0, x: -34 });
  gsap.set(pb, { opacity: 0, x: 34 });
  const first = focus === "left" ? pa : pb;
  const second = focus === "left" ? pb : pa;
  tl.to(first, { opacity: 1, x: 0, duration: 0.72, ease: K.M.ease.out }, 0.05);
  tl.to(second, { opacity: 1, x: 0, duration: 0.72, ease: K.M.ease.out }, 0.22);

  const div = q(".alo-c-artsplit__divider");
  if (div) {
    gsap.set(div, { scaleY: 0, transformOrigin: "top center" });
    tl.to(div, { scaleY: 1, duration: 0.85, ease: K.M.ease.settle }, 0.3);
  }

  const title = q(".alo-c-artsplit__title");
  if (title) {
    K.fitText(title, { maxH: ctx.vertical ? 460 : 300, step: 3, min: 32 });
    tl.add(K.maskReveal(title, 0.24, { per: "line", duration: 0.75, stagger: 0.1 }), 0);
  }

  const items = [...host.querySelectorAll(".alo-c-artsplit__items li")];
  items.forEach((li, i) => {
    gsap.set(li, { opacity: 0, y: 12 });
    tl.to(li, { opacity: 1, y: 0, duration: 0.45, ease: K.M.ease.out }, 0.5 + i * 0.11);
  });

  const val = q(".alo-c-artsplit__value");
  if (val) {
    const m = val.textContent.match(/^(\d+)(.*)$/);
    if (m) {
      const to = +m[1], suffix = m[2] || "";
      val.textContent = "0" + suffix;
      tl.add(K.count(val, to, 0.42, { suffix, duration: 0.85 }), 0);
    } else {
      gsap.set(val, { opacity: 0, y: 10 });
      tl.to(val, { opacity: 1, y: 0, duration: 0.6, ease: K.M.ease.out }, 0.42);
    }
  }

  if (data.verdict) {
    const v = q(".alo-c-artsplit__verdict");
    gsap.set(v, { opacity: 0, y: 10 });
    tl.to(v, { opacity: 1, y: 0, duration: 0.6, ease: K.M.ease.out }, 1.05);
  }
  if (data.eyebrow) {
    const e = q(".alo-c-artsplit__eb");
    gsap.set(e, { opacity: 0 });
    tl.to(e, { opacity: 1, duration: 0.4 }, 0.05);
  }

  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
