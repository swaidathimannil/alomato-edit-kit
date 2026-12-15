/* arttype — typography-led scene. The line IS the composition.
   @alo jobs=hook|cost|turn|reframe|close
   @alo best=the words ARE the argument
   @alo avoid=never with a diagram or a list in it
   @alo family=typography axis=left dense=airy motion=kinetic
   @alo sound=0.6,1.25

   Use it when the words themselves are the argument: a turn, a claim, a
   reframe. Not for bullet points, not for anything with a diagram in it.

   The difference from `statement` is authorship: `statement` reveals a line; this
   one *performs* it — a chosen word grows, a chosen word is underlined, a line
   arrives from the side. Emphasis is declared in data, never sprayed across the
   whole sentence.

   data: {
     eyebrow?, kicker?,
     lines: ["You don't lose", "clients on *price*."]   // array = authored breaks
        |  text: "…"                                    // or let it break itself
     mode?: "line" | "word" | "char"                    // char is refused for Malayalam
     dir?: "up" | "down" | "left" | "right"
     beats?: [{ index|word, at, kind: pop|colour|underline|weight }]
     swap?: { at: 1.2, to: "…" }      // replace a word mid-scene (a real narrative move)
     tone?: "warm" | "surface" | "ink"
     size?: "display" | "h1" | "h2"
     align?: "left" | "right"
   }
   Malayalam: characters are never separated (K.isIndic switches to word mode) —
   a matra alone on the frame is not a design choice, it is a broken glyph. */
export default function arttype(host, data, ctx) {
  const { K, gsap } = ctx;
  const tone = data.tone || "warm";
  const align = data.align || "left";
  const size = data.size || "display";
  const mode = data.mode || "line";
  const dir = data.dir || "up";

  const rawLines = Array.isArray(data.lines) && data.lines.length
    ? data.lines
    : [data.text || data.headline || ""];
  const plain = rawLines.join(" ");
  const indic = K.hasMalayalam(plain);

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-arttype alo-c-arttype--${tone} alo-c-arttype--${align}">
      <div class="alo-wash ${tone === "ink" ? "alo-wash--quiet" : ""}"></div>
      ${data.nogrid ? "" : '<div class="alo-gridlines" style="--alo-grid:120px;opacity:.42"></div>'}
      <div class="alo-safe alo-c-arttype__safe">
        ${data.eyebrow ? `<div class="alo-eyebrow alo-c-arttype__eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
        <div class="alo-c-arttype__body alo-size-${size} ${indic ? "alo-indic" : ""}">
          ${rawLines.map((l, i) => `<p class="alo-c-arttype__line" data-line="${i}">${K.rich(l)}</p>`).join("")}
        </div>
        ${data.kicker ? `<div class="alo-c-arttype__kicker ${indic ? "alo-indic" : ""}">${K.rich(data.kicker)}</div>` : ""}
      </div>
      <div class="alo-c-arttype__rule" aria-hidden="true"></div>
      <div class="alo-grain"></div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const tl = gsap.timeline();
  const body = q(".alo-c-arttype__body");
  const lineEls = [...host.querySelectorAll(".alo-c-arttype__line")];

  // Fit first: measure with the real typeface, then animate.
  lineEls.forEach((l) => K.fitText(l, { maxH: ctx.vertical ? 420 : 300, step: 3, min: 30 }));

  if (data.eyebrow) {
    const e = q(".alo-c-arttype__eyebrow");
    gsap.set(e, { opacity: 0 });
    tl.to(e, { opacity: 1, duration: 0.45, ease: K.M.ease.out }, 0.05);
  }

  /* The entrance. Per line by default: a headline that arrives line by line
     reads as composed; one that arrives letter by letter reads as a template. */
  const per = mode === "char" && !indic ? "word" : "line";
  if (per === "line") {
    lineEls.forEach((l, i) => {
      tl.add(K.maskReveal(l, 0.18 + i * 0.19, {
        per: "line", dir, duration: 0.8, stagger: 0,
      }), 0);
    });
  } else {
    // word mode across the whole block, so the rhythm is continuous
    tl.add(K.maskReveal(body, 0.18, { per: "word", dir, duration: 0.6, stagger: 0.062 }), 0);
  }

  /* Emphasis beats. Each one has a stated reason in the plan; the card just
     renders the decision. */
  (data.beats || []).forEach((b) => {
    const words = [...body.querySelectorAll(".alo-word__in")];
    let target = null;
    if (b.index != null) target = words[b.index];
    else if (b.word != null) {
      const needle = String(b.word).toLowerCase();
      target = words.find((w) => w.textContent.toLowerCase().includes(needle));
    }
    if (!target) return;
    const t = 0.75 + (b.at != null ? b.at : 0);
    if (b.kind === "underline") {
      const mark = document.createElement("i");
      mark.className = "alo-kinetic-mark" + (b.gold ? " alo-kinetic-mark--gold" : "");
      target.parentNode.classList.add("is-marked");
      target.parentNode.appendChild(mark);
      gsap.set(mark, { scaleX: 0 });
      tl.to(mark, { scaleX: 1, duration: 0.42, ease: K.M.ease.settle, transformOrigin: "left center" }, t);
    } else if (b.kind === "pop") {
      tl.to(target, { scale: 1.1, duration: 0.2, ease: K.M.ease.out, transformOrigin: "left bottom" }, t);
      tl.to(target, { scale: 1, duration: 0.5, ease: K.M.ease.settle }, t + 0.2);
    } else if (b.kind === "weight") {
      tl.to(target, { color: "var(--alo-red-deep)", duration: 0.3, ease: K.M.ease.inOut }, t);
    } else if (b.kind === "colour") {
      tl.to(target, { color: "var(--alo-red)", duration: 0.3, ease: K.M.ease.inOut }, t);
    }
  });

  /* Word swap: the sentence corrects itself on screen. Used for a real turn
     ("you lose them on price" → "you lose them on timing"), not for novelty. */
  if (data.swap && data.swap.to) {
    const words = [...body.querySelectorAll(".alo-word__in")];
    const needle = String(data.swap.from || "").toLowerCase();
    const target = needle ? words.find((w) => w.textContent.toLowerCase().includes(needle)) : words[words.length - 1];
    if (target) {
      const at = 0.9 + (data.swap.at != null ? data.swap.at : 1.4);
      tl.to(target, { yPercent: -100, opacity: 0, duration: 0.26, ease: K.M.ease.in }, at);
      tl.call(() => {
        target.textContent = data.swap.to;
        target.style.color = "var(--alo-red-deep)";
      }, null, at + 0.26);
      tl.fromTo(target, { yPercent: 100, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.4, ease: K.M.ease.out }, at + 0.27);
    }
  }

  if (data.kicker) {
    const k = q(".alo-c-arttype__kicker");
    gsap.set(k, { opacity: 0, y: 10 });
    tl.to(k, { opacity: 1, y: 0, duration: 0.55, ease: K.M.ease.out }, 0.62);
  }

  const rule = q(".alo-c-arttype__rule");
  if (rule) {
    gsap.set(rule, { scaleX: 0, transformOrigin: align === "right" ? "right center" : "left center" });
    tl.to(rule, { scaleX: 1, duration: 0.9, ease: K.M.ease.settle }, 0.45);
  }

  tl.to({}, { duration: Math.max(0.35, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
