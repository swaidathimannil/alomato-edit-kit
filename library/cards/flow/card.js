/* flow — a workflow / system diagram built as a real graph, not a row of cards.
   @alo jobs=mechanism|process|consequence
   @alo best=a sequence with decisions in it
   @alo avoid=never for steps that run in parallel
   @alo family=diagram axis=graph dense=dense motion=trace
   @alo sound=0.5,1.15,1.8

   `process` numbers four steps; `mechanism` shows labelled parts; `loop` shows a
   cycle. This one shows *flow*: a packet leaving a trigger, passing through
   stages, arriving at a result — with the path drawing itself, and one stage
   doing work while the others wait. Use it when the argument is "what happens,
   in what order, to what".

   data: {
     label?, title?,
     direction?: "lr" | "tb",
     trigger?: { title, meta },          // left/top entry node
     stages: [ { title, meta, work?: true } ],
     result?: { title, meta },           // arrival node
     note?: "…",
     tone?: "warm" | "surface"
   } */
export default function flow(host, data, ctx) {
  const { K, gsap } = ctx;
  // A five-column graph inside 1080px is five 170px columns: illegible.
  // On a phone the flow runs down the frame, which is also how it reads.
  const dir = data.direction || (ctx.vertical ? "tb" : "lr");
  const trigger = data.trigger || null;
  /* `steps` is accepted as an alias: it is the word every writer reaches for,
     and a card that silently renders an empty frame because the key was
     90% right is worse than one that works. */
  const stages = data.stages || data.steps || [];
  const result = data.result || null;
  const tone = data.tone || "warm";
  const indic = K.hasMalayalam(JSON.stringify(data));

  /* Field aliases: writers say `label` and `note` far more often than `title`
     and `meta`. Accepting both keeps a slightly-wrong data key from producing
     a frame full of empty cards. */
  const node = (n, cls, i) => `
    <div class="alo-c-flow__node ${cls}" data-i="${i}">
      ${n.kicker ? `<div class="alo-c-flow__k">${K.escape(n.kicker)}</div>` : ""}
      <div class="alo-c-flow__t">${K.rich(n.title || n.label || "")}</div>
      ${(n.meta || n.note) ? `<div class="alo-c-flow__m">${K.rich(n.meta || n.note)}</div>` : ""}
    </div>`;

  /* Never zero: a zero column count made the wire path `M Infinity 200 …`,
     which Chromium reports as an invalid SVG and draws nothing — the card
     rendered as an empty frame with a console error, and the frame looked
     merely "sparse" rather than broken. */
  const cols = Math.max(1, stages.length + (trigger ? 1 : 0) + (result ? 1 : 0));
  host.innerHTML = `
    <div class="alo-c-wrap alo-c-flow alo-c-flow--${dir} alo-c-flow--${tone}">
      <div class="alo-wash alo-wash--quiet"></div>
      <div class="alo-safe alo-c-flow__safe ${indic ? "alo-indic" : ""}">
        <div class="alo-c-flow__head">
          ${data.label ? `<div class="alo-eyebrow">${K.escape(data.label)}</div>` : ""}
          ${data.title ? `<h2 class="alo-h2 alo-c-flow__title">${K.rich(data.title)}</h2>` : ""}
        </div>
        <div class="alo-c-flow__graph" style="--cols:${cols}">
          <svg class="alo-c-flow__wires" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true">
            ${Array.from({ length: Math.max(0, cols - 1) }).map((_, i) => {
              const x1 = Math.round((i + 1) * (1000 / cols)), x2 = x1;
              return `<path class="alo-c-flow__wire" data-i="${i}" d="M ${x1} 200 L ${x2 + 6} 200" />`;
            }).join("")}
          </svg>
          ${trigger ? node(trigger, "is-trigger", 0) : ""}
          ${stages.map((s, i) => `
            <div class="alo-c-flow__stage ${s.work ? "is-work" : ""}" data-i="${i}">
              <span class="alo-c-flow__num">${String(i + 1).padStart(2, "0")}</span>
              ${node(s, "", i)}
              ${s.work ? `<div class="alo-c-flow__pulse" aria-hidden="true"></div>` : ""}
            </div>`).join("")}
          ${result ? node(result, "is-result", stages.length) : ""}
        </div>
        ${data.note ? `<div class="alo-c-flow__note">${K.rich(data.note)}</div>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const tl = gsap.timeline();

  if (data.label) {
    const e = q(".alo-eyebrow"); gsap.set(e, { opacity: 0 });
    tl.to(e, { opacity: 1, duration: 0.4 }, 0.04);
  }
  const title = q(".alo-c-flow__title");
  if (title) tl.add(K.maskReveal(title, 0.06, { per: "line", duration: 0.7, stagger: 0.08 }), 0);

  /* The trace: nodes appear left→right in the order work happens, each wire
     drawing just before the node it feeds. The rhythm IS the explanation. */
  const nodes = [...host.querySelectorAll(".alo-c-flow__node")];
  const wires = [...host.querySelectorAll(".alo-c-flow__wire")];
  nodes.forEach((n, i) => gsap.set(n, { opacity: 0, y: 16, scale: 0.97 }));
  tl.add(K.drawPath(wires, 0.35, { duration: 0.5 }), 0);

  let t = 0.3;
  nodes.forEach((n, i) => {
    tl.to(n, { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: K.M.ease.out }, t);
    t += 0.34;
    if (wires[i]) tl.to(wires[i], { strokeDashoffset: 0, duration: 0.42, ease: K.M.ease.inOut }, t - 0.18);
  });

  /* The working stage: one pulse, once. A loop would be a screen-saver. */
  const work = q(".is-work .alo-c-flow__pulse");
  if (work) {
    gsap.set(work, { scale: 0.8, opacity: 0 });
    tl.to(work, { scale: 1, opacity: 0.55, duration: 0.5, ease: K.M.ease.out }, t - 0.2);
    tl.to(work, { opacity: 0.18, duration: 0.7, ease: K.M.ease.soft }, t + 0.4);
  }

  if (data.note) {
    const n = q(".alo-c-flow__note");
    gsap.set(n, { opacity: 0, y: 8 });
    tl.to(n, { opacity: 1, y: 0, duration: 0.55, ease: K.M.ease.out }, t + 0.1);
  }

  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
