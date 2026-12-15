/* opening — the dedicated visual hook composition.
   @alo jobs=hook|turn
   @alo best=first frame of a marketing film
   @alo avoid=never as a mid-film scene — it is an opening, not a layout
   @alo family=typography axis=left-asym dense=airy motion=mask
   @alo sound=0.55,1.35

   Not a hero with a logo on top. This card exists because the first second is
   the whole film: it puts the hook's single hardest fact at display size, sets
   it off-centre, and gives the eye one secondary object to land on. It reads on
   mute, at arm's length, before any narration.

   data: {
     time?: "11:47", meridiem?: "PM",        // the anchor fact, set enormous
     eyebrow?: "Tuesday, somewhere in Kochi",
     line: "Three studios. One customer. Nobody awake.",
     sub?: "…",
     aside?: { label: "Replies", value: "0" }, // the secondary object
     layout?: "split" | "stack" | "time",     // three genuinely different comps
     tone?: "warm" | "ink",
     beats?: [{ word, at, kind }],
     brand?: false                             // no mark anywhere in the opening
   }
   Never lead with a logo: the brand is earned by the story, not asserted first. */
export default function opening(host, data, ctx) {
  const { K, gsap } = ctx;
  const layout = data.layout || "split";
  const tone = data.tone || "warm";
  const line = data.line || data.headline || "";
  const isIndic = K.hasMalayalam(line);

  const aside = data.aside && (data.aside.value != null || data.aside.label)
    ? `<div class="alo-c-open__aside">
         ${data.aside.label ? `<div class="alo-c-open__alabel">${K.escape(data.aside.label)}</div>` : ""}
         ${data.aside.value != null ? `<div class="alo-c-open__avalue">${K.escape(data.aside.value)}</div>` : ""}
         ${data.aside.note ? `<div class="alo-c-open__anote">${K.rich(data.aside.note)}</div>` : ""}
       </div>`
    : "";

  const timeBlock = data.time
    ? `<div class="alo-c-open__time" aria-label="${K.escape(data.time + " " + (data.meridiem || ""))}">
         <span class="alo-c-open__tnum">${K.escape(data.time)}</span>
         ${data.meridiem ? `<span class="alo-c-open__tmer">${K.escape(data.meridiem)}</span>` : ""}
       </div>`
    : "";

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-open alo-c-open--${layout} alo-c-open--${tone}">
      <div class="alo-wash ${tone === "ink" ? "alo-wash--quiet" : ""}"></div>
      ${layout === "stack" ? "" : '<div class="alo-gridlines" style="--alo-grid:160px;opacity:.5"></div>'}
      <div class="alo-c-open__ghost" aria-hidden="true"></div>
      <div class="alo-safe alo-c-open__safe">
        <div class="alo-c-open__col">
          ${data.eyebrow ? `<div class="alo-eyebrow alo-c-open__eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
          ${layout === "time" ? `<div class="alo-c-open__timewrap">${timeBlock}</div>` : ""}
          <h1 class="alo-c-open__line ${isIndic ? "alo-indic" : ""}">${K.rich(line)}</h1>
          ${data.sub ? `<p class="alo-c-open__sub ${isIndic ? "alo-indic" : ""}">${K.rich(data.sub)}</p>` : ""}
          ${layout !== "time" ? timeBlock : ""}
        </div>
        ${aside}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const tl = gsap.timeline();

  /* 0.0 — the time stamp lands first, like a clock catching up.
     It is the hook's evidence: a specific hour, not a category. */
  const tnum = q(".alo-c-open__tnum");
  if (tnum) {
    gsap.set(tnum, { yPercent: 118, opacity: 0 });
    gsap.set(tnum.parentNode, { overflow: "hidden" });
    tl.to(tnum, { yPercent: 0, opacity: 1, duration: 0.9, ease: K.M.ease.settle }, 0.04);
    const mer = q(".alo-c-open__tmer");
    if (mer) { gsap.set(mer, { opacity: 0, y: 8 }); tl.to(mer, { opacity: 1, y: 0, duration: 0.4, ease: K.M.ease.out }, 0.34); }
  }

  if (data.eyebrow) {
    const e = q(".alo-c-open__eyebrow");
    K.track(e, 0.1, { from: 0.3, to: 0.14, duration: 0.9 });
    gsap.set(e, { opacity: 0 });
    tl.to(e, { opacity: 1, duration: 0.5, ease: K.M.ease.out }, 0.1);
  }

  /* The dominant line rises out of its own mask, per measured line. That is
     the one motion in the frame, so it has to be the right one. */
  const lineEl = q(".alo-c-open__line");
  K.fitText(lineEl, { maxH: ctx.vertical ? 620 : 380, step: 3, min: 34 });
  const reveal = tl => tl;
  const at = data.time ? 0.3 : 0.1;
  tl.add(K.maskReveal(lineEl, at, { per: "line", dir: "up", duration: 0.85, stagger: 0.12 }), 0);

  if (data.sub) {
    const s = q(".alo-c-open__sub");
    gsap.set(s, { opacity: 0, y: 14 });
    tl.to(s, { opacity: 1, y: 0, duration: 0.7, ease: K.M.ease.out }, at + 0.5);
  }

  /* The secondary object arrives after the sentence, never with it: two
     simultaneous entrances means the eye has no order to follow. */
  const as = q(".alo-c-open__aside");
  if (as) {
    gsap.set(as, { opacity: 0, x: ctx.vertical ? 0 : 24, y: ctx.vertical ? 18 : 0 });
    tl.to(as, { opacity: 1, x: 0, y: 0, duration: 0.75, ease: K.M.ease.out }, at + 0.75);
    const v = as.querySelector(".alo-c-open__avalue");
    if (v && /^\d+$/.test(v.textContent.trim())) {
      const to = +v.textContent.trim();
      v.textContent = "0";
      tl.add(K.count(v, to, at + 0.95, { duration: 0.5 }), 0);
    }
  }

  /* Emphasis is authored, not automatic. One beat at most in an opening. */
  (data.beats || []).forEach((b) => {
    const words = [...lineEl.querySelectorAll(".alo-word__in")];
    const idx = b.index != null ? b.index
      : words.findIndex((w) => w.textContent.trim().toLowerCase().includes(String(b.word || "").toLowerCase()));
    if (idx < 0 || !words[idx]) return;
    const w = words[idx];
    if (b.kind === "underline") {
      const mark = document.createElement("i");
      mark.className = "alo-kinetic-mark";
      w.parentNode.classList.add("is-marked");
      w.parentNode.appendChild(mark);
      gsap.set(mark, { scaleX: 0 });
      tl.to(mark, { scaleX: 1, duration: 0.45, ease: K.M.ease.settle, transformOrigin: "left center" }, (b.at != null ? b.at : 1.1));
    } else {
      tl.to(w, { color: "var(--alo-red-deep)", duration: 0.35, ease: K.M.ease.inOut }, b.at != null ? b.at : 1.1);
    }
  });

  /* A hairline that anchors the composition — structure, not decoration. */
  const ghost = q(".alo-c-open__ghost");
  if (ghost) {
    gsap.set(ghost, { scaleY: 0, transformOrigin: "top center" });
    tl.to(ghost, { scaleY: 1, duration: 1.1, ease: K.M.ease.settle }, 0.15);
  }

  tl.to({}, { duration: Math.max(0.4, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
