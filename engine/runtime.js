/* ==========================================================================
   Alomato runtime — builds the scene stack from plan.json and drives one
   master state that can be (a) played live in a browser preview or
   (b) deterministically seeked frame-by-frame for rendering.
   Every card mounts a PAUSED gsap timeline; nothing animates on its own.
   ========================================================================== */
(function () {
  const K = window.AloKit;
  const { CARDS } = window.__ALO_CARDS__;
  const gsap = window.gsap;

  const params = new URLSearchParams(location.search);
  const projectParam = params.get("project");
  // Cards resolve their own media through this.
  try { window.__ALO_PROJECT__ = projectParam || ""; } catch (e) { /* ignore */ }
  const renderMode = params.get("render") === "1";

  const state = { plan: null, scenes: [], duration: 0, captions: null, audio: null, direction: null };

  /* ---- The direction arrives here ---------------------------------------
     `plan.direction` (or `directionFile` → projects/<slug>/direction.json)
     carries exactly two kinds of decision: the COLOUR spec and the BRAND
     requirements. This function compiles them into design tokens on the
     document root BEFORE any scene mounts, so anything that renders is
     coloured by construction.

     There is no preset to fetch and no id to look up, and nothing here
     decides what a scene looks like — that is the authored scene's own
     business. If the plan carries no direction, the brand tokens in
     brand/tokens.css are the whole system, which is a legitimate (and
     honest) way to make a film. */
  async function loadDirection(plan) {
    if (!plan) return null;
    if (plan.direction && typeof plan.direction === "object") return plan.direction;
    const name = plan.directionFile || plan.direction;
    if (!name || typeof name !== "string") return null;
    try {
      const r = await fetch(`../projects/${projectParam}/${name}`, { cache: "no-store" });
      if (r.ok) return await r.json();
    } catch (e) { /* a missing file is a warning, not a crash */ }
    console.warn(`[alomato] direction "${name}" not found — using brand defaults`);
    return null;
  }

  async function applyDirection(plan) {
    const dir = await loadDirection(plan);
    if (!dir) return null;
    state.direction = dir;
    window.__ALO_DIRECTION__ = dir;
    const runtime = window.__ALO_DIRECTION_RUNTIME__;
    const applied = runtime && runtime.applyDirection ? runtime.applyDirection(dir) : null;
    return applied;
  }

  /* ---- Format → design scale --------------------------------------------
     1920x1080 is the design reference. A 9:16 frame gets a smaller absolute
     type scale (it is held closer) and tighter safe margins.               */
  function applyFormat(plan) {
    const w = plan.width, h = plan.height;
    const root = document.documentElement.style;
    const vertical = h > w;
    root.setProperty("--alo-canvas-w", w + "px");
    root.setProperty("--alo-canvas-h", h + "px");
    const square = Math.abs(w - h) < 0.02 * Math.max(w, h);
    if (vertical || square) {
      const k = 0.80;
      root.setProperty("--alo-t-display", 126 + "px");
      root.setProperty("--alo-t-h1", Math.round(104 * 0.86) + "px");
      root.setProperty("--alo-t-h2", Math.round(72 * 0.92) + "px");
      root.setProperty("--alo-t-h3", Math.round(52 * 0.94) + "px");
      root.setProperty("--alo-t-body", Math.round(38 * 0.9) + "px");
      root.setProperty("--alo-t-label", 24 + "px");
      root.setProperty("--alo-t-stat", 190 + "px");
      root.setProperty("--alo-t-mono", 22 + "px");
      root.setProperty("--alo-safe-x", "72px");
      root.setProperty("--alo-safe-y", "150px");
      root.setProperty("--alo-gutter", "72px");
      root.setProperty("--alo-caption-band", "15%");
    } else {
      root.setProperty("--alo-safe-x", "136px");
      root.setProperty("--alo-safe-y", "110px");
      root.setProperty("--alo-gutter", "136px");
      root.setProperty("--alo-caption-band", "0px");
    }
    // Indic type needs more leading on a phone held close. The token is read
    // by .alo-indic in brand.css, so it scales with the format like everything
    // else instead of being a per-card decision.
    root.setProperty("--alo-lh-indic", vertical ? "1.46" : "1.38");
    /* The format class is what every responsive composition rule keys off, so
       it must name the real shape rather than "not vertical". Square and
       portrait cards were previously unreachable: only landscape and vertical
       classes existed, and a 1:1 film got `fmt-landscape`. */
    const fmt = Math.abs(w - h) < 0.02 * Math.max(w, h) ? "fmt-square"
      : h > w ? "fmt-vertical" : "fmt-landscape";
    document.body.classList.add(fmt, `fmt-${w}x${h}`);
    /* The safe box as numbers. Cards that divide the frame into bands need the
       usable height, not the frame height — otherwise a band that fits 9:16
       overruns 1:1. Published once, here, so no card has to re-derive it. */
    const sx = parseFloat(root.getPropertyValue("--alo-safe-x")) || 72;
    const sy = parseFloat(root.getPropertyValue("--alo-safe-y")) || 110;
    root.setProperty("--alo-safe-w", `${w - sx * 2}px`);
    root.setProperty("--alo-safe-h", `${h - sy * 2}px`);
    state.format = fmt;
    state.vertical = vertical;
  }

  /* ---- Plan resolution --------------------------------------------------- */
  async function loadPlan() {
    let url = params.get("plan");
    if (!url && projectParam) url = `../projects/${projectParam}/plan.json`;
    if (!url) throw new Error("runtime: pass ?project=<slug> or ?plan=<url>");
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`runtime: cannot load plan (${res.status}) ${url}`);
    return res.json();
  }

  /* ---- Anchor resolution -------------------------------------------------
     Extended for narration-anchored scenes: {word:"midnight"} puts a scene on
     the syllable where that word is spoken. The words come from align/words.json
     (word level) or align/segments.json (phrase level, interpolated).        */
  const normTxt = (x) => String(x || "").toLowerCase().replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, "").trim();

  function resolveAnchor(at, anchors) {
    if (typeof at === "number") return at;
    if (typeof at === "string" && anchors && anchors[at] != null) return Number(anchors[at]);
    if (at && typeof at === "object") {
      if (at.anchor) {
        const base = anchors && anchors[at.anchor] != null ? anchors[at.anchor] : 0;
        return Number(base) + (at.offset || 0);
      }
      if (at.word || at.match || at.phrase) {
        const w = findSpoken(at.word || at.match || at.phrase, at);
        return w == null ? 0 : w + (at.offset || 0);
      }
    }
    return 0;
  }

  function findSpoken(query, opts = {}) {
    const words = state.words || [];
    if (!words.length) return null;
    const q = normTxt(query);
    const from = opts.from != null ? +opts.from : -Infinity;
    const nth = opts.nth || 0;
    const isPhrase = /\s/.test(q);
    if (isPhrase) {
      const parts = q.split(/\s+/).filter(Boolean);
      for (let i = 0; i < words.length; i++) {
        if (words[i].start < from) continue;
        let ok = true;
        for (let k = 0; k < parts.length; k++) {
          if (!words[i + k] || !words[i + k].norm.includes(parts[k])) { ok = false; break; }
        }
        if (ok) return words[i].start;
      }
      return null;
    }
    /* Containment only in one direction. Accepting `q.includes(w.norm)` let a
       query match a sliver of itself ("same" → "as", "asks" → "a"), which
       collapsed every anchored scene onto an early timestamp. */
    let hits = 0;
    for (const w of words) {
      if (w.start < from) continue;
      if (w.norm === q || (q.length >= 4 && w.norm.includes(q))) {
        if (hits++ >= nth) return w.start;
      }
    }
    if (q.length >= 4) {
      hits = 0;
      for (const w of words) {
        if (w.start < from) continue;
        if (w.norm.length >= 3 && q.includes(w.norm)) {
          if (hits++ >= nth) return w.start;
        }
      }
    }
    return null;
  }

  function buildWordIndex(plan) {
    if (plan._words && plan._words.length) {
      return plan._words.map((x) => ({
        text: x.text || x.word, start: +x.start, end: +x.end,
        norm: normTxt(x.text || x.word),
      })).filter((x) => Number.isFinite(x.start));
    }
    if (plan._segments && plan._segments.length) {
      const out = [];
      for (const seg of plan._segments) {
        const parts = String(seg.text || "").split(/\s+/).filter(Boolean);
        const dur = Math.max(0.1, +seg.end - +seg.start);
        parts.forEach((t, k) => {
          const start = +seg.start + (dur * k) / parts.length;
          out.push({ text: t, start, end: start + dur / parts.length, norm: normTxt(t) });
        });
      }
      return out;
    }
    return [];
  }

  /* ---- Transition parsing ------------------------------------------------
     A transition belongs to the INCOMING scene ("how do I arrive?"). Accepts
     the old {type:"dissolve",duration} object, or the v2 shorthand:
       "cut"  "dissolve"  "wipe:left:0.55"  "scale:0.5"  "mask:up:0.6"
       "push:up:0.7"  "iris:0.7"
     A bare string with no duration gets the sensible default for its kind. */
  /* The available transitions and their default durations — tools, not a
     recommendation. Which transition a scene uses, and why, is decided per
     beat by whoever authored the scene. `form` is the brand's own transition
     (the seed closes and opens); the rest are ordinary cuts and moves. */
  const TRANSITION_DEFAULTS = { form: 0.8, cut: 0, dissolve: 0.34, wipe: 0.55, scale: 0.55, mask: 0.6, push: 0.7, iris: 0.7 };
  function parseTransition(t) {
    if (!t) return null;
    if (typeof t === "object") {
      if (!t.type || t.type === "cut") return null;
      return { type: t.type, dir: t.dir || "left", dur: t.duration != null ? t.duration : (TRANSITION_DEFAULTS[t.type] ?? 0.4) };
    }
    const [type, dir, dur] = String(t).split(":");
    if (!TRANSITION_DEFAULTS[type] && TRANSITION_DEFAULTS[type] !== 0) return null;
    if (type === "cut") return null;
    return { type, dir: dir || "left", dur: dur ? parseFloat(dur) : TRANSITION_DEFAULTS[type] };
  }

  function buildSceneList(plan) {
    const anchors = plan.anchors || {};
    const list = (plan.scenes || []).map((s, i) => ({
      ...s,
      index: i,
      start: Math.max(0, resolveAnchor(s.at, anchors)),
    })).sort((a, b) => a.start - b.start || a.index - b.index);

    const total = state.duration;
    list.forEach((s, i) => {
      const next = list[i + 1];
      s.end = next ? Math.min(next.start, total) : total;
      s.len = Math.max(0.04, s.end - s.start);
      s.tr = parseTransition(s.transition);
    });
    // Scenes that start past the audio (authoring mistake) are flagged, not hidden.
    list.forEach((s) => { if (s.start >= total - 0.01) s.overrun = true; });
    return list;
  }

  /* ---- Caption layer -----------------------------------------------------
     Word-level burned-in captions driven by the alignment file.             */
  /* ---- Caption pagination ------------------------------------------------
     A caption page that ends mid-clause ("… we replaced / the remembering. A
     system / answers in …") makes the viewer re-read the line to find the
     sentence, and it is the tell of a naive word-count split. Break priority:
       1. sentence punctuation  (".", "?", "!", "…" — strongest, always taken)
       2. clause punctuation    (",", ":", ";", "—")
       3. a real pause in the audio (>= 0.26s gap)
       4. a safe word boundary  (never after an article/preposition/conjunction)
     The page still never exceeds maxWords, and a page is never left with a
     1-word orphan.                                                            */
  const STOPWORDS = new Set("a an the of to in on and but or so that is are was were at for with by as it its we our my your their this these those".split(" "));
  function boundaryKind(words, i) {
    // break AFTER words[i]
    const w = words[i];
    const next = words[i + 1];
    if (!next) return 0;
    if (/[.?!…]$/.test(w.text)) return 4;
    if (/[,;:—–-]$/.test(w.text)) return 3;
    if (next.start - w.end >= 0.26) return 2;
    if (STOPWORDS.has(w.text.toLowerCase().replace(/[^\p{L}']/gu, ""))) return 0;
    return 1;
  }
  function paginate(words, maxWords) {
    const pages = [];
    let start = 0;
    while (start < words.length) {
      let end = Math.min(start + maxWords, words.length) - 1;
      if (end < words.length - 1) {
        // look back up to 3 words for a better place to stop
        let best = end, bestKind = boundaryKind(words, end);
        for (let i = end; i >= Math.max(start + 1, end - 3); i--) {
          const k = boundaryKind(words, i);
          if (k > bestKind) { best = i; bestKind = k; }
          if (bestKind === 4) break;
        }
        end = best;
      }
      if (end - start < 1 && end < words.length - 1) end = Math.min(start + 1, words.length - 1);
      pages.push(words.slice(start, end + 1));
      start = end + 1;
    }
    return pages;
  }

  function buildCaptions(plan) {
    const cfg = plan.captions;
    if (!cfg || !cfg.enabled || !plan._words || !plan._words.length) return null;
    const layer = K.el("div", "alo-captions");
    const maxWords = cfg.maxWords || 6;
    const words = plan._words;

    const pages = paginate(words, maxWords);

    const box = K.el("div", "alo-captions__box");
    pages.forEach((p) => {
      const row = K.el("div", "alo-captions__row");
      p.forEach((w) => {
        const s = K.el("span", "alo-captions__w", K.escape(w.text));
        s.dataset.start = w.start;
        s.dataset.end = w.end;
        row.appendChild(s);
      });
      const wrap = K.el("div", "alo-captions__page");
      wrap.dataset.start = p[0].start;
      wrap.dataset.end = p[p.length - 1].end;
      wrap.appendChild(row);
      box.appendChild(wrap);
    });
    layer.appendChild(box);
    return { layer, pages: [...box.children], style: cfg.style || "word" };
  }

  function seekCaptions(t) {
    const c = state.captions;
    if (!c) return;
    let active = null;
    for (const p of c.pages) {
      const s = +p.dataset.start, e = +p.dataset.end;
      if (t >= s - 0.06 && t <= e + 0.10) { active = p; break; }
    }
    /* A page change is a dip, not a hard swap: flag the box so ink scenes can
       fade the outgoing line out under the incoming one (see player.css). */
    if (active !== c._activePage) {
      c._activePage = active;
      c._swapUntil = t + 0.12;
    }
    c.layer.querySelector(".alo-captions__box").classList.toggle("is-swapping", t < (c._swapUntil || -1));

    for (const p of c.pages) {
      const on = p === active;
      p.style.display = on ? "block" : "none";
      if (on) {
        [...p.querySelectorAll(".alo-captions__w")].forEach((w) => {
          const s = +w.dataset.start, e = +w.dataset.end;
          w.classList.toggle("is-on", t >= s - 0.02);
          w.classList.toggle("is-current", t >= s - 0.02 && t <= e + 0.05);
        });
      }
    }
  }

  /* ---- Mount ------------------------------------------------------------- */
  /* A scene is either AUTHORED (its own `source` module — the video agent
     wrote this beat's picture itself) or a LIBRARY COMPONENT (a `card` or
     `component` — a tool, chosen by whoever authored the plan). Nothing here
     supplies a default look: a scene with neither is an error, because a
     silent fallback is how a film ends up looking like the last one. */
  function resolveComposition(scene) {
    /* Legacy plans may still name a composition for a library card. Authored
       scenes decide their own layout inside their own source. */
    if (scene.composition) return scene.composition;
    if (scene.data && scene.data.composition) return scene.data.composition;
    return null;
  }

  async function mountCard(scene, host) {
    const ctx = {
      K, gsap, plan: state.plan, scene,
      duration: scene.len,
      vertical: state.vertical,
      width: state.plan.width, height: state.plan.height,
      helpers: {},
    };

    /* Authored scene: import the module the plan names and let it build its
       own picture. The contract is the same as a card's: a default export
       (host, data, ctx) that returns a paused gsap timeline (or null for a
       static frame), deterministic under seek — no wall clock, no unseeded
       randomness, no CSS transitions fighting the seek. */
    if (scene.source) {
      const mod = await import(`../projects/${projectParam}/${scene.source}`);
      const fn = mod.default;
      if (typeof fn !== "function")
        throw new Error(`scene "${scene.id}": source "${scene.source}" has no default export function`);
      ctx.helpers = mod;
      const tl = fn(host, scene.data || {}, ctx);
      const out = tl && typeof tl.time === "function" ? tl : gsap.timeline();
      if (out.pause) out.pause();
      /* Boxed: a GSAP timeline is a thenable (it has `.then`, for completion
         callbacks). Returning it straight from an async function would make
         the await adopt it — and a paused timeline never "completes", so the
         mount would hang forever waiting for a tween that is intentionally
         frozen at frame 0. */
      return { tl: out };
    }

    const name = scene.card || scene.component;
    if (!name)
      throw new Error(`scene "${scene.id}" carries no source (authored) and no card/component (library) — nothing to mount`);
    const card = CARDS[name];
    if (!card) throw new Error(`unknown card "${name}" — see library/CARDS.md`);
    ctx.helpers = { default: card };
    const comp = resolveComposition(scene);
    if (comp) {
      scene.data = { ...(scene.data || {}) , composition: comp };
      scene.composition = comp;
    }
    const tl = card(host, scene.data || {}, ctx);
    // Cards return a paused timeline. If one forgets, pause it here so the
    // mount loop never waits on (or fights) GSAP's own ticker. Boxed for the
    // same reason as the source path: GSAP timelines are thenables.
    const out = tl && typeof tl.time === "function" ? tl : gsap.timeline();
    if (out.pause) out.pause();
    return { tl: out };
  }

  async function build() {
    const plan = await loadPlan();
    state.plan = plan;

    // Alignment files serve both captions and word-level anchors, so they are
    // loaded whenever they exist, not only when captions are on.
    try {
      const w = await fetch(`../projects/${projectParam}/align/words.json`, { cache: "no-store" });
      if (w.ok) plan._words = (await w.json()).words || [];
      else {
        const sg = await fetch(`../projects/${projectParam}/align/segments.json`, { cache: "no-store" });
        if (sg.ok) plan._segments = (await sg.json()).segments || [];
      }
    } catch (e) { /* alignment is optional */ }

    /* The direction is applied BEFORE the format, and before any scene mounts:
       it sets its own ground and ink, and applyFormat() then scales the type
       for the format on top of it. Order matters here — doing it after the
       format would let the format's defaults win the cascade. */
    await applyDirection(plan);
    applyFormat(plan);
    state.duration = Number(plan.duration || 0);
    if (!state.duration) throw new Error("runtime: plan.duration is required");

    const stage = document.getElementById("alo-stage");
    stage.style.width = plan.width + "px";
    stage.style.height = plan.height + "px";

    state.words = buildWordIndex(plan);
    state.scenes = buildSceneList(plan);

    /* Fonts BEFORE mount. Cards that measure their own lines (K.splitLines)
       need the real typeface on the first paint; measuring with a fallback
       font groups the words into the wrong lines and the masks then behave
       like a strobe. On the old order this was a silent typographic bug. */
    const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);
    await withTimeout(Promise.all([400, 600, 700, 800].map((w) =>
      document.fonts.load(`${w} 40px "Plus Jakarta Sans"`).catch(() => {}))), 6000);
    await withTimeout(document.fonts.load('700 40px "Noto Sans Malayalam"').catch(() => {}), 6000);

    for (const scene of state.scenes) {
      const section = K.el("section", "alo-scene");
      /* Mounted laid out but invisible: a hidden element reports zero size and
         every measurement in a card (fitText, splitLines, balance) silently
         returns a lie. Visibility keeps the box, so measurement is real. */
      section.style.display = "block";
      section.style.visibility = "hidden";
      section.dataset.scene = scene.id || `s${scene.index}`;
      section.dataset.index = String(scene.index);
      const inner = K.el("div", "alo-scene__inner");
      section.appendChild(inner);
      stage.appendChild(section);
      scene.node = section;
      scene.inner = inner;
      window.__aloScene = scene.id || scene.card || scene.source;
      scene.tl = (await mountCard(scene, inner)).tl;
      void section.offsetHeight;
      section.style.visibility = "";
      section.style.display = "none";
      // Camera push (very small). Communicates "a lens is looking at this".
      if (scene.camera && scene.camera.push) {
        const p = scene.camera.push;
        scene.camTl = gsap.timeline()
          .fromTo(inner, { scale: 1 }, { scale: 1 + p, duration: scene.len, ease: "none" }, 0);
      }
    }

    state.captions = buildCaptions(plan);
    if (state.captions) {
      state.captions.layer.classList.toggle("is-block", state.captions.style === "block");
      state.captions.layer.classList.toggle("is-pill", state.captions.style === "pill");
      // The layer lives inside the frame (so it scales with the canvas) and is
      // switched on here — CSS alone cannot know whether captions were asked for.
      document.getElementById("alo-frame").appendChild(state.captions.layer);
      document.body.dataset.captions = "1";
    }

    if (plan.audio && !renderMode) {
      const a = document.createElement("audio");
      a.src = `../projects/${projectParam}/${plan.audio}`;
      a.preload = "auto";
      state.audio = a;
    }

    // Images still need decoding before the first capture.
    await withTimeout(Promise.all([...document.images].map((img) => img.decode().catch(() => {}))), 4000);
    seek(0);
    window.__alo = {
      duration: state.duration, plan, scenes: state.scenes,
      seek, play, pause, ready: true,
    };
    document.body.dataset.ready = "1";
  }

  /* ---- Timeline seek ----------------------------------------------------- */
  function activeIndex(t) {
    let idx = 0;
    for (let i = 0; i < state.scenes.length; i++) {
      if (state.scenes[i].start <= t + 1e-6) idx = i; else break;
    }
    return idx;
  }

  /* ---- Scene entry motion ------------------------------------------------
     The transition is computed, not tweened: for any seek time we know
     exactly where the incoming and outgoing scenes sit. That is what makes a
     frame reproducible — a tween would depend on playback path.            */
  function applyTransition(el, tr, p) {
    // p: 0 → arriving, 1 → arrived. Opaque, unmoved frame at p = 1.
    if (!tr) { el.style.transform = ""; el.style.clipPath = ""; el.style.opacity = "1"; return; }
    const e = 1 - Math.pow(1 - p, 3); // same settle the kit uses
    let tf = "", clip = "", op = 1;
    switch (tr.type) {
      case "dissolve":
        op = e; break;
      case "scale": {
        const from = parseFloat(tr.dir) || 0.94;
        tf = `scale(${from + (1 - from) * e})`; op = e; break;
      }
      case "wipe": {
        const pct = (1 - e) * 100;
        const dir = tr.dir || "left";
        const ins = dir === "left" ? `inset(0 ${pct}% 0 0)`
          : dir === "right" ? `inset(0 0 0 ${pct}%)`
          : dir === "up" ? `inset(0 0 ${pct}% 0)`
          : `inset(${pct}% 0 0 0)`;
        clip = ins; break;
      }
      case "mask": {
        const pct = (1 - e) * 100;
        const dir = tr.dir || "up";
        clip = dir === "up" ? `inset(${pct}% 0 0 0)`
          : dir === "down" ? `inset(0 0 ${pct}% 0)`
          : dir === "left" ? `inset(0 ${pct}% 0 0)`
          : `inset(0 0 0 ${pct}%)`;
        break;
      }
      case "push": {
        const d = 100 * (1 - e);
        const dir = tr.dir || "up";
        tf = dir === "up" ? `translateY(${d}%)` : dir === "down" ? `translateY(${-d}%)`
          : dir === "left" ? `translateX(${d}%)` : `translateX(${-d}%)`;
        op = Math.min(1, e * 1.6); break;
      }
      case "iris": {
        const r = 150 * e;
        clip = `circle(${r}% at 50% 50%)`; break;
      }
      default: break;
    }
    el.style.transform = tf;
    el.style.clipPath = clip;
    el.style.opacity = String(op);
  }

  /* ---- The form transition ----------------------------------------------
     A scene-swap is the moment a film most easily becomes a slideshow, because
     the fallback vocabulary is a dissolve or a wipe — neither of which means
     anything. A film may put a SEAM between two ideas — the brand seed closing
     and opening, an iris, a band, a column — but only by choosing one. With no
     motif the transition is a cut: no shape is volunteered onto films that
     never asked for it.

     It is a computed overlay, not a tween, for the same reason every other
     transition here is computed: any frame must be reproducible from its time
     alone.

     The SVG is built once per transition and reused, so seeking never
     allocates. */
  const FORM_NS = "http://www.w3.org/2000/svg";
  function formOverlay(tr) {
    if (tr.__el) return tr.__el;
    const wrap = document.createElement("div");
    wrap.className = "alo-tr-form";
    wrap.style.cssText = "position:absolute;inset:0;z-index:9;pointer-events:none;display:none";
    const el = document.createElementNS(FORM_NS, "svg");
    el.setAttribute("viewBox", "-50 -28.125 100 56.25");
    el.setAttribute("preserveAspectRatio", "xMidYMid slice");
    el.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    const body = document.createElementNS(FORM_NS, "path");
    body.setAttribute("fill", "var(--alo-ink, #1A0806)");
    const edge = document.createElementNS(FORM_NS, "path");
    edge.setAttribute("fill", "none");
    edge.setAttribute("stroke", "rgba(232,120,90,.95)");
    edge.setAttribute("stroke-width", "0.55");
    edge.setAttribute("stroke-linejoin", "round");
    el.appendChild(body); el.appendChild(edge);
    wrap.appendChild(el);
    (document.getElementById("alo-stage") || document.body).appendChild(wrap);
    tr.__el = wrap;
    tr.__body = body;
    tr.__edge = edge;
    return wrap;
  }

  /* A rounded square with one cut corner, drawn at an arbitrary half-size.
     Kept here rather than imported so the runtime never depends on the card
     library — the transition must work even for a plan with no motion cards. */
  function seedPath(half) {
    /* A rounded square with ONE CHAMFERED CORNER — the brand form, drawn at an
       arbitrary half-size.
       The first version of this walked round the outline in the wrong order and
       connected the top-right cut to the bottom-left corner, which renders as a
       diagonal wedge: visually a wipe with a rounded end, i.e. exactly the
       generic transition this was supposed to replace. The outline must be
       traced corner by corner, in order, with only the top-right corner cut. */
    const s = half;
    const r = Math.min(s * 0.26, s);      // corner radius
    const c = Math.min(s * 0.34, s);      // chamfer size
    return [
      `M ${-s + r} ${-s}`,
      `L ${s - c} ${-s}`,                 // top edge, stopping at the chamfer
      `L ${s} ${-s + c}`,                 // the chamfer itself
      `L ${s} ${s - r}`,                  // right edge
      `A ${r} ${r} 0 0 1 ${s - r} ${s}`,  // bottom-right, rounded
      `L ${-s + r} ${s}`,                 // bottom edge
      `A ${r} ${r} 0 0 1 ${-s} ${s - r}`, // bottom-left, rounded
      `L ${-s} ${-s + r}`,                // left edge
      `A ${r} ${r} 0 0 1 ${-s + r} ${-s}`,// top-left, rounded
      "Z",
    ].join(" ");
  }

  /* ---- Seam motifs ------------------------------------------------------
     A transition is a seam between two ideas, so the seam should be drawn
     from the same geometry the film uses — not one fixed rounded square.
     Each motif is a closed path at an arbitrary half-size h, filled over the
     outgoing scene and opened onto the incoming one with the same coverage
     curve. The motif is chosen from the INCOMING scene: a radial scene opens
     with an iris, a left-column scene parts on a vertical seam, a field scene
     opens as a band, and a scene that declares nothing gets a cut — no shape.
     That makes the transition speak about the thing it is revealing rather
     than stamping one look across every seam in every film. */
  function seamPath(h, motif) {
    const s = Math.max(h, 0.001);
    const r = Math.min(s * 0.26, s);
    switch (motif) {
      case "iris": {                       // a circle opening — radial scenes
        return `M ${-s} 0 A ${s} ${s} 0 1 0 ${s} 0 A ${s} ${s} 0 1 0 ${-s} 0 Z`;
      }
      case "band": {                       // a horizontal band — field/rows
        const t = s * 0.44;
        return [
          `M ${-s * 1.6} ${-t}`, `L ${s * 1.6} ${-t}`,
          `L ${s * 1.6} ${t}`, `L ${-s * 1.6} ${t}`, "Z",
        ].join(" ");
      }
      case "column": {                     // a vertical seam — column scenes
        const t = s * 0.44;
        return [
          `M ${-t} ${-s * 1.6}`, `L ${t} ${-s * 1.6}`,
          `L ${t} ${s * 1.6}`, `L ${-t} ${s * 1.6}`, "Z",
        ].join(" ");
      }
      case "arc": {                        // an arc sweeping across
        return [
          `M ${-s} ${s * 0.5}`, `A ${s} ${s} 0 0 1 ${s} ${s * 0.5}`,
          `L ${s} ${s * 1.4}`, `L ${-s} ${s * 1.4}`, "Z",
        ].join(" ");
      }
      case "wedge": {                      // a chamfered wedge — diagonal
        return [
          `M ${-s} ${-s}`, `L ${s * 0.55} ${-s}`, `L ${s} ${-s * 0.55}`,
          `L ${s} ${s}`, `L ${-s} ${s}`, "Z",
        ].join(" ");
      }
      case "seed": {                       // the brand form — a film's CHOICE
        return seedPath(h);
      }
      case "cut":
      default: {
        /* No seam. A shape imposed on every cut is a style stamping itself
           onto films that never asked for it: the default cut is a cut.
           A seam (seed, iris, band, column, arc, wedge) exists to be chosen
           — by the film, for the scene it reveals. */
        return null;
      }
    }
  }

  /* Which motif a scene asks for. Explicit `transition.motif` wins; otherwise
     it is derived from the incoming scene's composition, so the seam belongs
     to what it reveals. A scene that names nothing gets NO seam — a clean cut.
     Legacy compositions still map to a seam motif so old plans render as they
     did; a new film chooses its seams (or chooses cuts) per beat. The brand
     seed is available as `motif: "seed"` — it is never volunteered. */
  const MOTIF_FOR_COMP = {
    radial: "iris", field: "band", "stacked-rows": "band",
    "left-column": "column", "right-column": "column",
    "lower-third": "seed", "top-band": "band", "split-diagonal": "wedge",
    "off-centre-focal": "arc", "frame-in-frame": "seed",
    "full-bleed": "arc", planar: "wedge",
  };
  function motifFor(scene, tr) {
    if (tr && tr.motif) return tr.motif;
    const c = scene && (scene.composition || (scene.data && scene.data.composition));
    if (c && MOTIF_FOR_COMP[c]) return MOTIF_FOR_COMP[c];
    return "cut";
  }

  function applyFormTransition(tr, p) {
    /* p: 0 = overlay fully open (scene change happens here), 1 = gone.
       The visible half of the transition is the *closing* of the form over the
       outgoing scene and its *opening* onto the new one, so the peak coverage
       sits at the scene boundary. */
    const el = formOverlay(tr);
    /* The direction parameter moves where the form peaks, so the same
       transition can be phrased differently scene to scene. */
    const DIRS = { left: [-0.16, 0], right: [0.16, 0], up: [0, -0.14], down: [0, 0.14], center: [0, 0] };
    const [dx, dy] = DIRS[tr.dir] || DIRS.center;
    const x = dx, y = dy;
    /* Coverage curve: small at both ends, maximum at the cut. */
    const grow = p < 0.5 ? p / 0.5 : (1 - p) / 0.5;
    const eased = grow * grow * (3 - 2 * grow); // smoothstep
    const half = 0.6 + eased * 30;
    if (p <= 0.001 || p >= 0.999) { el.style.display = "none"; tr.__shown = false; return; }
    const d = seamPath(half, tr.__motif || "cut");
    if (d == null) { el.style.display = "none"; tr.__shown = false; return; }
    tr.__shown = true;
    el.style.display = "block";
    tr.__body.setAttribute("d", d);
    tr.__edge.setAttribute("d", d);
    tr.__body.setAttribute("transform", `translate(${x * 70} ${y * 70})`);
    tr.__edge.setAttribute("transform", `translate(${x * 70} ${y * 70})`);
  }

  function seek(t) {
    t = Math.max(0, Math.min(state.duration, t));
    const idx = activeIndex(t);
    const cur = state.scenes[idx];
    const prev = state.scenes[idx - 1];

    state.scenes.forEach((s, i) => {
      let visible = i === idx;
      if (!visible) {
        // The outgoing scene stays painted while the incoming one arrives —
        // otherwise a wipe reveals the background instead of the next shot.
        /* The outgoing scene stays painted only while the NEXT scene's
           transition is actually in progress. The time bound must test against
           that scene's start — without `t >= incoming.start` any later scene
           carrying a transition keeps every earlier scene on screen for the
           whole film, stacked on top of each other. */
        const incoming = state.scenes[i + 1];
        if (incoming && incoming.tr && t >= incoming.start && t < incoming.start + incoming.tr.dur) visible = true;
      }
      s.node.style.display = visible ? "block" : "none";
    });

    if (!cur) return;
    const local = Math.min(t - cur.start, cur.len);

    /* Every scene's own arrival overlay is hidden first, so only the active
       transition is ever painted. Without this a `form` overlay stays on screen
       after its transition has finished. */
    state.scenes.forEach((sc) => {
      if (sc.tr && sc.tr.__el && sc !== cur) sc.tr.__el.style.display = "none";
    });

    // Incoming scene: restore its resting state, then apply the arrival.
    if (cur.tr && local < cur.tr.dur) {
      s_restore(cur.node);
      if (cur.tr.type === "form") {
        /* the seam's motif belongs to the INCOMING scene's composition */
        if (!cur.tr.__motif) cur.tr.__motif = motifFor(cur, cur.tr);
        /* The form transition is an overlay above both scenes. The scene itself
           must be fully opaque behind it, or the outgoing scene shows through
           the closing form and the swap reads as a dissolve. */
        cur.node.style.transform = "";
        cur.node.style.clipPath = "";
        cur.node.style.opacity = "1";
        applyFormTransition(cur.tr, Math.max(0, Math.min(1, local / cur.tr.dur)));
      } else {
        applyTransition(cur.node, cur.tr, Math.max(0, Math.min(1, local / cur.tr.dur)));
      }
    } else {
      if (cur.tr && cur.tr.__el) cur.tr.__el.style.display = "none";
      if (cur.node.style.transform || cur.node.style.clipPath || cur.node.style.opacity !== "1") {
        s_restore(cur.node);
      }
    }

    // Outgoing scene: hold its last frame still. No exit motion — an exit
    // animation competing with an entrance is the classic template tell.
    if (prev && prev.node.style.display !== "none") {
      s_restore(prev.node);
      if (prev.tl && prev.tl.duration() > 0) prev.tl.time(Math.min(prev.len, prev.tl.duration()));
      if (prev.camTl) prev.camTl.time(prev.len);
    }

    /* Captions on an ink card invert, or the film's darkest scenes lose their
       words. Tracked per scene, not per caption page. */
    const onInk = cur && cur.data && cur.data.tone === "ink";
    document.body.classList.toggle("alo-on-ink", !!onInk);

    if (cur.tl && cur.tl.duration() > 0) cur.tl.time(Math.min(local, cur.tl.duration()));
    if (cur.camTl) cur.camTl.time(local);
    seekCaptions(t);
  }

  /* Only touch the style when it is dirty: writing the same transform every
     frame forces a compositor update and costs capture speed. */
  function s_restore(el) {
    if (el.style.transform) el.style.transform = "";
    if (el.style.clipPath) el.style.clipPath = "";
    if (el.style.opacity !== "1") el.style.opacity = "1";
  }

  /* ---- Live playback (preview only) ------------------------------------- */
  let raf = null, startedAt = 0, pausedAt = 0, playing = false;
  function tick() {
    const t = (performance.now() - startedAt) / 1000;
    if (t >= state.duration) { seek(state.duration); pause(); return; }
    seek(t);
    raf = requestAnimationFrame(tick);
  }
  function play(from) {
    if (state.audio) { state.audio.currentTime = from != null ? from : pausedAt; state.audio.play().catch(() => {}); }
    startedAt = performance.now() - (from != null ? from : pausedAt) * 1000;
    playing = true; cancelAnimationFrame(raf); tick();
  }
  function pause() {
    playing = false; cancelAnimationFrame(raf);
    if (state.audio) { pausedAt = state.audio.currentTime; state.audio.pause(); }
    else pausedAt = lastSeek;
  }
  let lastSeek = 0;
  const _seek = seek;
  seek = (t) => { lastSeek = t; _seek(t); };

  /* ---- Preview chrome ---------------------------------------------------- */
  function previewChrome() {
    const bar = K.el("div", "alo-preview-bar");
    bar.innerHTML = `
      <button class="alo-pb-btn" data-act="play">Play</button>
      <input class="alo-pb-range" type="range" min="0" max="${state.duration}" step="0.01" value="0">
      <span class="alo-pb-time">0.00 / ${state.duration.toFixed(2)}s</span>`;
    document.body.appendChild(bar);
    const range = bar.querySelector(".alo-pb-range");
    const time = bar.querySelector(".alo-pb-time");
    const btn = bar.querySelector(".alo-pb-btn");
    range.addEventListener("input", () => { pause(); seek(+range.value); });
    btn.addEventListener("click", () => {
      if (playing) { pause(); btn.textContent = "Play"; }
      else { play(+range.value); btn.textContent = "Pause"; }
    });
    document.addEventListener("keydown", (e) => {
      if (e.code === "Space") { e.preventDefault(); btn.click(); }
      if (e.code === "ArrowRight") { pause(); seek(Math.min(state.duration, lastSeek + 1 / 30)); }
      if (e.code === "ArrowLeft") { pause(); seek(Math.max(0, lastSeek - 1 / 30)); }
    });
    setInterval(() => {
      range.value = String(lastSeek);
      time.textContent = `${lastSeek.toFixed(2)} / ${state.duration.toFixed(2)}s`;
    }, 100);
  }

  window.__aloStage = "boot";
  build().then(() => {
    window.__aloStage = "mounted";
    if (!renderMode) previewChrome();
  }).catch((err) => {
    window.__aloStage = "error: " + err.message;
    document.body.dataset.error = err.message;
    const box = document.createElement("pre");
    box.style.cssText = "position:fixed;inset:0;background:#2E0D08;color:#fff;font:16px monospace;padding:40px;z-index:9999;white-space:pre-wrap";
    box.textContent = "Alomato runtime error\n\n" + err.message + "\n\n" + (err.stack || "");
    document.body.appendChild(box);
    console.error(err);
  });
})();
