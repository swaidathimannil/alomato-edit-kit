/* gap — the eight hours drawn as distance. An enquiry lands on the left;
   the answer arrives on the right; the space between them is the film's
   argument, crossed in real time by the eye. Canvas, redrawn from a tween
   progress value so every seek is reproducible. */
export default function (host, data, ctx) {
  const { gsap } = ctx;

  host.innerHTML = `
    <div class="pf-scene" style="position:absolute;inset:0;background:#FBF3EE;overflow:hidden">
      <canvas class="pf-canvas" width="1920" height="1080" style="position:absolute;inset:0;width:100%;height:100%"></canvas>
      <div class="pf-type" style="position:absolute;left:8%;top:14%;max-width:52%">
        <div class="pf-head" style="font:800 84px/1.0 'Plus Jakarta Sans',sans-serif;letter-spacing:-0.03em;color:#2E0D08">${String(data.headline || "")}</div>
      </div>
      <div class="pf-grain" style="position:absolute;inset:-10%;background:url(/brand/noise.png);opacity:.16;mix-blend-mode:multiply"></div>
    </div>`;

  const canvas = host.querySelector(".pf-canvas");
  const g = canvas.getContext("2d");

  const W = 1920, H = 1080;
  const y = 660;                       // the rail the timeline rides on
  const x0 = 240, x1 = 1680;           // enquiry → answer
  /* A seeded PRNG so the dust on the rail is identical on every render. */
  let seed = 20261210;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const dust = Array.from({ length: 64 }, () => ({
    x: x0 + rnd() * (x1 - x0),
    y: y + (rnd() - 0.5) * 90,
    r: 1 + rnd() * 2.4,
    a: 0.08 + rnd() * 0.16,
  }));

  function draw(p) {
    g.clearRect(0, 0, W, H);

    /* the rail */
    g.strokeStyle = "rgba(46,13,8,0.16)";
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();

    /* the crossing — ink drawn only as far as the eye has travelled */
    g.strokeStyle = "#2E0D08";
    g.lineWidth = 5;
    g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + (x1 - x0) * p, y); g.stroke();

    /* dust: the hours nobody was awake */
    for (const d of dust) {
      g.fillStyle = `rgba(124,90,80,${d.a})`;
      g.beginPath(); g.arc(d.x, d.y, d.r, 0, Math.PI * 2); g.fill();
    }

    /* the enquiry: a filled mark that lands first */
    g.fillStyle = "#2E0D08";
    g.beginPath(); g.arc(x0, y, 16, 0, Math.PI * 2); g.fill();
    g.font = "600 30px 'Plus Jakarta Sans', sans-serif";
    g.fillStyle = "#7C5A50";
    g.fillText("enquiry lands", x0 - 10, y + 74);

    /* the answer: hollow until it arrives */
    const answered = p > 0.985;
    g.beginPath(); g.arc(x1, y, 16, 0, Math.PI * 2);
    if (answered) { g.fillStyle = "#C02028"; g.fill(); }
    else { g.strokeStyle = "rgba(46,13,8,0.4)"; g.lineWidth = 4; g.stroke(); }
    g.fillStyle = answered ? "#2E0D08" : "rgba(46,13,8,0.45)";
    g.fillText("answered", x1 - 8, y + 74);

    /* the span label, written across the gap the moment it is fully crossed */
    if (p > 0.55) {
      const a = Math.min(1, (p - 0.55) / 0.3);
      g.fillStyle = `rgba(46,13,8,${a})`;
      g.font = "800 150px 'Plus Jakarta Sans', sans-serif";
      const label = "eight hours";
      const w = g.measureText(label).width;
      g.fillText(label, (x0 + x1) / 2 - w / 2, y - 90);
      g.fillStyle = `rgba(166,93,23,${a})`;
      g.fillRect((x0 + x1) / 2 - w / 2, y - 52, w * Math.min(1, (p - 0.55) / 0.35), 8);
    }
  }

  draw(0);

  const state = { p: 0 };
  const tl = gsap.timeline({ paused: true });
  /* the crossing lasts the whole scene — the ink reaches "answered" at 4.35,
     a breath before the cut, so the frame is still working until it leaves */
  tl.to(state, { p: 1, duration: 4.15, ease: "power1.inOut", onUpdate: () => draw(state.p) }, 0.2);
  /* frame 1 of the scene already carries the subject: the headline lands with
     the cut (a fast rise from a small offset, never from nothing) */
  tl.from(host.querySelector(".pf-head"), { opacity: 0.15, y: 18, duration: 0.45, ease: "power3.out" }, 0);
  tl.fromTo(host.querySelector(".pf-grain"), { x: 0, y: 0 }, { x: -50, y: 30, duration: 4, ease: "none" }, 0);

  return tl;
}
