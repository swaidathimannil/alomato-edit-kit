#!/usr/bin/env node
/* critique — the mandatory visual self-scrutiny gate.

   This is the stage between "the file exists" and "the file is deliverable".
   `inspect` proves the container is correct; this proves the video is worth
   watching. It does three things no other script does:

     1. Measures the RENDERED frames objectively (duplicates, palette violations,
        clipping, blank scenes, density monotony, opacity jumps). An agent cannot
        talk its way past a measurement.
     2. Requires a written review from four perspectives, with observation-level
        evidence, and refuses reviews that score well without it.
     3. Applies a 100-point pass mark (90) that a high number cannot override,
        and tracks the revision loop in out/critique.json so a second pass is
        visibly a second pass and not a first one relabelled.

   Usage:
     node scripts/critique.mjs <slug>              run the gate, write out/critique.json
     node scripts/critique.mjs <slug> --init       scaffold out/critique.json to fill in
     node scripts/critique.mjs <slug> --report     re-print the last verdict
     node scripts/critique.mjs <slug> --accept ID  decline a finding, with a reason on record
     node scripts/critique.mjs <slug> --strict     exit 1 on a fail (used by the pipeline)

   Exit codes: 0 pass · 1 fail · 2 not ready (no render / no review yet)
*/
import { join } from "node:path";
import { existsSync, readdirSync, writeFileSync, mkdirSync, statSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  projectDir, readJson, writeJson, ffmpeg, ffprobeBin, run, ok, warn, bad, die, BOLD, DIM, ROOT,
} from "./lib/sh.mjs";
import { loadWords, sceneTimeline } from "./lib/beats.mjs";
import { PERSPECTIVE_KEYS } from "./lib/creative.mjs";
import {
  checkIntegrity, findingsFromMetrics, geometryFindings, planPosterFindings, marketingFindings, mergeFindings, verdict,
  PASS_MARK, CRITICAL_IDS,
} from "./lib/critique-rules.mjs";

const slug = process.argv[2];
const dir = projectDir(slug);
const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f, d) => { const i = argv.indexOf(f); return i > -1 ? argv[i + 1] : d; };

const MAX_ITERATIONS = Number(val("--max-iterations", 4));
/* The review is INPUT; the verdict is OUTPUT. They were the same file, so every
   run overwrote the human's written review with the machine's summary — and the
   next run then reported "perspective never written" against a file the tool
   itself had just truncated. Two files, two shapes, no ambiguity. */
const REVIEW = join(dir, "out", "review.json");
const VERDICT = join(dir, "out", "critique.json");
const reportPath = join(dir, "out", "CRITIQUE.md");

/* ---- The scored categories (100 points + marketing) ----------------------
   The assessment a creative director makes of a finished film — originality,
   storytelling, relevance, cinematography, composition, colour, sophistication,
   impact, pacing, continuity, variety, execution. What it does NOT score:
   how much predefined motion the film contains, how many compositions it
   used, or whether it assembled the right components. A film fails here by
   being uncompelling, not by missing an inventory item.

   The decisive question sits in `professionalExecution`: would an experienced
   creative director consider this a compelling, professionally produced film? */
const CATEGORIES = [
  { key: "originality", label: "Originality", max: 9,
    asks: "Is the visual thinking original — could this be any other brand's film? Or is it another geometric slideshow?" },
  { key: "visualStorytelling", label: "Visual storytelling", max: 11,
    asks: "Does the sequence of pictures carry the argument — does each beat show what it means, with or without the voice?" },
  { key: "narrativeRelevance", label: "Narrative relevance", max: 8,
    asks: "Does every picture communicate the words it plays under — or is it illustrating the topic at best?" },
  { key: "cinematography", label: "Cinematography", max: 9,
    asks: "Camera, light, exposure, scale — does the film look considered, photographed, alive rather than laid out?" },
  { key: "composition", label: "Composition", max: 10,
    asks: "Is each frame composed — hierarchy readable, placement deliberate, nothing clipped or kissing the edge?" },
  { key: "colourHarmony", label: "Colour harmony", max: 8,
    asks: "Does the palette work — the direction's colours in relationship, contrast that reads, no off-brand drift?" },
  { key: "visualSophistication", label: "Visual sophistication", max: 9,
    asks: "Does it look professionally designed — type, detail, finish — or assembled from parts that happen to exist?" },
  { key: "emotionalImpact", label: "Emotional impact", max: 10,
    asks: "Does it land — tension, release, the feeling the brief asked for? Would the first second stop a thumb?" },
  { key: "pacing", label: "Pacing", max: 6,
    asks: "Does the cut breathe — holds, accelerations, a turn? Does it drag or rush?" },
  { key: "visualContinuity", label: "Visual continuity", max: 6,
    asks: "Does it feel like one film — a world that holds together from scene to scene?" },
  { key: "genuineVariety", label: "Genuine variety", max: 7,
    asks: "Is there real variety — different images for different ideas — or one layout wearing new words?" },
  { key: "professionalExecution", label: "Professional execution", max: 7,
    asks: "The decisive question: would an experienced creative director consider this a compelling, professionally produced film?" },
  /* The commercial category. It sits last in the list and first in importance:
     everything above it can be perfect and the film can still be a showreel that
     sells nothing. This is the only category that is scored against a business
     outcome rather than against craft. */
  { key: "marketing", label: "Marketing effectiveness", max: 10,
    asks: "Does the opening stop the right person? Does the film change a belief and ask for one low-risk action?" },
];
/* The pass mark is a RATIO of the available total, not a fixed number. Adding a
   category used to silently make the gate easier (90 of 108 is a lower bar than
   90 of 100); deriving it keeps "90/100" meaning the same standard. */
export const PASS_RATIO = 0.90;

/* A project with `marketing: false` is not an advert, so "marketing
   effectiveness" cannot be scored against it — demanding a score forces the
   reviewer to invent one, and a zero caps the film below the pass mark for a
   reason the film cannot fix. The category is dropped from the total for those
   projects; the total is derived, so the ratio stays the same standard. */
const plan = readJson(join(dir, "plan.json"), {});
const NON_MARKETING = plan.marketing === false;
const SCORED = NON_MARKETING ? CATEGORIES.filter((c) => c.key !== "marketing") : CATEGORIES;
const MAX_TOTAL = SCORED.reduce((a, c) => a + c.max, 0);
const categoryKeys = SCORED.map((c) => c.key);

/* ---- 1. Find the render -------------------------------------------------- */
function pickVideo() {
  const vFlag = argv.indexOf("--video");
  if (vFlag > -1) return join(dir, argv[vFlag + 1]);
  const outDir = join(dir, "out");
  if (!existsSync(outDir)) return null;
  const finals = readdirSync(outDir).filter((f) => /\.mp4$/i.test(f) && !/-draft/.test(f));
  if (finals.length) return join(outDir, finals[0]);
  const drafts = readdirSync(outDir).filter((f) => /\.mp4$/i.test(f));
  return drafts.length ? join(outDir, drafts[0]) : null;
}
const video = pickVideo();

/* The poster gate is a property of the PLAN, so it runs before any render
   exists. Refusing here without it would mean the one check that catches a
   slideshow can only run after someone has spent an hour building one. */
if (!video) {
  const planOnly = readJson(join(dir, "timeline.json"), null) || readJson(join(dir, "plan.json"), null);
  const posterOnly = planOnly ? planPosterFindings(planOnly) : [];
  if (posterOnly.length) {
    bad("This plan would produce a poster film. It is refused before rendering.");
    for (const f of posterOnly) {
      console.log(`  ${bad(f.id)} ${f.what}`);
      console.log(`      ${DIM("evidence")} ${f.evidence}`);
      console.log(`      ${DIM("fix")} ${f.fix}`);
    }
    process.exit(1);
  }
  bad(`No render in projects/${slug}/out. A video that does not exist cannot be reviewed.`);
  console.log(`  ${DIM(`npm run demo -- --render`)}`);
  process.exit(2);
}
/* Fingerprint the render. `deliver` compares this against the file it is about
   to ship, so a passing critique of an older cut cannot be reused. */
const videoHash = createHash("sha256").update(readFileSync(video)).digest("hex").slice(0, 16);
const vertical = (plan.height || 0) > (plan.width || 0);
const safe = vertical ? { x: 72, y: 150 } : { x: 136, y: 110 };
const captionBand = plan.captions && plan.captions.enabled ? (vertical ? 0.15 : 0) : 0;

const fp = ffprobeBin();
const probe = JSON.parse(run(fp, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", video]).stdout);
const duration = +(probe.format?.duration || plan.duration || 0);
const timeline = sceneTimeline(plan, loadWords(dir), duration);
const sceneAt = (times) => times.map((t) => {
  const s = timeline.find((x) => t >= x.start - 0.01 && t < x.end + 0.01);
  return s ? s.id : "unknown";
});

/* ---- 2. Sample real frames ----------------------------------------------
   Three frames per scene (settle, mid, exit) plus one at every transition
   boundary and a run of closely-spaced frames for animation integrity. Weak
   scenes hide in the middle of a film, so sampling is systematic rather than
   curated: the agent does not choose which frames are inspected. */
const workDir = join(dir, "out", "critique-frames");
mkdirSync(workDir, { recursive: true });
const grab = (t, name) => {
  const p = join(workDir, name);
  ffmpeg(["-y", "-ss", String(Math.max(0, t)), "-i", video, "-frames:v", "1", "-q:v", "2", p], { allowFail: true });
  return existsSync(p) ? p : null;
};

const frames = [];
const push = (t, scene, phase, name) => {
  const p = grab(t, name);
  if (p) frames.push({ id: name.replace(/\.jpg$/, ""), t: +t.toFixed(2), path: p, scene, phase });
};

/* Transition length per scene. Sampling a "settled" frame inside the incoming
   transition measures the outgoing scene bleeding off the edge — that is how a
   mask wipe gets reported as clipped type. The gate must judge the frame the
   viewer actually rests on. */
const trDur = (s) => {
  const t = s.transition;
  if (!t || t === "cut") return 0;
  if (typeof t === "object") return t.dur ?? 0.8;
  const m = String(t).match(/:(\d*\.?\d+)/);
  return m ? parseFloat(m[1]) : 0.8;   /* matches the runtime's default form transition */
};

timeline.forEach((s, i) => {
  /* Clear the transition by more than a frame. At 60ms the "settled" sample
     still landed inside a 0.55s mask sweep and measured the mask, not the
     composed frame — it reported the `asleep` scene as blank when the scene is
     fine one frame later. */
  const SETTLE_MARGIN = 0.22;
  const past = trDur(s) + SETTLE_MARGIN;
  /* "Settled" has to mean the frame the viewer actually rests on. The old rule
     capped this at 0.9 s, which on a 3-second build-out scene sampled the
     design half-constructed and called an empty panel the scene's composition.
     A scene with a long build is settled near the end of it, so the sample
     sits at 70% of the scene (never later than its last 0.4 s). */
  const settle = Math.min(
    Math.max(s.start + past, s.start + Math.min(s.len * 0.7, s.len - 0.4)),
    s.start + s.len - 0.05,
  );
  const mid = Math.max(s.start + past, s.start + s.len * 0.5);
  // Exit is the last frame BEFORE the next scene's transition starts moving.
  const nextTr = timeline[i + 1] ? trDur(timeline[i + 1]) : 0;
  const exit = Math.max(s.start + 0.05, s.end - nextTr - 0.08);
  push(settle, s.id, "settle", `s${String(i + 1).padStart(2, "0")}_${s.id}_settle.jpg`);
  if (s.len > 1.4) push(mid, s.id, "settle", `s${String(i + 1).padStart(2, "0")}_${s.id}_mid.jpg`);
  push(exit, s.id, "exit", `s${String(i + 1).padStart(2, "0")}_${s.id}_exit.jpg`);
  // Animation integrity: 4 frames across the entrance, where glitches live.
  for (let k = 0; k < 4; k++) {
    const t = s.start + (s.len > 1.2 ? (k * 0.1) : (k * 0.05));
    push(t, s.id, "motion", `m${String(i + 1).padStart(2, "0")}_${k}_${s.id}.jpg`);
  }
});

/* Scenes that should be carrying captions: anything the plan gives narration
   that overlaps its window. Derived from the cue list, not from the words. */
const captionedScenes = (() => {
  const out = new Set();
  const cues = (plan.captions && plan.captions.cues) || [];
  if (!plan.captions || plan.captions.enabled === false || !cues.length) return out;
  for (const s of timeline) {
    const hit = cues.some((c) => {
      const end = (c.start ?? c.at ?? 0) + (c.dur ?? 2);
      return end > s.start && (c.start ?? c.at ?? 0) < s.start + s.len;
    });
    if (hit) out.add(s.id);
  }
  return out;
})();

/* ---- 3. Measure ---------------------------------------------------------- */
/* Entrance frames sit inside the incoming scene's own transition window. That
   window legitimately repaints the entire frame, so those frames must be marked
   or the flicker rule reports every wipe in the film as a tear. */
const transitionWindows = timeline.map((s) => {
  const d = trDur(s);
  return [s.start, s.start + d];
});
const inTransition = (t) => transitionWindows.some(([a, b]) => b > a && t >= a && t < b);

/* The project's authored direction is what the film is measured against:
   the ground it declared, the identity it chose. Loaded from plan.direction
   (inline object or a file next to the plan) - optional, but when present the
   creative-quality rules use it. */
let direction = null;
try {
  const dj = plan.direction;
  if (dj && typeof dj === "object") direction = dj;
  else if (typeof dj === "string") {
    const df = join(dir, dj);
    if (existsSync(df)) direction = JSON.parse(readFileSync(df, "utf8"));
  }
  if (!direction && existsSync(join(dir, "direction.json")))
    direction = JSON.parse(readFileSync(join(dir, "direction.json"), "utf8"));
} catch (e) { /* a broken direction file is a separate error, not this rule */ }

const spec = {
  /* A frame whose scene carries licensed media is a photograph: its colours
     belong to the picture, and the palette rule must not judge them. */
  frames: frames.map((f) => {
    const sc = plan.scenes?.find((x) => x.id === f.scene) || {};
    const d = sc.data || {};
    const media = d.media || d.image || d.video || d.still || sc.asset;
    return { id: f.id, t: f.t, path: f.path, scene: f.scene, phase: f.phase,
             photographic: !!media, inTransition: inTransition(f.t) };
  }),
  safe, captionBand,
  /* Which scenes the plan expects to have narration under them. A caption that
     measures as absent on one of these is a defect (unreadable or mis-timed);
     "no caption found" must not be silently treated as "nothing to read". */
  captionedScenes,
  /* Palette + allowed hue windows: the brand's declared red and gold, plus
     every saturated colour the project's own direction declares. A film is
     judged against the palette it authored, not against a fixed list. */
  ...(() => {
    const base = ["#FBF3EE", "#FFFFFF", "#2E0D08", "#7C5A50", "#C02028", "#8E1218", "#A65D17"];
    const c = (direction && direction.colour) || {};
    const dirCols = ["background", "primary", "secondary", "accent", "highlight", "shadow", "surface"]
      .map((k) => c[k]).filter((v) => typeof v === "string" && v.startsWith("#"));
    const brandCols = Array.isArray(c.brand) ? c.brand : [];
    const palette = [...new Set([...base, ...dirCols, ...brandCols])];
    const hue = (hex) => {
      const m = String(hex).replace("#", "");
      if (m.length !== 6) return null;
      const [r, g, b] = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16) / 255);
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
      if (d < 1e-6 || mx < 1e-6 || d / mx < 0.35) return null;
      let h;
      if (mx === r) h = (60 * ((g - b) / d) + 360) % 360;
      else if (mx === g) h = 60 * ((b - r) / d) + 120;
      else h = 60 * ((r - g) / d) + 240;
      return h;
    };
    const hueWindows = [];
    for (const hex of palette) {
      const h = hue(hex);
      if (h == null) continue;
      /* Merge only when the new hue already sits inside an existing ±16
         window. Merging further away (the old 24° rule) kept the first
         centre and dropped the colour itself: brand ink at 8° swallowed
         brand gold at 29°, and the film was then judged off-palette for
         wearing a colour the palette declares. Overlapping windows are
         free — the metric ORs them. */
      if (!hueWindows.some(([c2]) => Math.abs(((h - c2 + 180) % 360) - 180) <= 16)) hueWindows.push([h, 16]);
    }
    return { palette, hueWindows };
  })(),
};
let metrics;
let measureError = null;
const py = spawnSync("python3", [join(ROOT, "scripts", "lib", "visual-metrics.py"), JSON.stringify(spec)], {
  encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
});
if (py.status === 0 && py.stdout) {
  try { metrics = JSON.parse(py.stdout); } catch (e) { measureError = e.message; }
} else {
  measureError = (py.stderr || "").split("\n").slice(-4).join(" ").slice(0, 400) || "python3 + numpy + Pillow required";
}

const indicScenes = new Set(timeline.filter((s) => {
  const blob = JSON.stringify(s.data || {});
  return /[\u0D00-\u0D7F\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F]/.test(blob);
}).map((s) => s.id));

const ctx = { scenes: timeline.map((s) => ({ ...s, indic: indicScenes.has(s.id) })), duration, sceneAt, sceneIds: timeline.map((s) => s.id), captionedScenes, direction };

/* Prefer the DOM measurement; fall back to the pixel heuristic only when the
   render did not record geometry. */
const geometryFile = join(dir, "out", "type-geometry.json");
const geometry = existsSync(geometryFile) ? JSON.parse(readFileSync(geometryFile, "utf8")) : null;
const measured = [];
if (geometry) measured.push(...geometryFindings(geometry));
if (metrics) {
  const pixelFindings = findingsFromMetrics(metrics, ctx);
  // Drop pixel-reported clipping when the DOM has already answered the question.
  measured.push(...(geometry
    ? pixelFindings.filter((f) => !["type-clipping", "frame-edge-type"].includes(f.id))
    : pixelFindings));
}

/* ---- 3b. The poster gate, on the PLAN ------------------------------------
   The reference film passed every per-frame check and still looked like a deck
   of posters, because the defect is in the sequence. This runs whether or not a
   render exists: a plan that would produce a poster film is refused before any
   time is spent making one. */
const planForPoster = readJson(join(dir, "timeline.json"), null) || readJson(join(dir, "plan.json"), null);
/* Source scenes draw from their own module, so what they show lives in the
   source file, not in plan data. The plan-level rules (mechanism, copy)
   read scene data — attach the authored source text so a source scene can
   demonstrate what it actually renders. */
if (planForPoster && Array.isArray(planForPoster.scenes)) {
  planForPoster.scenes = planForPoster.scenes.map((s) => {
    if (!s.source) return s;
    const p = join(dir, s.source);
    return existsSync(p) ? { ...s, srcText: readFileSync(p, "utf8") } : s;
  });
}
/* Plan-level findings: narrative relevance of picture to words, brand furniture,
   and marketing effectiveness (which reads the approved hook and the creative
   brief, so the marketing score comes from artefacts, not from how the reviewer
   felt). Motion floors, composition counts and per-scene idea requirements are
   deliberately absent — what each scene shows is the video agent's decision. */
const hooksForMarketing = readJson(join(dir, "research", "hooks.json"), null);
const briefForMarketing = readJson(join(dir, "creative-brief.json"), null);
const posterFindings = [
  ...(planForPoster ? planPosterFindings(planForPoster) : []),
  ...(planForPoster ? marketingFindings({ plan: planForPoster, hooks: hooksForMarketing, brief: briefForMarketing }) : []),
];

/* ---- 4. Read the written review ----------------------------------------- */
const reviewExists = existsSync(REVIEW);
const review = reviewExists ? readJson(REVIEW, null) : null;

if (has("--init") || !reviewExists) {
  const scaffold = reviewExists ? review : {
    schema: 1,
    project: slug,
    video: video.replace(dir + "/", ""),
    iteration: 1,
    reviewedAt: new Date().toISOString(),
    reviewer_note: "Fill every block. Cite timestamps. An observation without a timestamp is an opinion, and opinions do not pass this gate.",
    intent_vs_actual: "",
    /* Seven perspectives, scaffolded from the same list the gate enforces, so
       the file you are handed can actually pass. A scaffold that omits a
       required block guarantees the first rejection. */
    perspectives: Object.fromEntries(PERSPECTIVE_KEYS.map((k, i) => [k, {
      observations: [{ t: 0, scene: "", seen: "", verdict: i === PERSPECTIVE_KEYS.length - 1 ? "fix" : "keep" }],
      verdict: "",
    }])),
    categories: Object.fromEntries(SCORED.map((c) => [c.key, { max: c.max, score: null, evidence: [] }])),
    criticalFlags: [],
    revisions: [],
  };
  writeJson(REVIEW, scaffold);
  ok(`scaffolded ${REVIEW.replace(ROOT + "/", "")}`);
  console.log(`\n  ${BOLD("This is the gate that decides delivery.")} Fill in the review, then re-run.`);
  console.log(`  ${DIM("Start with what the frames said, not with what you meant to make.")}`);
  if (metrics) {
    console.log(`\n  ${DIM("Measurements already available for your evidence lines:")}`);
    summaryLines(metrics).forEach((l) => console.log(`  ${l}`));
  }
  process.exit(2);
}

/* ---- 5. Score ------------------------------------------------------------ */
const cats = review.categories || {};
let score = 0;
for (const c of SCORED) {
  const got = cats[c.key] && typeof cats[c.key].score === "number" ? cats[c.key].score : 0;
  score += Math.max(0, Math.min(c.max, got));
}

/* ---- 4b. MANDATORY PENALTIES --------------------------------------------
   A scoring system that only adds points cannot express "this is the wrong
   kind of film". These deductions are computed from the findings, applied
   AFTER the reviewer's scores, and cannot be declined: they describe what the
   film IS, not how well it was executed.

   Only message- and judgement-level defects are here. There is no penalty for
   insufficient motion, repeated components or any other inventory count — a
   film does not fail for what it was not told to include. */
const PENALTIES = [
  { id: "unrelated-stock", points: 15,
    why: "media used with no stated connection to the spoken idea" },
  { id: "template-aesthetic", points: 8,
    why: "the frames read as a generic template rather than an art-directed film" },
];
/* Declined findings: allowed, but only with a written reason, and a measured
   critical cannot be declined at all. That is the difference between judgement
   and rationalisation. Declared before the penalties read it. */
const declined = new Map((review.declined || []).map((d) => [d.id, d.why || ""]));
const penalties = [];
const penaltyPool = [...measured, ...posterFindings];
const measuredIds = new Set(penaltyPool.map((f) => f.id));
for (const pen of PENALTIES) {
  if (!measuredIds.has(pen.id)) continue;
  const declinedHere = declined.has(pen.id) && !CRITICAL_IDS.has(pen.id);
  if (declinedHere) continue;
  const n = penaltyPool.filter((f) => f.id === pen.id).length;
  penalties.push({ ...pen, count: n, applied: pen.points });
}
/* A template aesthetic is a judgement the reviewer makes, not a measurement:
   it is claimed explicitly in the review with evidence, never inferred. */
if (review.templateAesthetic && String(review.templateAesthetic.evidence || "").length > 20) {
  IF: {
    if (penalties.some((p) => p.id === "template-aesthetic")) break IF;
    penalties.push({ id: "template-aesthetic", points: 8, count: 1, applied: 8,
      why: "the composition is a generic template rather than an art-directed frame",
      note: review.templateAesthetic.evidence });
  }
}
const penaltyTotal = penalties.reduce((a, p) => a + p.applied, 0);
const rawScore = score;
score = Math.max(0, score - penaltyTotal);

const accepted = new Set((review.accepted || []).map((a) => a.id));
const applied = measured.map((f) => {
  if (declined.has(f.id) && !CRITICAL_IDS.has(f.id)) return { ...f, declined: true, why: declined.get(f.id) };
  return f;
});

/* Integrity: contradictions between a high category score and the measurement. */
const contradictions = (key, c) => {
  const out = [];
  const has = (id) => measured.some((f) => f.id === id) || posterFindings.some((f) => f.id === id);
  if (key === "genuineVariety" && c.score / c.max > 0.6 && (has("repetitive-composition") || has("uniform-density") || has("one-layout")))
    out.push("the frames show repeated or monotone compositions");
  if (key === "composition" && c.score / c.max > 0.6 && (has("type-clipping") || has("frame-edge-type") || has("static-composition")))
    out.push("the frames show clipping, edge collisions or a static layout");
  if (key === "professionalExecution" && c.score / c.max > 0.6 && has("broken-animation"))
    out.push("consecutive frames jump hard enough to read as a pop");
  if (key === "colourHarmony" && c.score / c.max > 0.6 && (has("palette-off-brand") || has("ground-off-brand") || has("direction-drift")))
    out.push("measured pixels sit outside the declared palette");
  if (key === "emotionalImpact" && c.score / c.max > 0.6 && has("no-opening-impact"))
    out.push("the first second measures as visually empty");
  if (key === "visualSophistication" && c.score / c.max > 0.6 && (has("malayalam-broken") || has("unreadable")))
    out.push("type measures as broken or below the contrast floor");
  if (key === "narrativeRelevance" && c.score / c.max > 0.6 && has("unrelated-stock"))
    out.push("a photograph plays under words it does not communicate");
  return out;
};
const integrity = checkIntegrity(review, { categoryKeys, contradictions });

const findings = mergeFindings([...measured, ...posterFindings], integrity);
const v = verdict({ score, findings, iterations: review.iteration || 1, maxIterations: MAX_ITERATIONS, review, maxScore: MAX_TOTAL });

/* ---- 6. Write the artefacts --------------------------------------------- */
const json = {
  schema: 1, project: slug, video: video.replace(dir + "/", ""), videoHash,
  reviewedAt: new Date().toISOString(),
  iteration: review.iteration || 1, maxIterations: MAX_ITERATIONS,
  score, maxScore: MAX_TOTAL, passMark: v.passMark,
  rawScore, penalties, penaltyTotal,
  pass: v.pass, reasons: v.reasons,
  counts: v.counts,
  exhausted: v.exhausted,
  findings,
  measurements: metrics ? {
    frameCount: metrics.summary.frameCount,
    duplicates: metrics.duplicates,
    jumps: metrics.jumps,
    /* Keep WHERE the flat frames are, not just how many: "flat frames 3" is not
       actionable and invites the reader to assume they are unimportant. */
    flatFrames: (metrics.frames || []).filter((f) => f.flat).map((f) => ({ scene: f.scene, t: f.t, ink: f.ink })),
    paletteViolationMax: metrics.summary.paletteViolationMax,
    inkMin: metrics.summary.inkMin,
    inkMax: metrics.summary.inkMax,
  } : { error: measureError },
  categories: SCORED.map((c) => ({
    key: c.key, label: c.label, max: c.max,
    score: (cats[c.key] && cats[c.key].score) || 0,
    evidence: (cats[c.key] && cats[c.key].evidence) || [],
  })),
  review: { perspectives: review.perspectives, intent_vs_actual: review.intent_vs_actual, revisions: review.revisions || [] },
};
writeJson(VERDICT, json);

/* Markdown — the human artefact, and the thing a reviewer reads instead of the
   agent's summary. */
const sevTag = { critical: "**CRITICAL**", major: "MAJOR", minor: "minor" };
const md = `# Self-critique — ${slug}

Run: ${new Date().toISOString()} · iteration ${json.iteration} of ${MAX_ITERATIONS}
Video: \`${json.video}\` · ${duration.toFixed(2)}s · ${plan.width}×${plan.height}

## Verdict

**${v.pass ? "PASS" : "FAIL"}** — ${score}/${MAX_TOTAL} (pass mark ${v.passMark}/${MAX_TOTAL})${penaltyTotal ? ` — scored ${rawScore}, then −${penaltyTotal} in mandatory penalties` : ""}
${v.reasons.length ? v.reasons.map((r) => `- ${r}`).join("\n") : "- no blocking findings"}
${v.exhausted ? `\n> **Iteration limit reached.** This render did not meet the bar. The defects below are unresolved and must be reported as such — not re-described as acceptable.\n` : ""}

## Scores

${penalties.length ? `| penalty | why | points |\n|---|---|---|\n${penalties.map((p) => `| \`${p.id}\`${p.count > 1 ? ` ×${p.count}` : ""} | ${p.why} | −${p.applied} |`).join("\n")}` : ""}

| category | score | evidence given |
| --- | --- | --- |
${json.categories.map((c) => `| ${c.label} | ${c.score}/${c.max} | ${(c.evidence[0] || "—").toString().slice(0, 90)} |`).join("\n")}

## What the frames say vs what the review claims

${review.intent_vs_actual ? `> ${review.intent_vs_actual}` : "_Not written — the review never separated intent from output. That is itself a finding._"}

## Findings

${findings.length ? findings.map((f) => `### ${sevTag[f.severity]} · \`${f.id}\` ${f.declined ? "_(declined: " + f.why + ")_" : ""}
${f.scenes && f.scenes.length ? `**Scenes:** ${f.scenes.join(", ")}${f.times && f.times.length ? ` · **times:** ${f.times.map((t) => t + "s").join(", ")}` : ""}\n` : ""}
- **What:** ${f.what}
- **Evidence:** ${f.evidence}
- **Fix:** ${f.fix}
`).join("\n") : "_No measured findings._"}

## Perspectives

${Object.entries(review.perspectives || {}).map(([k, p]) => `### ${k.replace(/_/g, " ")}
${(p.observations || []).map((o) => `- ${o.t != null ? `**${o.t}s**` : ""} ${o.scene ? `\`${o.scene}\`` : ""} ${o.seen || "_no observation_"} ${o.verdict ? `→ **${o.verdict}**` : ""}`).join("\n")}
${p.verdict ? `\n_${p.verdict}_` : ""}`).join("\n\n")}

## Revision history

${(review.revisions || []).length ? (review.revisions || []).map((r, i) =>
  `${i + 1}. ${r.what} → ${r.change} ${r.after ? `(score ${r.before}→${r.after})` : ""}`).join("\n") : "_No revisions recorded yet._"}

## How to act on this

1. Fix every **CRITICAL** finding. No score overrides one.
2. Fix the major findings that a viewer would notice in the first 3 seconds.
3. Re-render, then \`npm run critique -- ${slug} --strict\` again, with \`iteration\` incremented.
4. Never lower a score to pass. Never delete a finding without \`declined\` + a reason.
`;
writeFileSync(reportPath, md);

/* ---- 7. Print ------------------------------------------------------------ */
console.log(`${BOLD(`Alomato · critique ${slug}`)}  ${DIM(`${json.video} · ${duration.toFixed(2)}s · iteration ${json.iteration}/${MAX_ITERATIONS}`)}`);
if (metrics) {
  ok(`measured ${metrics.summary.frameCount} frames across ${timeline.length} scenes`);
  summaryLines(metrics).forEach((l) => console.log(`  ${l}`));
} else {
  warn(`frame measurement unavailable (${measureError}) — findings below come from the review alone. That is weaker, not better.`);
}
for (const f of findings.filter((x) => x.severity === "critical")) {
  console.log(`  ${bad ? "" : ""}${"\x1b[31m✗\x1b[0m"} ${BOLD(f.id)} ${f.what}`);
  console.log(`      ${DIM("evidence:")} ${f.evidence.slice(0, 160)}`);
  console.log(`      ${DIM("fix:")} ${f.fix.slice(0, 160)}`);
}
for (const f of findings.filter((x) => x.severity !== "critical").slice(0, 8)) {
  console.log(`  ${warn ? "" : ""}${"\x1b[33m!\x1b[0m"} ${f.id} ${f.what}`.slice(0, 180));
}
console.log("");
v.pass
  ? ok(`PASS — ${score}/${MAX_TOTAL}. No critical defects.`)
  : bad(`FAIL — ${score}/${MAX_TOTAL}. ${v.reasons.join(" ")}`);
console.log(`  ${DIM("wrote")} out/critique.json · out/CRITIQUE.md · frames in out/critique-frames/`);
if (!v.pass) {
  console.log(`\n  ${BOLD("Next:")} fix the findings, re-render, increment "iteration" in out/critique.json, re-run.`);
  console.log(`  ${DIM("Do not lower a score to pass this gate.")}`);
}

function summaryLines(m) {
  const s = m.summary;
  const dup = (m.duplicates || []).length;
  return [
    `ink coverage ${(s.inkMin * 100).toFixed(1)}–${(s.inkMax * 100).toFixed(1)}% · flat frames ${s.flatFrames.length}`,
    `near-duplicate compositions ${dup} · opacity jumps ${(m.jumps || []).length} · off-palette max ${(s.paletteViolationMax * 100).toFixed(2)}%`,
    (() => {
      // Report the worst SETTLED intrusion. A mask transition legitimately
      // drags content past the frame edge on its way in, so quoting the
      // motion-phase maximum would be alarming and meaningless.
      const settled = (m.frames || []).filter((f) => f.phase !== "motion");
      const worst = settled.reduce((a, f) => Math.max(a, f.edgeInSafeMargin || 0), 0);
      const border = settled.reduce((a, f) => Math.max(a, f.edgeAtFrameBorder || 0), 0);
      return `settled-frame safe-margin intrusion max ${worst.toFixed(0)}px · border contact ${border.toFixed(0)}px`;
    })(),
  ].map((x) => DIM(x));
}

if (has("--strict") && !v.pass) process.exit(1);
if (!metrics && !has("--allow-unmeasured")) {
  // A review with no measurement is exactly the self-approval this gate exists
  // to prevent; allow it only explicitly.
  if (!v.pass) process.exit(1);
  die("Measurement failed. Install python3 + numpy + Pillow, or pass --allow-unmeasured to review by eye alone (weaker, and recorded as such).");
}
process.exit(v.pass ? 0 : 1);
