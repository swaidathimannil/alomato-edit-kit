/* artlist — an editorial list. Rows across the full measure with a hairline
   between them, numerals or marks in the margin.
   @alo jobs=list|manifest|close
   @alo best=a ledger of removals or rules
   @alo avoid=never more than five rows
   @alo family=typography axis=rows dense=medium motion=stagger
   @alo sound=0.5,1.0,1.5

   `list` is a checked list of items; `artlist` is a *ledger* — the rows are
   the composition, each one a line of argument, numbered like a document.
   Use it for "what we stopped doing", "three things that must be true", a
   manifest.

   data: {
     label?, title?,
     items: [ "…" | { title, meta, mark? } ],
     footer?: "…",
     numbered?: true,
     tone?: "warm" | "ink"
   } */
export default function artlist(host, data, ctx) {
  const { K, gsap } = ctx;
  const items = (data.items || []).map((i) => (typeof i === "string" ? { title: i } : i));
  const tone = data.tone || "warm";
  const numbered = data.numbered !== false;
  const indic = K.hasMalayalam(JSON.stringify(items));

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-artlist alo-c-artlist--${tone}">
      <div class="alo-wash ${tone === "ink" ? "alo-wash--quiet" : ""}"></div>
      <div class="alo-safe alo-c-artlist__safe ${indic ? "alo-indic" : ""}">
        <div class="alo-c-artlist__head">
          ${data.label ? `<div class="alo-eyebrow">${K.escape(data.label)}</div>` : ""}
          ${data.title ? `<h2 class="alo-h2 alo-c-artlist__title">${K.rich(data.title)}</h2>` : ""}
        </div>
        <ol class="alo-c-artlist__rows">
          ${items.map((it, i) => `
            <li class="alo-c-artlist__row" data-i="${i}">
              <span class="alo-c-artlist__mk">${numbered ? String(i + 1).padStart(2, "0") : "—"}</span>
              <span class="alo-c-artlist__body">
                <span class="alo-c-artlist__t">${K.rich(it.title || "")}</span>
                ${it.meta ? `<span class="alo-c-artlist__m">${K.rich(it.meta)}</span>` : ""}
              </span>
              ${it.mark ? `<span class="alo-c-artlist__tag">${K.escape(it.mark)}</span>` : ""}
            </li>`).join("")}
        </ol>
        ${data.footer ? `<div class="alo-c-artlist__foot">${K.rich(data.footer)}</div>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const title = host.querySelector(".alo-c-artlist__title");
  if (data.label) {
    const e = host.querySelector(".alo-eyebrow"); gsap.set(e, { opacity: 0 });
    tl.to(e, { opacity: 1, duration: 0.4 }, 0.04);
  }
  if (title) tl.add(K.maskReveal(title, 0.08, { per: "line", duration: 0.7, stagger: 0.09 }), 0);

  const rows = [...host.querySelectorAll(".alo-c-artlist__row")];
  rows.forEach((r, i) => {
    // The row's own rule draws first, then the text rises 6px into it.
    gsap.set(r, { opacity: 0 });
    gsap.set(r.querySelector(".alo-c-artlist__t"), { y: 8 });
    const at = 0.35 + i * 0.16;
    tl.to(r, { opacity: 1, duration: 0.35, ease: K.M.ease.out }, at);
    tl.to(r.querySelector(".alo-c-artlist__t"), { y: 0, duration: 0.5, ease: K.M.ease.out }, at);
    const mk = r.querySelector(".alo-c-artlist__mk");
    if (mk) { gsap.set(mk, { opacity: 0, x: -6 }); tl.to(mk, { opacity: 1, x: 0, duration: 0.4, ease: K.M.ease.out }, at); }
  });

  if (data.footer) {
    const f = host.querySelector(".alo-c-artlist__foot");
    gsap.set(f, { opacity: 0, y: 8 });
    tl.to(f, { opacity: 1, y: 0, duration: 0.55, ease: K.M.ease.out }, 0.4 + rows.length * 0.16);
  }

  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
