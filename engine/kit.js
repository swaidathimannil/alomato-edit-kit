/* ==========================================================================
   Alomato kit.js — browser-side helpers shared by every card and scene.
   Exposes window.AloKit. No external dependency except GSAP.
   ========================================================================== */
(function () {
  const gsap = window.gsap;
  const K = {};

  K.gsap = gsap;

  /* Cards may reference files inside the project (media, stills). The renderer
     passes the slug in via window.__ALO_PROJECT__; falling back to the query
     string keeps the gallery/preview pages working unchanged. */
  K.projectUrl = (rel) => {
    const slug = (typeof window !== "undefined" && window.__ALO_PROJECT__)
      || new URLSearchParams(location.search).get("project") || "";
    return `../projects/${slug}/${String(rel).replace(/^\/+/, "")}`;
  };

  /* ---- Motion signature -------------------------------------------------
     Two eases only. Consistent motion is what makes a kit feel authored.
     enter : fast out, soft settle      exit : linear-ish, quick, no bounce     */
  K.EASE = { enter: "power3.out", exit: "power2.in", settle: "expo.out", drift: "sine.inOut" };
  K.DUR = { enter: 0.55, exit: 0.30, stagger: 0.09, hold: 0.4 };

  /* ---- DOM helpers ------------------------------------------------------ */
  K.el = (tag, cls, html) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  };
  K.escape = (s) =>
    String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  /* Minimal, safe rich text: **bold** -> red-deep emphasis, *italic* -> <em>,
     and __underline__ -> brand mark. Everything else is escaped. */
  K.rich = (s) => {
    let out = K.escape(s);
    out = out.replace(/__([^_]+)__/g, '<span class="alo-mark">$1</span>');
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong class="alo-strong">$1</strong>');
    out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    return out;
  };

  /* ---- Text splitting & reveal ----------------------------------------- */
  K.splitWords = (root) => {
    const nodes = [];
    const walk = (node) => {
      [...node.childNodes].forEach((child) => {
        if (child.nodeType === 3) {
          if (!child.textContent.trim()) return;
          const frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach((chunk) => {
            if (!chunk) return;
            if (/^\s+$/.test(chunk)) { frag.appendChild(document.createTextNode(" ")); return; }
            const w = document.createElement("span");
            w.className = "alo-word";
            const inner = document.createElement("span");
            inner.className = "alo-word__in";
            inner.textContent = chunk;
            w.appendChild(inner);
            frag.appendChild(w);
            nodes.push(inner);
          });
          node.replaceChild(frag, child);
        } else if (child.nodeType === 1 && !child.classList.contains("alo-word")) {
          walk(child);
        }
      });
    };
    walk(root);
    return nodes;
  };

  /* Word-by-word rise. The kit's default headline entrance. */
  K.revealWords = (target, at, opts = {}) => {
    const words = K.splitWords(target);
    const d = opts.duration || 0.62;
    const each = opts.stagger != null ? opts.stagger : K.DUR.stagger;
    if (!words.length) return null;
    gsap.set(words, { yPercent: 108, opacity: 0 });
    gsap.set(words.map((w) => w.parentNode), { overflow: "hidden", display: "inline-block", verticalAlign: "top" });
    const tl = gsap.timeline();
    tl.to(words, { yPercent: 0, opacity: 1, duration: d, ease: opts.ease || K.EASE.enter, stagger: each }, at || 0);
    return tl;
  };

  /* Fade-and-rise for a single block (body copy, labels, cards). */
  K.rise = (target, at, opts = {}) => {
    const tl = gsap.timeline();
    tl.fromTo(target,
      { y: opts.y != null ? opts.y : 26, opacity: 0 },
      { y: 0, opacity: 1, duration: opts.duration || 0.55, ease: opts.ease || K.EASE.enter }, at || 0);
    return tl;
  };

  /* Line mask reveal for a headline written as separate lines. */
  K.revealLines = (target, at, opts = {}) => {
    const lines = [...target.children];
    if (!lines.length) return K.revealWords(target, at, opts);
    gsap.set(lines, { yPercent: 104, opacity: 0 });
    gsap.set(target, { overflow: "visible" });
    const tl = gsap.timeline();
    tl.to(lines, { yPercent: 0, opacity: 1, duration: 0.72, ease: K.EASE.enter,
      stagger: opts.stagger != null ? opts.stagger : 0.11 }, at || 0);
    return tl;
  };

  /* Exit for anything — quick, no bounce. */
  K.out = (target, at, opts = {}) => {
    const tl = gsap.timeline();
    tl.to(target, { opacity: 0, y: opts.y != null ? opts.y : -18,
      duration: opts.duration || K.DUR.exit, ease: K.EASE.exit }, at || 0);
    return tl;
  };

  /* Draw an SVG path or stroke a rule in. */
  K.drawLine = (target, at, opts = {}) => {
    const tl = gsap.timeline();
    tl.fromTo(target, { scaleX: 0 }, { scaleX: 1, transformOrigin: "left center",
      duration: opts.duration || 0.7, ease: opts.ease || K.EASE.settle }, at || 0);
    return tl;
  };

  /* Number counter. Writes formatted text; deterministic when sought. */
  K.count = (node, to, at, opts = {}) => {
    const from = opts.from != null ? opts.from : 0;
    const dec = opts.decimals != null ? opts.decimals : 0;
    const dur = opts.duration || 0.9;
    const prefix = opts.prefix || "";
    const suffix = opts.suffix || "";
    const obj = { v: from };
    const write = () => {
      const n = dec ? obj.v.toFixed(dec) : Math.round(obj.v).toLocaleString("en-US");
      node.textContent = prefix + n + suffix;
    };
    write();
    const tl = gsap.timeline();
    tl.to(obj, { v: to, duration: dur, ease: opts.ease || "power2.out", onUpdate: write }, at || 0);
    return tl;
  };

  /* ---- Layout helpers --------------------------------------------------- */
  /* Shrink a text block until it fits its box — prevents overflow at any copy
     length. Deterministic: runs at mount, before the first captured frame. */
  K.fitText = (node, opts = {}) => {
    const maxH = opts.maxH || node.parentElement.clientHeight;
    const maxW = opts.maxW || node.parentElement.clientWidth;
    const min = opts.min || 18;
    let size = parseFloat(getComputedStyle(node).fontSize);
    node.style.width = "100%";
    let guard = 0;
    while ((node.scrollHeight > maxH + 1 || node.scrollWidth > maxW + 1) && size > min && guard++ < 60) {
      size -= opts.step || 2;
      node.style.fontSize = size + "px";
    }
    return size;
  };

  /* Even, natural-looking split of a headline into lines (no orphan words). */
  K.balance = (node) => { node.style.textWrap = "balance"; };

  /* Deterministic pseudo-random — same seed, same frame, every render. */
  K.rng = (seed) => {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  };

  /* ---- Compound patterns used by many cards ---------------------------- */
  K.staggerIn = (targets, at, opts = {}) => {
    const tl = gsap.timeline();
    tl.fromTo(targets, { y: 22, opacity: 0 },
      { y: 0, opacity: 1, duration: opts.duration || 0.5, ease: K.EASE.enter,
        stagger: opts.stagger != null ? opts.stagger : K.DUR.stagger }, at || 0);
    return tl;
  };

  /* Ambient life: a barely-there drift so no frame is dead-still.
     Always finite (scene length), never a scroll-linked loop. */
  K.breathe = (target, dur, amount = 0.012) => {
    const tl = gsap.timeline();
    tl.to(target, { scale: 1 + amount, duration: Math.max(0.5, dur), ease: K.EASE.drift }, 0);
    return tl;
  };


  /* ======================================================================
     MOTION SYSTEM v2 — art-direction upgrades
     Everything here is additive: the primitives above keep working, and the
     20 existing cards are untouched. New cards use these.
     ====================================================================== */

  /* ---- Motion tokens ----------------------------------------------------
     The whole film's movement comes from this table. A card that needs a
     value not listed here is a card that should use one that is.            */
  K.M = {
    ease: {
      out:    "power3.out",     // entrances: quick, then a long settle
      in:     "power2.in",      // exits
      inOut:  "power2.inOut",   // moves between two states
      settle: "expo.out",       // heavy objects coming to rest
      soft:   "sine.out",       // ambient drift
      curtain:"power4.out",     // large masks (a full-frame wipe)
      spring: "back.out(1.18)", // small badges only — never on text blocks
    },
    dur: {
      micro: 0.18,   // a dot appearing, a tick
      quick: 0.32,   // exits, small state changes
      base:  0.55,   // the default entrance
      slow:  0.85,   // large surfaces, windows
      scene: 1.15,   // a full-frame transition element
    },
    stagger: { word: 0.055, line: 0.10, item: 0.09, char: 0.028, row: 0.13 },
    /* Depth limits. Beyond these the frame reads as a screensaver. */
    depth: { blurMax: 6, scaleMin: 0.92, tiltMax: 6 },
  };

  /* ---- Script awareness --------------------------------------------------
     Malayalam (and every Indic script) must never be split per character:
     a grapheme carries its vowel signs and conjuncts. Chunking a Malayalam
     word into characters puts the frame's type into impossible shapes.      */
  const INDIC = /[\u0900-\u0DFF\u0A80-\u0AFF\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F]/;
  K.isIndic = (str) => INDIC.test(String(str || ""));
  K.hasMalayalam = (str) => /[\u0D00-\u0D7F]/.test(String(str || ""));

  /* Grapheme splitter. Intl.Segmenter is present in the render Chromium; the
     fallback is a conservative cluster regex, not a naive [...str]. */
  K.graphemes = (str) => {
    const s = String(str == null ? "" : str);
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
      return [...seg.segment(s)].map((x) => x.segment);
    }
    return s.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]|\P{M}\p{M}*|[\s\S]/gu) || [];
  };

  /* Words, script-aware: an Indic run stays whole. */
  K.splitWords = (root) => {
    const nodes = [];
    const makeWord = (text) => {
      const w = document.createElement("span");
      w.className = "alo-word";
      const inner = document.createElement("span");
      inner.className = "alo-word__in";
      inner.textContent = text;
      w.appendChild(inner);
      nodes.push(inner);
      return w;
    };
    const walk = (node) => {
      [...node.childNodes].forEach((child) => {
        if (child.nodeType === 3) {
          if (!child.textContent.trim()) return;
          const frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach((chunk) => {
            if (!chunk) return;
            if (/^\s+$/.test(chunk)) { frag.appendChild(document.createTextNode(" ")); return; }
            frag.appendChild(makeWord(chunk));
          });
          node.replaceChild(frag, child);
        } else if (child.nodeType === 1 && !child.classList.contains("alo-word")) {
          walk(child);
        }
      });
    };
    walk(root);
    return nodes;
  };

  /* ---- Line splitting (real lines, measured) -----------------------------
     Editorial type needs line masks, not word masks. This measures the laid
     out text, groups words by their rendered top edge, and wraps each line in
     its own clipping window. Runs at mount, before the first captured frame,
     so it is deterministic.                                                 */
  K.splitLines = (el) => {
    if (el.dataset.aloLines === "1") return [...el.querySelectorAll(".alo-line__in")];
    const words = [...el.querySelectorAll(".alo-word__in")];
    const list = words.length ? words : K.splitWords(el);
    if (!list.length) return [];
    const groups = [];
    let lastTop = null;
    for (const w of list) {
      const top = Math.round(w.getBoundingClientRect().top * 2) / 2;
      if (lastTop === null || Math.abs(top - lastTop) > 3) { groups.push([]); lastTop = top; }
      groups[groups.length - 1].push(w);
    }
    const inner = [];
    for (const g of groups) {
      const first = g[0].parentNode, last = g[g.length - 1].parentNode;
      const line = document.createElement("span");
      line.className = "alo-line";
      const wrap = document.createElement("span");
      wrap.className = "alo-line__in";
      // Move the word spans (not their text) so styling inside survives.
      const range = document.createRange();
      range.setStartBefore(first); range.setEndAfter(last);
      const frag = range.extractContents();
      wrap.appendChild(frag);
      line.appendChild(wrap);
      el.appendChild(document.createTextNode(" "));
      el.appendChild(line);
      inner.push(wrap);
    }
    el.dataset.aloLines = "1";
    el.classList.add("alo-lines");
    return inner;
  };

  /* ---- Mask reveal ------------------------------------------------------
     The workhorse: type rises out of a clipping window per line (default) or
     per word. `dir` decides which edge the mask holds.                       */
  K.maskReveal = (el, at, opts = {}) => {
    const per = opts.per || "line";
    const dir = opts.dir || "up";
    const tl = gsap.timeline();
    const units = per === "word"
      ? K.splitWords(el)
      : (per === "none" ? [el] : K.splitLines(el));
    if (!units.length) return tl;
    const dist = dir === "up" ? 104 : -104;
    const axis = dir === "left" || dir === "right" ? "xPercent" : "yPercent";
    const from = {};
    from[axis] = (dir === "left" || dir === "up") ? dist : -dist;
    from.opacity = 0;
    gsap.set(units, from);
    // The clipping window belongs to the mask, not the moving text.
    if (per !== "none") {
      const holders = units.map((u) => (per === "line" ? u.parentNode.parentNode : u.parentNode));
      gsap.set(holders, { overflow: "hidden" });
      if (per === "line") gsap.set(units.map((u) => u.parentNode), { display: "block" });
      gsap.set(holders, { display: per === "line" ? "block" : "inline-block", verticalAlign: "top" });
    }
    const to = {};
    to[axis] = 0;
    to.opacity = 1;
    to.duration = opts.duration || (per === "line" ? 0.78 : 0.6);
    to.ease = opts.ease || K.M.ease.out;
    to.stagger = opts.stagger != null ? opts.stagger : (per === "line" ? K.M.stagger.line : K.M.stagger.word);
    tl.to(units, to, at || 0);
    return tl;
  };

  /* ---- Kinetic typography -----------------------------------------------
     Emphasis is chosen, not sprayed. `beats` is a list of { word | index,
     at, kind } where kind is one of pop | colour | underline | weight | swap.
     Malayalam text is animated at word level regardless of `mode`, because
     character animation destroys the script's shape (see K.isIndic).        */
  K.kinetic = (el, at, opts = {}) => {
    const tl = gsap.timeline();
    const words = K.splitWords(el);
    if (!words.length) return tl;
    const mal = K.isIndic(el.textContent);
    const mode = mal ? (opts.mode === "char" ? "word" : (opts.mode || "word")) : (opts.mode || "word");
    const beat = tl;

    if (mode === "char") {
      // Chars animate inside a word, so the word's own mask does the clipping.
      words.forEach((w, i) => {
        const text = w.textContent;
        const chars = K.graphemes(text);
        w.textContent = "";
        const holder = document.createElement("span");
        holder.className = "alo-char-line";
        chars.forEach((c) => {
          const sp = document.createElement("span");
          sp.className = "alo-char";
          const inner = document.createElement("span");
          inner.className = "alo-char__in";
          inner.textContent = c;
          sp.appendChild(inner);
          holder.appendChild(sp);
        });
        w.appendChild(holder);
        const inners = holder.querySelectorAll(".alo-char__in");
        gsap.set(inners, { yPercent: 110, opacity: 0 });
        gsap.set([...holder.children], { display: "inline-block", overflow: "hidden", verticalAlign: "top" });
        beat.to(inners, {
          yPercent: 0, opacity: 1, duration: 0.5, ease: opts.ease || K.M.ease.out,
          stagger: M_staggerChar(opts), // per char
        }, (at || 0) + i * (opts.wordDelay != null ? opts.wordDelay : 0.16));
      });
    } else {
      const mask = K.maskReveal(el, at, { per: "word", dir: opts.dir || "up", duration: opts.duration || 0.62,
        stagger: opts.stagger != null ? opts.stagger : K.M.stagger.word, ease: opts.ease });
      beat.add(mask, 0);
    }

    /* Emphasis beats — each one is a *reason* to look at a word. */
    (opts.beats || []).forEach((b) => {
      const target = resolveWord(el, b);
      if (!target) return;
      const t = (at || 0) + (b.at != null ? b.at : 0.6);
      if (b.kind === "pop" || b.kind === "weight") {
        beat.to(target, { scale: b.kind === "pop" ? 1.12 : 1.04, color: b.kind === "weight" ? "var(--alo-red-deep)" : undefined,
          duration: 0.22, ease: K.M.ease.out, transformOrigin: "left center" }, t);
        beat.to(target, { scale: 1, duration: 0.4, ease: K.M.ease.settle }, t + 0.24);
      }
      if (b.kind === "colour") {
        beat.to(target, { color: "var(--alo-red)", duration: 0.3, ease: K.M.ease.inOut }, t);
      }
      if (b.kind === "underline") {
        // The brand's stress mark, drawn rather than static.
        const mark = document.createElement("i");
        mark.className = "alo-kinetic-mark";
        target.parentNode.classList.add("is-marked");
        target.parentNode.appendChild(mark);
        gsap.set(mark, { scaleX: 0 });
        beat.to(mark, { scaleX: 1, duration: 0.42, ease: K.M.ease.settle, transformOrigin: "left center" }, t);
      }
    });
    return tl;
  };
  const M_staggerChar = (o) => (o.stagger != null ? o.stagger : K.M.stagger.char);

  function resolveWord(el, b) {
    const words = [...el.querySelectorAll(".alo-word__in")];
    if (b.index != null) return words[b.index] || null;
    if (b.word == null) return null;
    const needle = String(b.word).trim().toLowerCase();
    return words.find((w) => w.textContent.trim().toLowerCase().replace(/[.,;:!?—–]$/, "") === needle) ||
      words.find((w) => w.textContent.toLowerCase().includes(needle)) || null;
  }

  /* ---- Other primitives -------------------------------------------------- */

  /* Letter-spacing settle. Labels only — tracking reflows text, so it must
     never run on a paragraph. */
  K.track = (el, at, opts = {}) => {
    const tl = gsap.timeline();
    gsap.set(el, { letterSpacing: (opts.from != null ? opts.from : 0.34) + "em" });
    tl.to(el, { letterSpacing: (opts.to != null ? opts.to : 0.14) + "em",
      duration: opts.duration || 0.9, ease: K.M.ease.settle }, at || 0);
    return tl;
  };

  /* A single controlled blur. Never animate blur on more than one element at
     a time: it is a per-frame filter and it is the slowest thing in the kit. */
  K.blurIn = (el, at, opts = {}) => {
    const tl = gsap.timeline();
    const max = Math.min(opts.from != null ? opts.from : 5, K.M.depth.blurMax);
    gsap.set(el, { filter: `blur(${max}px)`, opacity: 0 });
    tl.to(el, { filter: "blur(0px)", opacity: 1, duration: opts.duration || 0.7, ease: K.M.ease.out }, at || 0);
    return tl;
  };

  /* Parallax: layers move at different rates over the scene. Pure function of
     the scene clock, so a seek lands exactly where the render expects. */
  K.parallax = (layers, dur, opts = {}) => {
    const tl = gsap.timeline();
    const dist = opts.distance != null ? opts.distance : 40;
    layers.forEach((layer, i) => {
      const rate = layer.dataset.rate != null ? parseFloat(layer.dataset.rate) : (1 + i * 0.6);
      tl.fromTo(layer, { x: 0, y: 0 }, {
        x: (opts.axis === "x" ? -dist * rate : 0),
        y: (opts.axis === "x" ? 0 : -dist * rate),
        duration: Math.max(0.5, dur), ease: "none",
      }, 0);
    });
    return tl;
  };

  /* Stroke a path in. Works on <path>, <line>, <polyline> and <circle>. */
  K.drawPath = (node, at, opts = {}) => {
    const tl = gsap.timeline();
    const nodes = node.length != null && node.nodeType == null ? [...node] : [node];
    nodes.forEach((n) => {
      const len = n.getTotalLength ? n.getTotalLength() : 100;
      gsap.set(n, { strokeDasharray: len, strokeDashoffset: len });
      tl.to(n, { strokeDashoffset: 0, duration: opts.duration || 0.9, ease: opts.ease || K.M.ease.inOut }, at || 0);
    });
    return tl;
  };

  /* Perspective tilt — depth without a 3D engine. */
  K.tilt = (el, at, opts = {}) => {
    const max = Math.min(opts.angle != null ? opts.angle : 5, K.M.depth.tiltMax);
    const tl = gsap.timeline();
    gsap.set(el, { transformPerspective: 1400, rotateY: opts.axis === "y" ? max : 0,
      rotateX: opts.axis === "y" ? 0 : -max, transformOrigin: "50% 50%" });
    tl.to(el, { rotateY: 0, rotateX: 0, duration: opts.duration || 1.1, ease: K.M.ease.settle }, at || 0);
    return tl;
  };

  /* Camera push for a whole scene — used sparingly, once per film at most. */
  K.push = (el, dur, amount = 0.018) => {
    const tl = gsap.timeline();
    tl.fromTo(el, { scale: 1 }, { scale: 1 + Math.min(amount, 0.04), duration: Math.max(0.5, dur), ease: "none" }, 0);
    return tl;
  };

  /* Text that is too long to fit: shrink, then report. Used by fitText callers
     that want a boolean for preflight-style warnings at mount. */
  K.fits = (node) => node.scrollHeight <= node.clientHeight + 1 && node.scrollWidth <= node.clientWidth + 1;

  window.AloKit = K;
})();
