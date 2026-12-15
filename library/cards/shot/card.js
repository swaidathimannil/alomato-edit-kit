/* shot — a real photograph or video frame, art-directed as a shot.
   @alo jobs=hook|cost|turn|mechanism|proof|close
   @alo best=a real place, object or moment that carries the beat on its own
   @alo avoid=never with type covering the subject's face; never as wallpaper behind a headline
   @alo family=footage axis=full dense=airy motion=push|drift|hold|pan
   @alo sound=0.5,1.5
   @alo media=required

   This is the card that makes Engine A a film rather than a deck. A MediaIn
   equivalent: a real picture fills the frame, the type is placed against it in
   negative space, and the grade is per-shot rather than global.

   The picture must come from a licensed source and be recorded in the project's
   asset manifest. A `shot` with no media is a plan error, not a fallback to a
   gradient — the whole point of the card is that something was actually filmed.

   data: {
     media: "assets/media/studio.jpg",   // required, relative to the project
     subject?: { x: 0.62, y: 0.45 },     // where the subject sits, 0..1 — type avoids it
     distance?: "wide" | "medium" | "close" | "detail",
     light?: "window" | "low" | "practical" | "daylight" | "shadow",
     grade?: "warm" | "cool" | "neutral" | "mono",
     motion?: "push" | "drift" | "hold" | "pan",   // why the frame moves
     motionWhy?: "to let the room breathe before the cut",
     label?, title?, sub?,
     place?: "upper" | "middle" | "lower",  // where type sits over the image
     tone?: "light" | "dark"                // type colour over the picture
   } */
export default function shot(host, data, ctx) {
  const { K, gsap } = ctx;
  const media = data.media || "";
  const title = data.title || "";
  const sub = data.sub || "";
  const label = data.label || "";
  const kind = data.tone || "light";
  const grade = data.grade || "warm";
  const dist = data.distance || "wide";
  const place = data.place || "lower";
  const motion = data.motion || "push";
  const indic = K.hasMalayalam ? K.hasMalayalam(JSON.stringify(data)) : false;
  const subject = data.subject || { x: 0.5, y: 0.5 };

  /* Type is never centred over the subject. If the subject sits right, the type
     block goes left, and vice versa — the single cheapest way to make a frame
     look directed rather than decorated. */
  const side = subject.x >= 0.5 ? "left" : "right";

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-shot alo-c-shot--${kind} alo-c-shot--${grade} alo-c-shot--${dist}">
      <div class="alo-c-shot__plate" aria-hidden="true">
        ${media
          ? `<img class="alo-c-shot__img" src="${K.projectUrl(media)}" alt="">`
          : `<div class="alo-c-shot__noplate"></div>`}
        <div class="alo-c-shot__grade"></div>
        <div class="alo-c-shot__vig"></div>
      </div>
      <div class="alo-c-shot__scrim${side === "right" ? " alo-c-shot__scrim--right" : ""}${place === "middle" ? " alo-c-shot--middle" : ""}"></div>
      <div class="alo-c-shot__safe alo-c-shot__safe--${side} alo-c-shot__safe--${place}">
        ${label ? `<div class="alo-eyebrow alo-c-shot__label">${K.escape(label)}</div>` : ""}
        ${title ? `<h2 class="alo-display alo-c-shot__title${indic ? " alo-indic" : ""}">${K.rich(title)}</h2>` : ""}
        ${sub ? `<p class="alo-body alo-c-shot__sub${indic ? " alo-indic" : ""}">${K.rich(sub)}</p>` : ""}
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const img = q(".alo-c-shot__img");
  const plate = q(".alo-c-shot__plate");
  const copy = q(".alo-c-shot__safe");
  const tl = gsap.timeline();

  /* Motion is chosen for a reason, not for production value. `hold` exists
     because a great frame that sits still is more confident than one that drifts. */
  const moves = {
    push:  { from: { scale: 1.02, xPercent: 0, yPercent: 0 }, to: { scale: 1.085 }, dur: 6.2 },
    drift: { from: { scale: 1.06, xPercent: -1.0 }, to: { scale: 1.05, xPercent: 1.0 }, dur: 7.5 },
    pan:   { from: { scale: 1.07, xPercent: 1.4 }, to: { scale: 1.07, xPercent: -1.4 }, dur: 7.0 },
    hold:  { from: { scale: 1.03 }, to: { scale: 1.036 }, dur: 1.0 },
  };
  const m = moves[motion] || moves.push;

  if (img) {
    gsap.set(img, { scale: m.from.scale, xPercent: m.from.xPercent || 0,
                    yPercent: m.from.yPercent || 0,
                    transformOrigin: `${subject.x * 100}% ${subject.y * 100}%` });
    const tween = { ...m.to, duration: m.dur, ease: "sine.inOut" };
    if (motion === "hold") tween.duration = 8;
    tl.to(img, tween, 0);
  }

  /* The plate fades up rather than cutting in, and the grade settles under it —
     one movement, no layered zooms competing for attention. */
  tl.fromTo(plate, { opacity: 0 }, { opacity: 1, duration: 0.85, ease: K.EASE.enter }, 0);

  if (label) tl.fromTo(q(".alo-c-shot__label"),
    { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter }, 0.35);
  if (title) K.revealLines(q(".alo-c-shot__title"), 0.5, { duration: 0.8 });
  if (sub) tl.fromTo(q(".alo-c-shot__sub"),
    { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.6, ease: K.EASE.enter }, 0.95);
  if (copy) tl.fromTo(copy, { opacity: 1 }, { opacity: 1, duration: 0.01 }, 0);

  return tl;
}
