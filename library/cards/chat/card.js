/* chat — a believable phone conversation, in a real thread layout.
   @alo jobs=proof|mechanism
   @alo best=the customer's side of the exchange
   @alo avoid=never for internal dashboards
   @alo family=interface axis=right dense=medium motion=sequence
   @alo sound=0.9,1.7,2.5

   The difference from `ui` is credibility: `ui` is a tidy inbox list (a
   dashboard), this is the thing the customer actually sees. Bubbles, typing
   dots, delivered ticks, timestamps inside the thread. When a marketing film
   claims "the system answers", this is the evidence beat — and because it is a
   demonstration, `disclosure` is stamped on screen automatically.

   data: {
     label?, title?, sub?,
     app?: { name, status },              // "WhatsApp Business" / "online"
     thread?: { name, meta },              // the customer
     messages: [
       { from: "them"|"us", text, at: "23:47", typing?: 0.8 },
       { from: "them", text, at: "23:48", pending?: true },   // unanswered
       { from: "us", text, at: "23:47", ticks?: true }
     ],
     footer?: "…",                         // e.g. "Replied in 4 seconds"
     disclosure?: "Demonstration, not a screenshot"   // printed small; default on
     tone?: "warm" | "ink"
   } */
export default function chat(host, data, ctx) {
  const { K, gsap } = ctx;
  const msgs = data.messages || [];
  const app = data.app || { name: "Messages", status: "online" };
  const thread = data.thread || { name: "", meta: "" };
  const tone = data.tone || "warm";
  const indic = K.hasMalayalam(JSON.stringify(msgs));

  host.innerHTML = `
    <div class="alo-c-wrap alo-c-chat alo-c-chat--${tone}">
      <div class="alo-wash alo-wash--quiet"></div>
      <div class="alo-safe alo-c-chat__safe">
        <div class="alo-c-chat__copy">
          ${data.label ? `<div class="alo-eyebrow">${K.escape(data.label)}</div>` : ""}
          ${data.title ? `<h2 class="alo-h2 ${indic ? "alo-indic" : ""}">${K.rich(data.title)}</h2>` : ""}
          ${data.sub ? `<p class="alo-body ${indic ? "alo-indic" : ""}">${K.rich(data.sub)}</p>` : ""}
          ${data.footer ? `<div class="alo-c-chat__footer">${K.rich(data.footer)}</div>` : ""}
        </div>
        <div class="alo-c-chat__phone">
          <div class="alo-c-chat__bar">
            <span class="alo-c-chat__back" aria-hidden="true"></span>
            <span class="alo-c-chat__avatar">${K.escape((thread.name || "?").charAt(0).toUpperCase())}</span>
            <span class="alo-c-chat__who">
              <b>${K.escape(thread.name || app.name)}</b>
              ${thread.meta ? `<i>${K.escape(thread.meta)}</i>` : ""}
            </span>
            <span class="alo-c-chat__app">${K.escape(app.name)}</span>
          </div>
          <div class="alo-c-chat__thread ${indic ? "alo-indic" : ""}">
            ${msgs.map((m, i) => `
              <div class="alo-c-chat__msg alo-c-chat__msg--${m.from === "us" ? "us" : "them"} ${m.pending ? "is-pending" : ""}" data-i="${i}">
                <div class="alo-c-chat__bubble">
                  <span class="alo-c-chat__text">${K.rich(m.text || "")}</span>
                  <span class="alo-c-chat__meta">
                    ${m.at ? `<span class="alo-c-chat__at">${K.escape(m.at)}</span>` : ""}
                    ${m.ticks ? `<span class="alo-c-chat__ticks">✓✓</span>` : ""}
                    ${m.pending ? `<span class="alo-c-chat__unans">unanswered</span>` : ""}
                  </span>
                </div>
                ${m.typing ? `<div class="alo-c-chat__typing" aria-hidden="true"><i></i><i></i><i></i></div>` : ""}
              </div>`).join("")}
          </div>
          <div class="alo-c-chat__input"><span>Message</span><span class="alo-c-chat__send">↑</span></div>
          <div class="alo-c-chat__disclosure">${K.escape(data.disclosure || "Demonstration — not a customer screenshot")}</div>
        </div>
      </div>
      <div class="alo-grain"></div>
    </div>`;

  const q = (s) => host.querySelector(s);
  const tl = gsap.timeline();
  const phone = q(".alo-c-chat__phone");

  gsap.set(phone, { opacity: 0, y: 40, scale: 0.98 });
  tl.to(phone, { opacity: 1, y: 0, scale: 1, duration: 0.85, ease: K.M.ease.settle }, 0.06);

  const copy = q(".alo-c-chat__copy");
  if (copy) {
    gsap.set(copy, { opacity: 0, y: 14 });
    tl.to(copy, { opacity: 1, y: 0, duration: 0.6, ease: K.M.ease.out }, 0.14);
  }

  /* Message timing. Each message owns a slot; a typing indicator occupies the
     slot before an outgoing message, which is what makes the exchange legible
     as a *sequence* rather than a list appearing at once. */
  let t = 0.5;
  const els = [...host.querySelectorAll(".alo-c-chat__msg")];
  els.forEach((el) => {
    gsap.set(el, { opacity: 0, y: 10 });
  });
  msgs.forEach((m, i) => {
    const el = els[i];
    const typingEl = el.querySelector(".alo-c-chat__typing");
    if (typingEl) gsap.set(typingEl, { opacity: 0 });
    if (m.typing) {
      tl.to(typingEl, { opacity: 1, duration: 0.18 }, t);
      // the dots pulse twice, then the message replaces them
      tl.to(typingEl.querySelectorAll("i"), { y: -3, duration: 0.24, stagger: 0.09, yoyo: true, repeat: 1, ease: K.M.ease.soft }, t);
      t += m.typing * 0.5;
      tl.to(typingEl, { opacity: 0, duration: 0.12 }, t);
      t += 0.12;
    }
    tl.to(el, { opacity: 1, y: 0, duration: 0.42, ease: K.M.ease.out }, t);
    t += 0.36 + (m.hold != null ? m.hold : 0.1);
  });

  /* The unanswered message gets a single quiet emphasis — the whole point of
     the scene in one beat. No colour change, no shake. */
  const pending = q(".alo-c-chat__msg.is-pending");
  if (pending) {
    const badge = pending.querySelector(".alo-c-chat__unans");
    if (badge) {
      gsap.set(badge, { opacity: 0 });
      tl.to(badge, { opacity: 1, duration: 0.35 }, t - 0.1);
    }
  }

  // A live "typing" shimmer on the input row so the frame is never dead.
  const send = q(".alo-c-chat__send");
  if (send) tl.fromTo(send, { opacity: 0.4 }, { opacity: 1, duration: 0.9, ease: K.M.ease.soft, yoyo: true, repeat: 1 }, 0.6);

  tl.to({}, { duration: Math.max(0.35, ctx.duration - tl.duration()) }, tl.duration());
  return tl;
}
