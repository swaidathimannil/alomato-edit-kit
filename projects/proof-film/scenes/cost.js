/* cost — three messages, one silence. The bubbles arrive; the answer never
   does; the middle one goes cold while you watch. DOM + gsap, fully
   seek-deterministic: every state is a tween position, never a timeout. */
export default function (host, data, ctx) {
  const { gsap } = ctx;

  const bubble = (i, text, who) => `
    <div class="pf-b${i}" style="display:flex;justify-content:${i % 2 ? "flex-end" : "flex-start"};margin-bottom:26px">
      <div style="max-width:62%;padding:22px 30px;border-radius:20px;background:${i % 2 ? "#2E0D08" : "#FFFFFF"};color:${i % 2 ? "#FBF3EE" : "#2E0D08"};font:500 34px/1.35 'Plus Jakarta Sans',sans-serif;box-shadow:0 10px 30px rgba(46,13,8,.10)">
        <div style="font:600 20px 'Plus Jakarta Sans',sans-serif;letter-spacing:.14em;color:${i % 2 ? "#A65D17" : "#7C5A50"};margin-bottom:8px">${who}</div>
        ${text}
        <div class="pf-tick${i}" style="margin-top:10px;font:600 20px 'Plus Jakarta Sans',sans-serif;color:#7C5A50;opacity:0">seen ${i + 1}:0${i + 2} AM</div>
      </div>
    </div>`;

  host.innerHTML = `
    <div class="pf-scene" style="position:absolute;inset:0;background:#FBF3EE;overflow:hidden">
      <div class="pf-type" style="position:absolute;left:8%;top:11%">
        <div class="pf-head" style="font:800 78px/1.0 'Plus Jakarta Sans',sans-serif;letter-spacing:-0.03em;color:#2E0D08">${String(data.headline || "")}</div>
        <div style="margin-top:14px;width:120px;height:10px;background:#C02028"></div>
      </div>
      <div class="pf-thread" style="position:absolute;left:14%;right:14%;top:34%">
        ${bubble(0, "Can you take on a full interior fit-out next month?", "STUDIO A")}
        ${bubble(1, "We loved your work — are you free the second week?", "STUDIO B")}
        ${bubble(2, "Just checking if you saw our message yesterday.", "STUDIO C")}
      </div>
      <div class="pf-grain" style="position:absolute;inset:-10%;background:url(/brand/noise.png);opacity:.14;mix-blend-mode:multiply"></div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const tl = gsap.timeline({ paused: true });

  /* the claim is on screen from the first frame — the cut lands on content */
  tl.from(q(".pf-head"), { opacity: 0.15, y: 16, duration: 0.45, ease: "power3.out" }, 0);

  /* each message arrives from its own side — a conversation with nobody in it */
  tl.from(q(".pf-b0"), { opacity: 0, x: -70, duration: 0.5, ease: "power2.out" }, 0.5);
  tl.from(q(".pf-b1"), { opacity: 0, x: 70, duration: 0.5, ease: "power2.out" }, 1.15);
  tl.from(q(".pf-b2"), { opacity: 0, x: -70, duration: 0.5, ease: "power2.out" }, 1.8);

  /* seen, then answered by nothing: the first two tick and cool; the third
     never gets its tick at all — that is the compounding */
  tl.to(q(".pf-tick0"), { opacity: 1, duration: 0.3 }, 2.5);
  tl.to(q(".pf-tick1"), { opacity: 1, duration: 0.3 }, 2.9);
  tl.to(q(".pf-b0"), { opacity: 0.55, duration: 0.8, ease: "power1.inOut" }, 3.0);
  tl.to(q(".pf-b1"), { opacity: 0.55, duration: 0.8, ease: "power1.inOut" }, 3.3);
  tl.to(q(".pf-b2"), { opacity: 0.72, duration: 0.6, ease: "power1.inOut" }, 3.4);

  /* after the cooling, the frame closes in on the message nobody answered —
     the camera's last move is towards the silence, not away from it */
  tl.fromTo(q(".pf-scene"), { scale: 1 }, { scale: 1.045, duration: 1.4, ease: "power1.in" }, 2.6);

  tl.fromTo(q(".pf-grain"), { x: 0, y: 0 }, { x: 45, y: -35, duration: 4, ease: "none" }, 0);

  return tl;
}
