/* close — the light comes on. A warm sweep crosses the room because the
   system answered while the studio slept; the mark lands at the end, once,
   where the direction says it belongs. */
export default function (host, data, ctx) {
  const { gsap } = ctx;

  host.innerHTML = `
    <div class="pf-scene" style="position:absolute;inset:0;background:#150705;overflow:hidden">
      <div class="pf-room" style="position:absolute;inset:0;background:linear-gradient(180deg,#1A110C 0%,#120B08 100%)"></div>
      <div class="pf-beam" style="position:absolute;top:-20%;left:-45%;width:70%;height:140%;background:linear-gradient(100deg,rgba(246,214,170,0) 0%,rgba(246,214,170,.5) 45%,rgba(246,214,170,0) 100%);transform:rotate(6deg)"></div>
      <div class="pf-lamp" style="position:absolute;left:64%;top:34%;width:260px;height:260px;border-radius:50%;background:radial-gradient(circle,rgba(248,226,190,.95) 0%,rgba(214,120,86,.28) 52%,rgba(0,0,0,0) 72%);opacity:0"></div>
      <div class="pf-reply" style="position:absolute;left:8%;top:15%;width:min(560px,42%);padding-left:28px;border-left:3px solid #A65D17">
        <div style="font-size:22px;letter-spacing:.22em;text-transform:uppercase;color:#A65D17;margin-bottom:14px;text-shadow:0 2px 22px rgba(0,0,0,.6)">Reply \u00b7 7:12 AM</div>
        <div style="font-size:46px;line-height:1.12;color:#F4EBE3;font-weight:600;text-shadow:0 2px 28px rgba(0,0,0,.55)">Yes \u2014 come by at ten. Plans attached.</div>
      </div>
      <div class="pf-type" style="position:absolute;left:8%;bottom:16%;max-width:56%">
        <div class="pf-head" style="font:800 82px/1.04 'Plus Jakarta Sans',sans-serif;letter-spacing:-0.03em;color:#F4EBE3">${String(data.headline || "")}</div>
        <div class="pf-sub" style="margin-top:22px;font:600 30px 'Plus Jakarta Sans',sans-serif;letter-spacing:.08em;color:#A65D17">${String(data.sub || "")}</div>
      </div>
      <div class="pf-mark" style="position:absolute;right:7%;bottom:12%;width:150px;opacity:0">
        <img src="/brand/logo/alomato-mark.png" alt="" style="width:100%;display:block">
      </div>
      <div class="pf-grain" style="position:absolute;inset:-10%;background:url(/brand/noise.png);opacity:.2;mix-blend-mode:overlay"></div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const tl = gsap.timeline({ paused: true });

  /* the beam is ALREADY crossing when the cut lands — the scene opens on
     light in motion, never on an empty dark field. We join it mid-sweep. */
  tl.fromTo(q(".pf-beam"), { x: -100, opacity: 0.8 }, { x: 2300, opacity: 1, duration: 2.4, ease: "power1.inOut" }, 0);
  /* the reply is ALREADY arriving when the cut lands — type present from
     frame one, settling by 0.6s; the mechanism is on screen before the rule */
  tl.fromTo(q(".pf-reply"), { y: 26 }, { y: 0, duration: 0.6, ease: "power3.out" }, 0);
  /* the lamp warms only after the beam has passed — cause, then consequence */
  tl.to(q(".pf-lamp"), { opacity: 1, duration: 0.9, ease: "power2.out" }, 1.6);
  tl.from(q(".pf-head"), { opacity: 0, y: 44, duration: 0.7, ease: "power3.out" }, 1.9);
  tl.from(q(".pf-sub"), { opacity: 0, y: 24, duration: 0.55, ease: "power2.out" }, 2.4);
  /* the claim holds with a slow drift so the last beat never freezes */
  tl.to(q(".pf-type"), { y: -8, duration: 1.4, ease: "none" }, 2.6);

  /* the mark: once, at the end */
  tl.to(q(".pf-mark"), { opacity: 1, duration: 0.6, ease: "power1.out" }, 3.1);
  tl.fromTo(q(".pf-grain"), { x: 0, y: 0 }, { x: -55, y: 35, duration: 4, ease: "none" }, 0);

  return tl;
}
