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
  // The poster failure. A film that is a sequence of posed graphics is not a
  // delivered video, whatever its score — this is the defect the studio review
  // named, and it blocks delivery like any other critical finding.
  "poster-film", "graphics-only-scenes", "repeated-layout", "logo-in-every-scene",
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

  /* The review is seven people looking, not one person grading. The first four
     are the original craft perspectives and stay mandatory. The three added
     here are the ones a commercial actually has to survive: an art director
     judging whether the frames belong to one world, an editor judging whether
     the cut has a shape, and the client judging whether it was worth paying
     for. A review missing any of them has not looked at the film as a piece of
     commissioned work. */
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
/* ---- The poster gate ---------------------------------------------------
   The review that prompted this system described the old output precisely:
   "a dark gradient, a logo, a category label, an enormous headline, a few
   rounded rectangles … a collection of boring posters."

   That failure survived every previous check because each scene was
   individually tidy. The defect is a property of the SEQUENCE, not the frame,
   so it is measured on the plan first (free, before anything is rendered) and
   then confirmed against the frames. `planPosterFindings` runs on
   timeline.json; it is the check that would have stopped the reference video.

   Every finding here is critical: the brief says a poster film fails, and a
   warning that can be accepted away is not a standard.                     */
export function planPosterFindings(plan) {
  const out = [];
  const scenes = plan.scenes || [];
  if (!scenes.length) return out;
  const add = (id, category, o) => out.push({ id, severity: "critical", category, ...o });

  /* 1. How many scenes are carried by a REAL picture?
        Generated plates are backdrops, not media: a film built from them is a
        designed poster. This mirrors the planner's own realism rule, applied
        here so a plan edited or hand-written after planning is still caught. */
  /* Media lives in two places depending on the engine: Resolve plans carry
     `asset` on the scene, Engine A cards carry it in `data.media` (plus the
     image/video/still aliases). A gate that only reads one shape cannot see
     half the films it is meant to police, so both are checked here. */
  const mediaOf = (s) => {
    const d = s.data || {};
    return String(s.asset || d.media || d.image || d.video || d.still || "");
  };
  const real = scenes.filter((s) => {
    const a = mediaOf(s);
    return a && !/plate-/.test(a) && s.source !== "generated";
  });
  const share = real.length / scenes.length;
  if (real.length < 2 || share < 0.35) {
    add("poster-film", "story", {
      scenes: scenes.filter((s) => !real.includes(s)).map((s) => s.id),
      times: [],
      what: `Only ${real.length} of ${scenes.length} scenes are carried by real footage or photography (${(share * 100).toFixed(0)}%). This is a poster sequence, not a film.`,
      evidence: `${real.length}/${scenes.length} scenes use an acquired still or shot; the floor is 35% and 2 scenes.`,
      fix: "Acquire real material for these beats. Engine B: `python3 resolve/lib/assets.py acquire ... --project <slug>`, then cinematic-shot / environment-shot / device-shot. Engine A: use the `shot` card with `data.media` pointing at an acquired, licence-recorded still. Do not restyle the graphics — change what the viewer is looking at.",
    });
  }

  /* 2. The house layout: a graphic with a label, a headline and no picture
        behind it. Three or more in a row is the formula the review described. */
  const DRAWN = new Set(["typography", "data", "diagram", "metaphor", "brand"]);
  let run = 0, worst = 0, runIds = [], worstIds = [];
  for (const s of scenes) {
    const isDrawn = DRAWN.has(s.family) && !mediaOf(s);
    if (isDrawn) {
      run++;
      runIds.push(s.id);
      if (run > worst) { worst = run; worstIds = [...runIds]; }
    } else { run = 0; runIds = []; }
  }
  if (worst >= 3) {
    add("graphics-only-scenes", "variety", {
      scenes: worstIds, times: [],
      what: `${worst} consecutive scenes are drawn graphics with no picture behind them (${worstIds.join(", ")}). This is the poster formula.`,
      evidence: `longest run of type/data/diagram scenes without an asset: ${worst}`,
      fix: "Break the run with a real shot, or put a picture under one of these scenes. A sequence of graphics is a deck.",
    });
  }

  /* 3. The same composition repeated. A composition is not a component name:
        two `shot` scenes at different distances and placements are different
        frames, and counting them as one would flag good cinematography as a
        repeated layout. The signature reads the directing decisions first. */
  const layouts = scenes.map((s) => {
    const d = s.data || {};
    /* Only an Engine A `shot` card carries the directing vocabulary. A Resolve
       scene names a component and an asset, and its composition is the
       component's business — collapsing those into "shot" would report six
       different Fusion components as one repeated layout. */
    const isDirectedShot = !!(d.media || d.image || d.video || d.still);
    if (!isDirectedShot) return s.component || s.family;
    return ["shot", d.distance || "medium", d.place || "lower",
            d.subject ? (d.subject.x >= 0.5 ? "r" : "l") : "c"].join(":");
  });
  const distinct = new Set(layouts).size;
  const ratio = distinct / scenes.length;
  if (scenes.length >= 5 && ratio < 0.6) {
    add("repeated-layout", "variety", {
      scenes, times: [],
      what: `Only ${distinct} distinct layouts across ${scenes.length} scenes (${(ratio * 100).toFixed(0)}%). The same composition is being reused with new words.`,
      evidence: `${distinct} unique component/family values; the floor is 60% of scene count.`,
      fix: "Give repeated beats a different framing — a different component, or the same subject from a different angle (wide, close, over-shoulder).",
    });
  }

  /* 4. The logo in every scene. Brand furniture is punctuation, not wallpaper. */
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
        fix: "Check the component id against resolve/fusion/components/; an unknown id is applied to the clip as nothing and fails silently.",
      });
    }
  }

  /* 1b. Empty entrances. A scene whose first ~0.2s is a blank ground with type
        still easing in reads as a flash of nothing at every cut — the film
        stutters even though every settled frame is fine. This is invisible in
        a contact sheet and obvious in playback, which is why it needs a rule. */
  const motion = frames.filter((f) => f.phase === "motion");
  const byScene = new Map();
  for (const f of motion) {
    if (!byScene.has(f.scene)) byScene.set(f.scene, []);
    byScene.get(f.scene).push(f);
  }
  const emptyEntrance = [];
  for (const [scene, list] of byScene) {
    list.sort((a, b) => a.t - b.t);
    const first = list[0];
    if (first && first.flat) emptyEntrance.push(scene);
  }
  if (emptyEntrance.length >= Math.max(2, Math.round((ctx.scenes || []).length * 0.3))) {
    add("empty-entrance", "major", "motion", {
      scenes: emptyEntrance, times: [],
      what: `Scenes open on a near-empty frame while their content eases in — the film flickers to nothing at every cut.`,
      evidence: `${emptyEntrance.length} of ${byScene.size} scenes render their opening frame empty: ${emptyEntrance.slice(0, 6).join(", ")}.`,
      fix: "Start the first element at opacity 1 (or bring the reveal forward) so frame 1 of every scene already carries its subject. Move K.T entrance offsets in the card's timeline, not on the anchor.",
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
      fix: "Change one scene's composition family: `node scripts/cards.mjs suggest --job <job> --exclude <current card>`.",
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
        fix: "Vary the anchor: left-aligned type against a right-hand object, a centred statement once, an asymmetric split.",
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
        fix: "Give one beat a near-empty frame (a quote or statement) and one a dense one; contrast is what reads as emphasis.",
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

  return out;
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
export const PASS_MARK = 90;

export function verdict({ score, findings, iterations, maxIterations, review }) {
  const critical = findings.filter((f) => f.severity === "critical");
  const major = findings.filter((f) => f.severity === "major");
  const minor = findings.filter((f) => f.severity === "minor");
  const reasons = [];

  if (critical.length) reasons.push(`${critical.length} critical defect(s) — no score can override these.`);
  if (score < PASS_MARK) reasons.push(`score ${score}/100 is below the ${PASS_MARK} pass mark.`);
  if (major.length > 4) reasons.push(`${major.length} major defects — that is a pattern, not a nitpick.`);
  if (!review) reasons.push("no self-critique on file — an unexamined render is never approved.");

  const pass = reasons.length === 0;
  return {
    pass, reasons, score, passMark: PASS_MARK,
    counts: { critical: critical.length, major: major.length, minor: minor.length },
    exhausted: !pass && iterations >= maxIterations,
    critical, major, minor,
  };
}
