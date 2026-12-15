import { PERSPECTIVES } from "./creative.mjs";

/* ==========================================================================
   lib/critique-rules.mjs — the judgement layer.

   scripts/lib/visual-metrics.py MEASURES. This file DECIDES. They are separate
   on purpose: a rule you cannot read, quote and unit-test is a rule an agent
   will quietly rationalise away at 2am.

   Every finding carries:
     id        stable slug, so `npm run critique -- --accept <id>` is unambiguous
     severity  critical | major | minor
     category  one of the ten scored categories, or "integrity"
     scenes    the scene ids implicated, so a fix has a target
     times     timestamps to open at full size
     what      what is wrong
     evidence  the measurement that says so (numbers, not adjectives)
     fix       the concrete change to make, ideally naming the file
   ========================================================================== */

/* Critical defects block delivery regardless of the numeric score. The brief
   for this system says so explicitly; this list is where that promise lives. */
export const CRITICAL_IDS = new Set([
  "type-clipping", "frame-edge-type", "broken-animation", "blank-scene",
  "malayalam-broken", "palette-off-brand", "no-opening-impact",
  "scene-too-short", "timeline-overrun", "unreadable", "score-without-evidence",
  // Brand furniture is punctuation, not wallpaper.
  "logo-in-every-scene",
  // A photograph attached to a beat with no stated connection to the spoken
  // idea is the stock-footage failure — narrative relevance, not style.
  "unrelated-stock",
]);

const pct = (v) => `${(v * 100).toFixed(1)}%`;

/* ---- Integrity: is the review itself honest? ----------------------------
   These run on the review FILE, not the video. They are the mechanism that
   stops an agent writing "9/10 typography — looks great" with no observation.
   If a required perspective is missing, or a category scores >= 8 with no
   evidence, the review is not accepted at all. */
export function checkIntegrity(review, ctx) {
  const out = [];
  const push = (id, what, fix) => out.push({
    id, severity: "critical", category: "integrity", scenes: [], times: [],
    what, evidence: "review file", fix,
  });

  /* The review is eight people looking, not one person grading. Every one of
     them is mandatory, and the list is read from PERSPECTIVES rather than
     restated here — so a perspective cannot exist in the documentation and be
     absent from the gate, which is exactly how `prospect` was once described in
     AGENTS.md and never demanded by the code.

     The last three are the ones a commercial actually has to survive: an
     inspector (is anything broken), the audience (does it land on a stranger),
     and the prospect (would a stranger act). A review missing any of them has
     not looked at the film as a piece of commissioned work. */
  const perspectives = PERSPECTIVES.map((p) => p.key);
  for (const p of perspectives) {
    const block = review.perspectives && review.perspectives[p];
    if (!block) { push("score-without-evidence", `perspective "${p}" was never written.`, `Add a perspectives.${p} block with observations and a verdict.`); continue; }
    const obs = block.observations || [];
    if (obs.length < 2) push("score-without-evidence", `perspective "${p}" has ${obs.length} observation(s); at least 2 are required.`, "Go back to the frames and write what you actually saw, with a timestamp.");
    for (const o of obs) {
      if (!o.seen || String(o.seen).trim().length < 25) push("score-without-evidence", `perspective "${p}" has an observation with no description ("${(o.seen || "").slice(0, 40)}").`, "Describe what is on screen at that timestamp.");
      if (o.t != null && (!o.scene || !String(o.scene).trim())) push("score-without-evidence", `perspective "${p}" cites t=${o.t} without naming the scene.`, "Name the scene so the fix has a target.");
      if (o.verdict && !["keep", "fix"].includes(o.verdict)) push("score-without-evidence", `perspective "${p}" has verdict "${o.verdict}"; must be "keep" or "fix".`, "Be decisive — a critique that is neither keeping nor fixing something is decoration.");
    }
  }

  const cats = review.categories || {};
  const scored = Object.keys(cats);
  for (const key of ctx.categoryKeys) {
    const c = cats[key];
    if (!c) { push("score-without-evidence", `category "${key}" was not scored.`, `Score all ${ctx.categoryKeys.length} categories.`); continue; }
    if (typeof c.score !== "number") { push("score-without-evidence", `category "${key}" has no numeric score.`, "Give a score out of its maximum."); continue; }
    const evidence = (c.evidence || []).filter((e) => String(e).trim().length >= 12);
    if (evidence.length < 2 && c.max > 6) {
      push("score-without-evidence", `category "${key}" scored ${c.score}/${c.max} with ${evidence.length} usable observation(s); a category above half marks needs at least 2.`, "Cite what you saw — a timestamp, a scene, a measurement.");
    }
    if (c.score > c.max) push("score-without-evidence", `category "${key}" scored ${c.score} out of ${c.max}.`, "Score within the maximum.");
    // The un-fudgeable part: a high score that the measurements contradict.
    const contradictions = ctx.contradictions(key, c);
    for (const con of contradictions) push("score-without-evidence", `category "${key}" scored ${c.score}/${c.max} but ${con}.`, "Lower the score to match the evidence, or fix the film.");
  }

  if (review.intent_vs_actual && String(review.intent_vs_actual).trim().length < 20) {
    push("score-without-evidence", "intent_vs_actual is empty — the review never separated what was designed from what was rendered.", "Write one sentence: what you meant to make, what the frames actually show.");
  }
  return out;
}

/* ---- Visual findings from measurements --------------------------------- */
/* ---- Plan-level findings ------------------------------------------------
   Only two kinds of plan-level finding survive the rework, and both are
   about the MESSAGE or the BRAND, never about visual design:

     unrelated-stock      a photograph played under words it does not
                          communicate — narrative relevance
     logo-in-every-scene  brand furniture used as wallpaper — brand

   Motion floors, footage ceilings, composition counts and per-scene idea
   requirements are gone: a film must not fail for how much predefined motion
   it contains, and what each scene shows is the video agent's decision. */
export function planPosterFindings(plan) {
  const out = [];
  const scenes = plan.scenes || [];
  if (!scenes.length) return out;
  const add = (id, category, o) => out.push({ id, severity: "critical", category, ...o });

  /* Media lives in two places depending on the engine: Resolve plans carry
     `asset` on the scene, Engine A cards carry it in `data.media` (plus the
     image/video/still aliases). A gate that reads only one shape cannot see
     half the films it is meant to police. */
  const mediaOf = (s) => {
    const d = s.data || {};
    return String(s.asset || d.media || d.image || d.video || d.still || "");
  };

  /* UNRELATED STOCK FOOTAGE.
     A general-purpose photograph attached to a beat whose narration is about
     something else is the stock-footage failure: a random businessman at a
     laptop standing in for "every enquiry matters".

     The test is per-beat: a scene is a mismatch when it carries media AND
     states no reason that connects the picture to the words. Silence about
     relevance is treated as absence of relevance, because that is what it
     has meant every time it shipped. */
  const unexplained = scenes.filter((s) => {
    if (!mediaOf(s)) return false;
    const d = s.data || {};
    const why = String(d.mediaWhy || d.why || s.mediaWhy || s.why || "").trim();
    /* A stated reason has to say something. "Related" and "matches the topic"
       are not reasons; they are the absence of one with extra words. */
    if (why.length < 12) return true;
    if (/^(related|relevant|matches? the (topic|theme|script)|fits|on.?topic)\.?$/i.test(why)) return true;
    return false;
  });
  if (unexplained.length) {
    add("unrelated-stock", "story", {
      scenes: unexplained.map((s) => s.id),
      times: [],
      what: `${unexplained.length} scene(s) carry media with no stated reason the picture communicates the spoken idea (${unexplained.map((s) => s.id).join(", ")}).`,
      evidence: "each of these beats has real media and no `data.mediaWhy` connecting it to what is being said.",
      fix: "State, in one sentence, which idea this specific picture communicates under these words — or choose a different picture. A photograph illustrating the topic rather than the sentence is the stock-footage problem.",
    });
  }

  /* The logo in every scene. Brand furniture is punctuation, not wallpaper. */
  const logo = scenes.filter((s) => /endcard|logo/i.test(String(s.component || "")) ||
                                   s.family === "brand");
  if (logo.length > 1 && logo.length / scenes.length > 0.2) {
    add("logo-in-every-scene", "brand", {
      scenes: logo.map((s) => s.id), times: [],
      what: `Brand furniture appears in ${logo.length} of ${scenes.length} scenes. The mark belongs at the end, not in every frame.`,
      evidence: `${logo.length}/${scenes.length} scenes are brand/endcard components.`,
      fix: "Keep the endcard. Remove the logo from the other scenes; if a scene needs identity, let the picture carry it.",
    });
  }

  return out;
}

/* ---- Marketing effectiveness, measured ------------------------------------
   The `marketing` category was previously scored by impression, which meant it
   scored whatever the reviewer had just watched. These findings are derived from
   artefacts — the approved hook, the plan, the brief — so "the film stops the
   right person" is checked rather than asserted.

   Each rule maps to one of the five things an advert must do:
   attention → curiosity → value → desire → next step. */

export function marketingFindings({ plan = {}, hooks = null, brief = null } = {}) {
  const out = [];
  const scenes = plan.scenes || [];
  if (!scenes.length) return out;
  const ordered = scenes.slice().sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  const first = ordered[0];
  const add = (id, severity, o) => out.push({ id, severity, category: "marketing", ...o });

  /* 1. ATTENTION — the opening must be the approved hook, and the hook must
       exist at all on a marketing project. */
  if (plan.marketing !== false) {
    if (!hooks || !hooks.approved) {
      add("no-approved-hook", "critical", {
        scenes: first ? [first.id] : [], times: [],
        what: "the film has no approved hook — the opening was not engineered, it was whatever the first scene happened to be.",
        evidence: hooks ? "research/hooks.json records no approved candidate" : "no research/hooks.json",
        fix: "Engineer the hook before the script: npm run hook -- <slug>, then approve the strongest candidate.",
      });
    } else {
      const h = (hooks.candidates || []).find((c) => c.id === hooks.approved);
      if (h && first) {
        const firstText = JSON.stringify(first.data || {}).toLowerCase();
        const spoken = String(h.spoken || "").toLowerCase();
        const words = spoken.match(/[a-z']{4,}/g) || [];
        const hits = words.filter((w) => firstText.includes(w));
        /* The opening card must carry the approved line's language. An approved
           hook that the film ignores is decoration, not direction. */
        if (words.length >= 4 && hits.length < Math.min(2, words.length)) {
          add("opening-betrays-hook", "critical", {
            scenes: [first.id], times: [first.at ?? 0],
            what: `the approved hook is "${String(h.spoken).slice(0, 70)}…" but the opening scene does not carry its language.`,
            evidence: `${first.id} data contains none of: ${words.slice(0, 6).join(", ")}`,
            fix: "Either the opening must say what the approved hook says, or the hook must be re-approved. They cannot disagree.",
          });
        }
      }
    }
  }

  /* 2. CURIOSITY — an opening that resolves in its first beat leaves nothing to
       watch. Detected as: the first scene states the conclusion the film is
       built to reach. */
  if (brief && brief.centralIdea && first) {
    const firstText = JSON.stringify(first.data || {}).toLowerCase();
    const ideaWords = (String(brief.centralIdea).toLowerCase().match(/[a-z']{4,}/g) || []);
    const overlap = ideaWords.filter((w) => firstText.includes(w));
    if (ideaWords.length >= 5 && overlap.length >= idealThreshold(ideaWords.length)) {
      add("conclusion-in-first-beat", "major", {
        scenes: [first.id], times: [first.at ?? 0],
        what: "the opening states the film's conclusion, so there is no curiosity left to carry the viewer to it.",
        evidence: `the opening already contains ${overlap.length}/${ideaWords.length} words of the central idea: ${overlap.slice(0, 5).join(", ")}`,
        fix: "Open on the tension, not the resolution. The viewer should feel the problem before they are handed the answer.",
      });
    }
  }

  /* 3. VALUE — the film must show what actually changes, not assert that
       something does. Measured as: at least one scene demonstrates a mechanism
       (an interface, a transformation, a process) rather than describing it. */
  if (scenes.length >= 3) {
    const demonstrates = ordered.filter((s) => {
      const d = s.data || {};
      /* A source scene renders its own module: its copy and its structure are
         in srcText, not in plan data. The frame is what has to demonstrate. */
      const blob = (JSON.stringify(d) + "\n" + String(s.srcText || "")).toLowerCase();
      return /\b(ui|interface|dashboard|card|thread|message|form|pipeline|flow|node|state|step|checkmark|notification|timeline)\b/.test(blob)
        || (s.card && /ui|thread|panel|form|dash|chat|flow/i.test(s.card));
    });
    if (demonstrates.length === 0) {
      add("asserts-without-demonstrating", "major", {
        scenes: ordered.map((s) => s.id), times: [],
        what: "no scene shows the mechanism working. The film claims the product does something without ever demonstrating it, so the viewer has to take it on faith.",
        evidence: "no scene carries an interface, a process, a state change or a transformation",
        fix: "Find the beat where the product actually does the job and build the frame around that moment. An advert earns belief by showing, not by asserting.",
      });
    }
  }

  /* 4. DESIRE — the film must be about a consequence to the viewer, which means
       naming who it is for. A film addressed to nobody persuades nobody. */
  if (brief && brief.audience) {
    const audWords = (String(brief.audience).toLowerCase().match(/[a-z]{4,}/g) || [])
      .filter((w) => !["owners", "who", "their", "with", "that", "this", "business", "businesses"].includes(w));
    const all = JSON.stringify(ordered.map((s) => s.data || {})).toLowerCase();
    const named = audWords.filter((w) => all.includes(w));
    if (audWords.length >= 2 && named.length === 0) {
      add("audience-never-addressed", "minor", {
        scenes: [], times: [],
        what: `the film never signals who it is for (brief says: ${brief.audience}), so the right viewer has no reason to recognise themselves.`,
        evidence: "no scene uses language from the stated audience",
        fix: "Not a label on screen — a specific detail only that audience would recognise. Specificity is how a stranger knows you are talking to them.",
      });
    }
  }

  return out;
}

function idealThreshold(n) { return Math.max(2, Math.ceil(n * 0.6)); }

/* Geometric clipping, measured on the DOM at render time. This is the authority
   on whether type is inside the safe area: a pixel heuristic cannot separate a
   headline from a window frame in a photograph, but the browser knows exactly
   where each text block sits. When the file is absent the pixel check still
   runs as a fallback, so a project rendered by an older version is not silently
   exempt. */
export function geometryFindings(geometry) {
  const out = [];
  if (!geometry || !Array.isArray(geometry.scenes)) return out;
  for (const g of geometry.scenes) {
    if (g.past > 0) {
      out.push({
        id: "type-clipping", severity: "critical", category: "composition",
        scenes: [g.scene], times: g.t != null ? [g.t] : [],
        what: `Type sits outside the safe area in "${g.scene}".`,
        evidence: `a text block reaches ${g.past}px past the safe line ${JSON.stringify(g.sides)} (measured on the DOM, not from pixels).`,
        fix: "Move the block inside --alo-safe-x/--alo-safe-y, or reduce its width so it wraps earlier.",
      });
    }
  }
  return out;
}

export function findingsFromMetrics(m, ctx) {
  const out = [];
  const add = (id, severity, category, o) => out.push({ id, severity, category, ...o });
  const frames = m.frames || [];
  const byId = new Map(frames.map((f) => [f.id, f]));
  /* Scenes the plan expects to carry narration. `ctx` carries either the set the
     CLI derived or nothing (tests); absence of the set means "cannot judge". */
  const expectCaptions = ctx && ctx.captionedScenes instanceof Set ? ctx.captionedScenes : null;

  /* 1. Blank / near-empty scenes. A card that mounted but rendered nothing is
        the single most common "technically valid, visually broken" defect. */
  const settle = frames.filter((f) => f.phase === "settle");
  for (const f of settle) {
    if (f.flat) {
      add("blank-scene", "critical", "composition", {
        scenes: [f.scene], times: [f.t],
        what: `Scene "${f.scene}" renders an empty frame at ${f.t}s.`,
        evidence: `ink ${pct(f.ink)} of frame, edge energy ${f.edge} — the card mounted but produced no content.`,
        fix: "Check the component/card/source id — an unknown id mounts nothing and fails silently.",
      });
    }
  }

  /* 1b. Empty entrances. A scene whose first ~0.2s is a blank ground with type
        still easing in reads as a flash of nothing at every cut — the film
        stutters even though every settled frame is fine. This is invisible in
        a contact sheet and obvious in playback, which is why it needs a rule. */
  const motion = frames.filter((f) => f.phase === "motion");
  /* A motion frame taken inside the incoming transition is measuring the seam
     sweep, not the scene's entrance — the transition legitimately repaints the
     frame to nothing before the cut. Only the frames after it has cleared are
     the entrance. */
  const byScene = new Map();
  for (const f of motion) {
    if (!byScene.has(f.scene)) byScene.set(f.scene, []);
    byScene.get(f.scene).push(f);
  }
  const emptyEntrance = [];
  for (const [scene, list] of byScene) {
    list.sort((a, b) => a.t - b.t);
    const entering = list.filter((f) => !f.inTransition);
    const first = entering[0];
    if (first && first.flat) emptyEntrance.push(scene);
  }
  if (emptyEntrance.length >= Math.max(2, Math.round((ctx.scenes || []).length * 0.3))) {
    add("empty-entrance", "major", "motion", {
      scenes: emptyEntrance, times: [],
      what: `Scenes open on a near-empty frame while their content eases in — the film flickers to nothing at every cut.`,
      evidence: `${emptyEntrance.length} of ${byScene.size} scenes render their opening frame empty: ${emptyEntrance.slice(0, 6).join(", ")}.`,
      fix: "Frame 1 of every scene must already carry its subject — bring the reveal forward so the entrance never opens on an empty ground.",
    });
  }

  /* 2. Opening impact — the first second decides whether anyone watches. */
  const open = frames.filter((f) => f.t <= 1.0 && f.phase === "settle");
  if (open.length) {
    const best = open.reduce((a, b) => (b.ink + b.edge > a.ink + a.edge ? b : a));
    if (best.ink < 0.02 && best.edge < 0.05) {
      add("no-opening-impact", "critical", "impact", {
        scenes: [best.scene], times: [best.t],
        what: "The first second is visually empty — no subject, no type weight, nothing to stop a scroll.",
        evidence: `peak ink ${pct(best.ink)}, edge energy ${best.edge} across the first second.`,
        fix: "Put the hook's evidence in the first frame (a time, a number, a message) instead of easing a logo or an empty ground in.",
      });
    }
  }

  /* 3. Type in the platform safe margin, or touching the frame edge.
        Layout is only meaningful once a transition has finished: a mask wipe
        legitimately drags content through the frame edge on its way in, and
        judging that as clipped type would train the agent to ignore the rule.
        So layout defects are measured on settled and exit frames only. */
  for (const f of frames.filter((x) => x.phase !== "motion")) {
    if ((f.edgeInSafeMargin || 0) > 12) {   // px past the safe line
      add("type-clipping", "critical", "composition", {
        scenes: [f.scene], times: [f.t],
        what: `Type or detail sits inside the platform safe margin in "${f.scene}".`,
        evidence: `text reaches ${f.edgeInSafeMargin.toFixed(0)}px past the safe line (${JSON.stringify(f.intrusionSides || {})}).`,
        fix: "Pull the block inside --alo-safe-x/--alo-safe-y, or shorten the copy and let fitText handle it.",
      });
    }
    if ((f.edgeAtFrameBorder || 0) > 1) {   // px touching the border
      add("frame-edge-type", "critical", "composition", {
        scenes: [f.scene], times: [f.t],
        what: `Content is touching the frame border in "${f.scene}" — it will be cropped by the platform UI.`,
        evidence: `${f.edgeAtFrameBorder.toFixed(0)}px of content sits on the frame border and will be cropped.`,
        fix: "Increase the card's padding or reduce the display step; nothing may kiss the edge.",
      });
    }
  }

  /* 4. Palette violation — blue/purple/cyan saturation is the AI tell.
        The tell is about GRAPHICS: a generated gradient, a default chart blue,
        a neon accent. A photograph of a real room legitimately contains the
        colour of the sky, a green plant, a red brick — that is the picture
        being true, not the palette being broken. Judging a photographic film by
        its photographic pixels would make every real shot a defect and would
        push the system straight back to graphics, which is the actual failure
        this project exists to prevent.

        So the rule applies to frames the film drew, and to the type layer of
        photographic frames. It is skipped where a licensed still carries the
        frame. */
  const palette = frames.filter((f) => (f.paletteViolation || 0) > 0.012 && !f.photographic)
    .sort((a, b) => b.paletteViolation - a.paletteViolation);
  if (palette.length) {
    add("palette-off-brand", "critical", "brand", {
      scenes: [...new Set(palette.map((f) => f.scene))], times: palette.slice(0, 4).map((f) => f.t),
      what: "Saturated colour outside the brand palette (red #C02028 / deep red #8E1218 / gold #A65D17) appears on screen.",
      evidence: `worst frame ${pct(palette[0].paletteViolation)} of pixels are off-palette saturated hues.`,
      fix: "Find the literal hex or gradient in the card CSS and replace it with a token from brand/tokens.css. If this is a photograph, the finding is a false positive — mark the frame photographic.",
    });
  }

  /* 5. Repetition — same composition, different scene. */
  if ((m.duplicates || []).length) {
    const d = m.duplicates.slice(0, 6);
    add("repetitive-composition", "major", "variety", {
      scenes: [...new Set(d.flatMap((x) => [x.aScene, x.bScene]))], times: d.map((x) => x.aT),
      what: "Two different scenes render a near-identical composition.",
      evidence: d.map((x) => `"${x.aScene}"@${x.aT}s ≈ "${x.bScene}"@${x.bT}s (hamming ${x.distance}/64)`).join("; "),
      fix: "Rethink what one of these beats shows — the same picture with new words is repetition. A different image for the same idea is the fix, not a different preset.",
    });
  }

  /* 6. Flicker / hard jump between consecutive motion frames. Reported as a
        major observation, not a critical: entrance frames are sampled at 0.05s
        spacing, where a legitimate mask sweep and a broken pop are
        indistinguishable by hash. The reviewer confirms at full size. */
  if ((m.jumps || []).length >= 3) {
    add("suspicious-motion", "major", "motion", {
      scenes: [...new Set(ctx.sceneAt((m.jumps || []).map((j) => j.bT)))], times: (m.jumps || []).map((j) => j.aT),
      what: "Several consecutive frames inside a scene change abruptly — possible flash, pop or mask tearing.",
      evidence: (m.jumps || []).slice(0, 4).map((j) => `${j.aT}s→${j.bT}s hamming ${j.distance}/64`).join("; "),
      fix: "Open those two frames at full size. If it is a mask sweeping, keep it; if it is a jump, look for a CSS transition fighting the GSAP seek or a display:none toggle.",
    });
  }

  /* 7. Contrast floor — text that cannot be read on a phone in daylight. */
  for (const f of settle) {
    if (f.ink > 0.01 && (f.luma < 0.05 || f.luma > 0.985) && f.captionInk > 0) {
      // handled per-caption below; a fully blown frame is its own finding
    }
    /* Two distinct failures. (a) A caption is present but faint. (b) A caption
       is EXPECTED and measures as absent — ink-on-ink captions are invisible to
       the mask precisely because they have no contrast, so a rule gated on
       `captionInk > 0` reports nothing exactly when the defect is total. Both
       are `unreadable`; the evidence line says which one it is. */
    const captionExpected = !!(expectCaptions && expectCaptions.has(f.scene));
    if (captionExpected && f.captionInk <= 0.0005) {
      add("unreadable", "critical", "typography", {
        scenes: [f.scene], times: [f.t],
        what: "A captioned scene has no readable caption on the frame — the words are either invisible against the ground or mistimed out of the window.",
        evidence: `caption ink ${(f.captionInk * 100).toFixed(2)}% in the caption band; scene is expected to carry narration.`,
        fix: "Check that the caption colour inverts on a dark ground (the runtime derives this from the card's painted background) and that the cue overlaps the scene's window.",
      });
    }
    if (f.captionInk > 0 && (f.captionContrast || 0) < 0.35) {
      add("unreadable", "major", "typography", {
        scenes: [f.scene], times: [f.t],
        what: "Captions or supporting type sit at too low a contrast against the ground.",
        evidence: `peak caption contrast ${((f.captionContrast || 0) * 100).toFixed(0)}% — below the 35% floor.`,
        fix: "On ink scenes emphasis must be luminance (cream on ink), never gold on ink; raise the halo strength instead of tinting the text.",
      });
    }
  }

  /* 8. Composition drift — subject pinned to the same spot all film. */
  const anchors = settle.filter((f) => f.ink > 0.01).map((f) => ({ f, c: f.centroid || [0.5, 0.5] }));
  if (anchors.length >= 5) {
    const spreadX = Math.max(...anchors.map((a) => a.c[0])) - Math.min(...anchors.map((a) => a.c[0]));
    const spreadY = Math.max(...anchors.map((a) => a.c[1])) - Math.min(...anchors.map((a) => a.c[1]));
    if (spreadX < 0.06 && spreadY < 0.10) {
      add("static-composition", "major", "composition", {
        scenes: anchors.map((a) => a.f.scene), times: anchors.map((a) => a.f.t),
        what: "Every scene puts its subject in the same part of the frame — the film has one layout, not a composition language.",
        evidence: `subject centroid varies by only ${(spreadX * 100).toFixed(1)}% horizontally and ${(spreadY * 100).toFixed(1)}% vertically across ${anchors.length} scenes.`,
        fix: "Identify why every beat lands in the same place and rethink the sequence — what should be different from one frame to the next?",
      });
    }
  }

  /* 9. Density monotony — every frame equally full, so nothing has emphasis. */
  const inks = settle.map((f) => f.ink).filter((v) => v != null);
  if (inks.length >= 6) {
    const sorted = [...inks].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const nearMedian = inks.filter((v) => Math.abs(v - median) < median * 0.18).length;
    if (nearMedian / inks.length > 0.8) {
      add("uniform-density", "minor", "composition", {
        scenes: [], times: [],
        what: "Almost every scene has the same amount of content on screen — the film has no quiet beat, so nothing feels emphasised.",
        evidence: `${nearMedian}/${inks.length} settled frames are within 18% of the median ink coverage (${pct(median)}).`,
        fix: "The film never breathes — rethink where it should go quiet and where it should fill up. Emphasis comes from contrast.",
      });
    }
  }

  /* 10. Scene pacing — a card under ~0.8s is a flash, not a beat. */
  for (const s of ctx.scenes || []) {
    if (s.len != null && s.len < 0.8) {
      add("scene-too-short", "major", "timing", {
        scenes: [s.id], times: [s.start],
        what: `Scene "${s.id}" lasts ${s.len.toFixed(2)}s — below the 0.8s a viewer needs to register a card.`,
        evidence: `starts ${s.start.toFixed(2)}s, ends ${s.end.toFixed(2)}s.`,
        fix: "Move the anchor earlier or merge the scene; a card you cannot read is a defect, not a fast cut.",
      });
    }
    if (s.start >= (ctx.duration || Infinity) - 0.05) {
      add("timeline-overrun", "critical", "timing", {
        scenes: [s.id], times: [s.start],
        what: `Scene "${s.id}" starts at or after the end of the audio, so it never plays.`,
        evidence: `start ${s.start.toFixed(2)}s vs duration ${(ctx.duration || 0).toFixed(2)}s.`,
        fix: "Re-anchor the scene to a word that is actually inside the audio.",
      });
    }
  }

  /* 11. Malayalam / Indic integrity — prose-to-glyph breakage shows up as an
        implausibly low or high ink coverage on an Indic scene, because the
        shaping engine dropped a cluster. Flag the scene for a full-size look. */
  for (const s of ctx.scenes || []) {
    if (!s.indic) continue;
    const f = settle.find((x) => x.scene === s.id);
    if (f && (f.ink < 0.015 || f.edge < 0.03)) {
      add("malayalam-broken", "critical", "typography", {
        scenes: [s.id], times: [f.t],
        what: `Malayalam scene "${s.id}" rendered almost no type — the script may have failed to shape.`,
        evidence: `ink ${pct(f.ink)}, edge ${f.edge}.`,
        fix: "Open the still at full size. Check the element carries .alo-indic (bundled Noto Sans Malayalam) and that no per-character split touched it.",
      });
    }
  }

  /* 12. One layout, repeated. The audit's core finding: a film can pass every
        contrast and clipping check while every scene sits in the same place.
        `dominantThird` is computed per frame from the rendered ink mass; a
        film whose settled frames share one dominant third has one composition. */
  const doms = settle.map((f) => f.dominantThird).filter((v) => v != null);
  if (doms.length >= 4) {
    const counts = {};
    for (const d of doms) counts[d] = (counts[d] || 0) + 1;
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const distinct = Object.keys(counts).length;
    if (top[1] / doms.length > 0.6) {
      add("one-layout", "major", "composition", {
        scenes: [], times: [],
        what: `Most scenes put their content in the same third of the frame — the film has one layout, whatever the scenes call themselves.`,
        evidence: `${top[1]}/${doms.length} settled frames place their ink mass in third ${top[0]} (of 9); ${distinct} distinct thirds across the film.`,
        fix: "Look at the frames together: if every beat sits in the same place, rethink what each beat shows and where the eye should go.",
      });
    }
  }

  /* 13. Ground drift. The brand is warm: a near-black ink ground or a warm
        paper one. A blue-grey or pink ground is drift from the palette, and it
        is invisible in every metric the QA had before. When the project has an
        authored direction, the authored ground is the reference instead. */
  const grounds = settle.map((f) => f.ground).filter(Array.isArray);
  if (grounds.length >= 3) {
    /* The ground the direction authored is the ground the film is supposed to be
       on. If the direction declares one, off-brand means "not the authored
       ground" — a film is allowed to choose a ground that is not the brand's
       warm neutrals, but it is not allowed to drift off what it declared. */
    const authored = ctx && ctx.direction && ctx.direction.colour && ctx.direction.colour.background;
    const want = authored ? parseHex(authored) : null;
    const off = grounds.filter(([r, g, b]) => {
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      if (want) {
        /* distance from the authored ground; a tone switch (dark↔light) is fine
           in BOTH directions — a light direction may still open on the brand's
           ink ground, the same way a dark direction may sit on warm paper. The
           frame must be warm: a blue-grey near-black is drift, not night. */
        const d = Math.abs(r - want[0]) + Math.abs(g - want[1]) + Math.abs(b - want[2]);
        const spread = Math.max(r, g, b) - Math.min(r, g, b);
        const deepInk = luma < 55 && spread < 40 && r >= b;
        return d > 90 && !(luma > 140 && want.reduce((a, c) => a + c, 0) < 200) && !deepInk;
      }
      /* no direction: fall back to the brand's warm neutrals. */
      if (luma < 80) return b > r;
      return (r - b) > 42 && g < 225;
    });
    if (off.length / grounds.length > 0.3) {
      add("ground-off-brand", "major", "colour", {
        scenes: [], times: [],
        what: want
          ? "Scenes render on a ground that is not the one the direction authored — the film drifted off its own declared identity."
          : "Scenes render on a ground that is off the brand palette — blue-grey or pink rather than the warm ink or warm paper.",
        evidence: want
          ? `${off.length}/${grounds.length} settled frames differ from the direction's ground ${authored}, e.g. rgb(${off[0].join(",")}).`
          : `${off.length}/${grounds.length} settled frames have an off-brand ground, e.g. rgb(${off[0].join(",")}). Brand grounds: #150705 (ink) · #FBF3EE (paper).`,
        fix: want
          ? "Check that the direction is being applied (plan.direction / direction.json) and that no scene paints its own ground over it."
          : "State the background colour in the project's direction (direction.json -> colour.background) rather than letting a component or token default choose it.",
      });
    }
  }

  /* 14. Panel dominance. A fake dashboard: a big flat rectangle that takes the
        frame. The brief names this explicitly as a generic-AI defect. */
  const panels = settle.map((f) => f.panelDominance).filter((v) => v != null);
  if (panels.length >= 3) {
    const worst = panels.filter((v) => v > 0.55).length;
    if (worst / panels.length > 0.35) {
      add("panel-dominant", "major", "composition", {
        scenes: [], times: [],
        what: "Scenes are dominated by one large flat rectangle — the frame reads as a card or a dashboard panel rather than a composition.",
        evidence: `${worst}/${panels.length} settled frames have a single flat rectangle covering over half the frame.`,
        fix: "Remove the container and let the ground carry the scene — or decide what this beat should actually show instead of a box.",
      });
    }
  }

  /* 15. Text-heavy. The brief's complaint: a film of captions. textArea is the
        share of the frame actually occupied by type (scale-free). */
  const areas = settle.map((f) => f.textArea).filter((v) => v != null).filter((v) => v > 0);
  if (areas.length >= 4) {
    const heavy = areas.filter((v) => v > 0.10);
    const med = [...areas].sort((a, b) => a - b)[Math.floor(areas.length / 2)];
    if (heavy.length / areas.length > 0.4) {
      add("text-heavy", "minor", "typography", {
        scenes: [], times: [],
        what: "More than a third of the frame is type in most scenes — the film is carrying its ideas in captions instead of in picture.",
        evidence: `${heavy.length}/${areas.length} settled frames exceed 10% type area (median ${pct(med)}).`,
        fix: "Shorten the line, or find the picture this beat is really about. One thought per frame.",
      });
    }
  }

  /* 15b. Template film. The single most important creative finding: the frames
         look like a collection of animated templates. Measured on the rendered
         frames alone — a film whose settled frames share one or two places
         across the whole runtime is one template with different words. Either
         the plan or the frames alone can be a deliberate motif; six or more
         settled frames collapsing to two places is not. */
  if (doms.length >= 6) {
    const distinctDoms = new Set(doms).size;
    if (distinctDoms <= 2) {
      add("template-film", "critical", "composition", {
        scenes: [...new Set(settle.map((f) => f.scene))], times: [],
        what: "The film reads as a collection of animated templates: across the whole runtime the settled frames share one or two places.",
        evidence: `${distinctDoms} distinct dominant third(s) across ${doms.length} settled frames.`,
        fix: "Rethink what each beat shows — variety is a new image for the idea, not the same picture moved to a new position.",
      });
    }
  }

  /* 15c. Direction drift. The rendered ground contradicts the ground the
         direction authored. A film whose identity is declared and then not
         rendered has no identity. */
  const dirGround = ctx.direction && ctx.direction.colour && ctx.direction.colour.background;
  if (dirGround && grounds.length >= 3) {
    const want = parseHex(dirGround);
    const wantLuma = 0.299 * want[0] + 0.587 * want[1] + 0.114 * want[2];
    const far = grounds.filter((g) => {
      const luma = 0.299 * g[0] + 0.587 * g[1] + 0.114 * g[2];
      /* A tone switch is a scene declaring a different tone — the card's tone
         owns its ground, so a light scene on a paper field is a decision, not
         drift. Only a frame that is neither the authored ground NOR the
         opposite tone is drift. */
      const spread = Math.max(g[0], g[1], g[2]) - Math.min(g[0], g[1], g[2]);
      const warmPaper = luma > 190 && spread < 40 && g[0] - g[2] >= 4;
      const deepInk = luma < 55 && spread < 40;
      const isToneSwitch = (wantLuma < 90 && warmPaper) || (wantLuma >= 90 && deepInk);
      if (isToneSwitch) return false;
      const d = Math.abs(g[0] - want[0]) + Math.abs(g[1] - want[1]) + Math.abs(g[2] - want[2]);
      return d > 90;
    });
    if (far.length / grounds.length > 0.4) {
      add("direction-drift", "major", "colour", {
        scenes: [], times: [],
        what: "Scenes render on a ground that is not the one the direction authored — the film's declared identity is not what reached the screen.",
        evidence: `${far.length}/${grounds.length} settled frames differ from the direction's ground ${dirGround} (e.g. rgb(${far[0].join(",")})). A tone switch is fine; a different colour is drift.`,
        fix: "Check that the direction is being applied (plan.direction / direction.json) and that no card paints its own ground over it.",
      });
    }
  }

  /* 17. Word-illustration. The brief: a sentence is spoken and the picture
        puts that sentence on screen. When most settled frames are mostly type,
        the film is illustrating sentences rather than communicating ideas. */
  if (areas.length >= 4) {
    const typed = areas.filter((v) => v > 0.055).length;
    const typedMed = [...areas].sort((a, b) => a - b)[Math.floor(areas.length / 2)];
    if (typed / areas.length > 0.6) {
      add("word-illustration", "major", "story", {
        scenes: [], times: [],
        what: "Most scenes put the spoken words on screen as the main visual — the film is illustrating sentences rather than communicating ideas.",
        evidence: `${typed}/${areas.length} settled frames are more than 5.5% type by area (median ${pct(typedMed)}).`,
        fix: "Rethink what each beat communicates visually. The spoken sentence as the only picture is the failure — type is a tool, not the default content.",
      });
    }
  }

  return out;
}


/* "#RRGGBB" → [r,g,b] (0-255). Used for the direction-drift distance check. */
function parseHex(h) {
  const m = String(h || "").replace("#", "");
  if (m.length !== 6) return [0, 0, 0];
  return [parseInt(m.slice(0, 2), 16), parseInt(m.slice(2, 4), 16), parseInt(m.slice(4, 6), 16)];
}

/* ---- Merge, dedupe, and rank ------------------------------------------- */
export function mergeFindings(...groups) {
  const seen = new Map();
  for (const f of groups.flat()) {
    if (!f) continue;
    const key = `${f.id}|${(f.scenes || []).join(",")}`;
    if (!seen.has(key)) seen.set(key, f);
    else {
      const prev = seen.get(key);
      prev.times = [...new Set([...(prev.times || []), ...(f.times || [])])].slice(0, 8);
      prev.evidence = [prev.evidence, f.evidence].filter(Boolean).join(" · ");
    }
  }
  const rank = { critical: 0, major: 1, minor: 2 };
  return [...seen.values()].sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/* ---- The gate ---------------------------------------------------------- */

/* The standard is a RATIO, not a number out of 100.
   `PASS_MARK = 90` was a fixed figure, which meant that adding a category
   silently lowered the bar: 90 out of 108 is an easier gate than 90 out of 100,
   and nobody would notice because the number still read "90". A ratio keeps the
   promise the number was making — "you must earn 90% of what this review can
   measure" — however many categories exist.

   0.90 is the historical standard, unchanged. Do not lower it to pass a film. */
export const PASS_RATIO = 0.90;
export const PASS_MARK = 90;   // kept for the 100-point default; derived below

export function passMarkFor(maxTotal) {
  return Math.ceil(maxTotal * PASS_RATIO);
}

export function verdict({ score, findings, iterations, maxIterations, review, maxScore = 100 }) {
  const critical = findings.filter((f) => f.severity === "critical");
  const major = findings.filter((f) => f.severity === "major");
  const minor = findings.filter((f) => f.severity === "minor");
  const reasons = [];
  const mark = maxScore === 100 ? PASS_MARK : passMarkFor(maxScore);

  if (critical.length) reasons.push(`${critical.length} critical defect(s) — no score can override these.`);
  if (score < mark)
    reasons.push(`score ${score}/${maxScore} is below the ${mark} pass mark (${Math.round(PASS_RATIO * 100)}% of ${maxScore}).`);
  if (major.length > 4) reasons.push(`${major.length} major defects — that is a pattern, not a nitpick.`);
  if (!review) reasons.push("no self-critique on file — an unexamined render is never approved.");

  const pass = reasons.length === 0;
  return {
    pass, reasons, score, passMark: mark, maxScore,
    counts: { critical: critical.length, major: major.length, minor: minor.length },
    exhausted: !pass && iterations >= maxIterations,
    critical, major, minor,
  };
}
