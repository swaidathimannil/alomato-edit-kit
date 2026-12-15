/* open — the studio at 23:47. One phone, still lit, nobody watching.
   The picture argues the hook: three studios, only one screen glowing.
   Deterministic: no wall clock, no unseeded randomness; the pulse is a
   timeline tween, so any seek returns the same frame. */
export default function (host, data, ctx) {
  const { gsap } = ctx;

  host.innerHTML = `
    <div class="pf-scene" style="position:absolute;inset:0;background:#150705;overflow:hidden">
      <div class="pf-desk" style="position:absolute;left:0;right:0;bottom:0;height:38%;background:linear-gradient(180deg,#1C120D 0%,#100A07 100%)"></div>
      <div class="pf-phone" style="position:absolute;left:50%;top:44%;width:150px;height:290px;margin:-145px 0 0 -75px;border-radius:22px;background:#0A0605;border:3px solid #2A1D16;box-shadow:0 30px 60px rgba(0,0,0,.6)">
        <div class="pf-screen" style="position:absolute;inset:8px;border-radius:14px;background:linear-gradient(160deg,#F4EBE3 0%,#EAD9CB 100%);opacity:.92">
          <div style="position:absolute;left:12px;top:14px;width:70%;height:10px;border-radius:5px;background:#C02028;opacity:.85"></div>
          <div style="position:absolute;left:12px;top:34px;width:52%;height:8px;border-radius:4px;background:#7C5A50;opacity:.6"></div>
          <div style="position:absolute;left:12px;top:52px;width:60%;height:8px;border-radius:4px;background:#7C5A50;opacity:.45"></div>
        </div>
      </div>
      <div class="pf-glow" style="position:absolute;left:50%;top:44%;width:520px;height:520px;margin:-260px 0 0 -260px;border-radius:50%;background:radial-gradient(circle,rgba(244,235,227,.34) 0%,rgba(244,235,227,0) 62%);pointer-events:none"></div>
      <div class="pf-type" style="position:absolute;left:8%;bottom:12%;max-width:46%">
        <div class="pf-kicker" style="font:600 26px 'Plus Jakarta Sans',sans-serif;letter-spacing:.32em;color:#A65D17">${String(data.kicker || "")}</div>
        <div class="pf-head" style="margin-top:14px;font:800 74px/1.02 'Plus Jakarta Sans',sans-serif;letter-spacing:-0.025em;color:#F4EBE3">${String(data.headline || "")}</div>
      </div>
      <div class="pf-grain" style="position:absolute;inset:-10%;background:url(/brand/noise.png);opacity:.22;mix-blend-mode:overlay"></div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const tl = gsap.timeline({ paused: true });

  /* the screen and glow are already lit in frame one — the hook's evidence
     (the time, the rule, the phone) is on screen from the first frame; the
     glow still breathes, but it never starts from nothing */
  tl.fromTo(q(".pf-screen"), { opacity: 0.7 }, { opacity: 1, duration: 1.6, ease: "sine.inOut", yoyo: true, repeat: 2 }, 0);
  tl.fromTo(q(".pf-glow"), { opacity: 0.55, scale: 0.93 }, { opacity: 1, scale: 1.07, duration: 1.6, ease: "sine.inOut", yoyo: true, repeat: 2 }, 0);

  /* the type arrives as one object — a statement, not a typewriter */
  tl.from(q(".pf-kicker"), { opacity: 0, y: 14, duration: 0.4, ease: "power2.out" }, 0.05);
  tl.from(q(".pf-head"), { opacity: 0, y: 28, duration: 0.7, ease: "power3.out" }, 0.15);

  /* the statement keeps drifting up, slowly, for the rest of the scene —
     the frame never freezes behind its own headline */
  tl.to(q(".pf-type"), { y: -10, duration: 2.5, ease: "none" }, 0.85);

  /* the grain drifts so the dark field is never a dead frame */
  tl.fromTo(q(".pf-grain"), { x: 0, y: 0 }, { x: 60, y: 40, duration: 4, ease: "none" }, 0);

  /* the phone tips toward the viewer a hair — someone is about to reach for it */
  tl.fromTo(q(".pf-phone"), { rotate: -3 }, { rotate: 3, duration: 3.5, ease: "sine.inOut" }, 0);

  return tl;
}
