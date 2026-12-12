/* loop — a closed system drawn as a ring of nodes with a travelling packet.
   @alo jobs=mechanism|cycle
   @alo best=a cycle that closes
   @alo avoid=never for a linear process
   @alo family=diagram axis=centre dense=medium motion=orbit
   @alo sound=0.20
   data: { eyebrow, title, nodes:[string], center:{label,value}, note }
   Layout: stack (landscape) or ring-over-copy (vertical), auto-sized. */
export default function loop(host, data, ctx) {
  const { K, gsap } = ctx;
  const nodes = data.nodes || [];
  const N = Math.max(3, nodes.length);

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-loop">
      <div class="alo-safe alo-c-loop__safe">
        <div class="alo-c-loop__copy">
          ${data.eyebrow ? `<div class="alo-eyebrow">${K.escape(data.eyebrow)}</div>` : ""}
          <h2 class="alo-h2">${K.rich(data.title || "")}</h2>
          ${data.note ? `<p class="alo-body alo-c-loop__note">${K.rich(data.note)}</p>` : ""}
        </div>
        <div class="alo-c-loop__stage">
          <div class="alo-c-loop__ringwrap">
            <svg class="alo-c-loop__svg" viewBox="-50 -50 100 100" preserveAspectRatio="xMidYMid meet">
              <circle class="alo-c-loop__ring" cx="0" cy="0" r="46" vector-effect="non-scaling-stroke" style="stroke-width:2.2"/>
              <circle class="alo-c-loop__pulse" cx="0" cy="0" r="46" vector-effect="non-scaling-stroke" style="stroke-width:14"/>
              <circle class="alo-c-loop__orbit" cx="0" cy="0" r="46" fill="none"/>
              <circle class="alo-c-loop__packetdot" cx="0" cy="-46" r="3.2"/>
            </svg>
            ${nodes.map((n, i) => {
              const a = (i / N) * Math.PI * 2 - Math.PI / 2;
              const x = 50 + 46 * Math.cos(a);
              const y = 50 + 46 * Math.sin(a);
              return `<div class="alo-c-loop__node" style="left:${x}%;top:${y}%">${K.escape(n)}</div>`;
            }).join("")}
            ${data.center ? `<div class="alo-c-loop__center">
              <div class="alo-c-loop__cval">${K.escape(data.center.value || "")}</div>
              <div class="alo-c-loop__clabel">${K.escape(data.center.label || "")}</div>
            </div>` : ""}
          </div>
        </div>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const tl = gsap.timeline();
  const copy = host.querySelector(".alo-c-loop__copy");
  gsap.set(copy, { opacity: 0, y: 14 });
  tl.to(copy, { opacity: 1, y: 0, duration: 0.5, ease: K.EASE.enter }, 0);

  const ring = host.querySelector(".alo-c-loop__ring");
  const len = 2 * Math.PI * 46;
  gsap.set(ring, { strokeDasharray: len, strokeDashoffset: len });
  tl.to(ring, { strokeDashoffset: 0, duration: 1.1, ease: K.EASE.settle }, 0.2);

  const pulse = host.querySelector(".alo-c-loop__pulse");
  gsap.set(pulse, { opacity: 0.45 });
  tl.to(pulse, { opacity: 0.05, duration: 1.6, ease: K.EASE.drift }, 0.9);

  host.querySelectorAll(".alo-c-loop__node").forEach((n, i) => {
    gsap.set(n, { opacity: 0, scale: 0.86 });
    tl.to(n, { opacity: 1, scale: 1, duration: 0.45, ease: K.EASE.enter }, 0.4 + i * 0.13);
  });

  const center = host.querySelector(".alo-c-loop__center");
  if (center) { gsap.set(center, { opacity: 0, scale: 0.94 }); tl.to(center, { opacity: 1, scale: 1, duration: 0.55, ease: K.EASE.settle }, 0.95); }

  // One packet lap: the loop closing. Rotates the SVG orbit with the dot on it.
  const orbit = host.querySelector(".alo-c-loop__orbit");
  const dot = host.querySelector(".alo-c-loop__packetdot");
  gsap.set(dot, { opacity: 0 });
  const lap = Math.min(1.7, Math.max(1.0, ctx.duration - 1.9));
  tl.to(dot, { opacity: 1, duration: 0.2 }, 1.25);
  tl.fromTo(orbit, { rotation: 0 }, { rotation: 360, duration: lap, ease: "none", svgOrigin: "0 0" }, 1.25);
  tl.to(dot, { opacity: 0, duration: 0.25 }, 1.25 + lap);

  tl.to({}, { duration: Math.max(0.3, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
