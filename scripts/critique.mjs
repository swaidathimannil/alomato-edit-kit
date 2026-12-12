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
  checkIntegrity, findingsFromMetrics, geometryFindings, planPosterFindings, mergeFindings, verdict,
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

/* ---- The ten scored categories (100 points) -----------------------------
   Weights follow the brief's emphasis: the first second and the composition
   decide whether the video is watched at all, so they carry more than finish. */
const CATEGORIES = [
  { key: "impact", label: "First-second visual impact", max: 12,
    asks: "Does frame 1 stop a thumb? Is the hook's evidence visible before any animation completes?" },
  { key: "composition", label: "Composition & layout", max: 12,
    asks: "Hierarchy readable? Asymmetry deliberate? Negative space used? Nothing in the platform margin?" },
  { key: "typography", label: "Typography", max: 11,
    asks: "One type system? Optical sizes right? Tracking consistent? Indic scripts shaped correctly?" },
  { key: "motion", label: "Motion design", max: 11,
    asks: "Every move has a purpose? Easing clean? No pop, no drift, no CSS fighting the seek?" },
  { key: "transitions", label: "Transitions", max: 8,
    asks: "Do cuts belong to the rhythm? Any empty frame, flicker or duplicated card at a boundary?" },
  { key: "story", label: "Visual storytelling", max: 12,
    asks: "Does the sequence of pictures carry the argument without the voice?" },
  { key: "variety", label: "Scene variety", max: 10,
    asks: "Different composition families? No near-duplicates? Contrast between dense and quiet?" },
  { key: "brand", label: "Brand consistency", max: 8,
    asks: "Palette, mark, red discipline, no neon or blue-purple, no editing of shared assets?" },
  { key: "sync", label: "Narration synchronisation", max: 8,
    asks: "Do cuts and reveals land on spoken words? Do captions track the voice?" },
  { key: "finish", label: "Overall professional finish", max: 8,
    asks: "Would a studio ship this? Any visibly unfinished scene?" },
];
const MAX_TOTAL = CATEGORIES.reduce((a, c) => a + c.max, 0);
const categoryKeys = CATEGORIES.map((c) => c.key);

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
  const planOnly = readJson(join(dir, "timeline.json"), null);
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
const plan = readJson(join(dir, "plan.json"), {});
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
  const m = String(t).match(/:(\d*\.?\d+)/);
  return m ? parseFloat(m[1]) : 0.5;
};

timeline.forEach((s, i) => {
  /* Clear the transition by more than a frame. At 60ms the "settled" sample
     still landed inside a 0.55s mask sweep and measured the mask, not the
     composed frame — it reported the `asleep` scene as blank when the scene is
     fine one frame later. */
  const SETTLE_MARGIN = 0.22;
  const past = trDur(s) + SETTLE_MARGIN;
  const settle = Math.min(s.start + Math.max(past, Math.min(0.9, s.len * 0.45)), s.start + s.len - 0.05);
  const mid = s.start + s.len * 0.55;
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
  const d = s.tr && typeof s.tr === "object" ? (s.tr.dur ?? 0) : 0;
  return [s.start, s.start + d];
});
const inTransition = (t) => transitionWindows.some(([a, b]) => b > a && t >= a && t < b);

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
  palette: ["#FBF3EE", "#FFFFFF", "#2E0D08", "#7C5A50", "#C02028", "#8E1218", "#A65D17"],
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

const ctx = { scenes: timeline.map((s) => ({ ...s, indic: indicScenes.has(s.id) })), duration, sceneAt, sceneIds: timeline.map((s) => s.id), captionedScenes };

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
const planForPoster = readJson(join(dir, "timeline.json"), null);
const posterFindings = planForPoster ? planPosterFindings(planForPoster) : [];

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
    categories: Object.fromEntries(CATEGORIES.map((c) => [c.key, { max: c.max, score: null, evidence: [] }])),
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
for (const c of CATEGORIES) {
  const got = cats[c.key] && typeof cats[c.key].score === "number" ? cats[c.key].score : 0;
  score += Math.max(0, Math.min(c.max, got));
}

/* Declined findings: allowed, but only with a written reason, and a measured
   critical cannot be declined at all. That is the difference between judgement
   and rationalisation. */
const accepted = new Set((review.accepted || []).map((a) => a.id));
const declined = new Map((review.declined || []).map((d) => [d.id, d.why || ""]));
const applied = measured.map((f) => {
  if (declined.has(f.id) && !CRITICAL_IDS.has(f.id)) return { ...f, declined: true, why: declined.get(f.id) };
  return f;
});

/* Integrity: contradictions between a high category score and the measurement. */
const contradictions = (key, c) => {
  const out = [];
  const has = (id) => measured.some((f) => f.id === id);
  if (key === "variety" && c.score / c.max > 0.6 && (has("repetitive-composition") || has("uniform-density")))
    out.push("the frames show repeated or monotone compositions");
  if (key === "composition" && c.score / c.max > 0.6 && (has("type-clipping") || has("frame-edge-type") || has("static-composition")))
    out.push("the frames show clipping, edge collisions or a static layout");
  if (key === "motion" && c.score / c.max > 0.6 && has("broken-animation"))
    out.push("consecutive frames jump hard enough to read as a pop");
  if (key === "brand" && c.score / c.max > 0.6 && has("palette-off-brand"))
    out.push("measured pixels sit outside the brand palette");
  if (key === "impact" && c.score / c.max > 0.6 && has("no-opening-impact"))
    out.push("the first second measures as visually empty");
  if (key === "typography" && c.score / c.max > 0.6 && (has("malayalam-broken") || has("unreadable")))
    out.push("type measures as broken or below the contrast floor");
  return out;
};
const integrity = checkIntegrity(review, { categoryKeys, contradictions });

const findings = mergeFindings([...measured, ...posterFindings], integrity);
const v = verdict({ score, findings, iterations: review.iteration || 1, maxIterations: MAX_ITERATIONS, review });

/* ---- 6. Write the artefacts --------------------------------------------- */
const json = {
  schema: 1, project: slug, video: video.replace(dir + "/", ""), videoHash,
  reviewedAt: new Date().toISOString(),
  iteration: review.iteration || 1, maxIterations: MAX_ITERATIONS,
  score, maxScore: MAX_TOTAL, passMark: PASS_MARK,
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
  categories: CATEGORIES.map((c) => ({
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

**${v.pass ? "PASS" : "FAIL"}** — ${score}/${MAX_TOTAL} (pass mark ${PASS_MARK})
${v.reasons.length ? v.reasons.map((r) => `- ${r}`).join("\n") : "- no blocking findings"}
${v.exhausted ? `\n> **Iteration limit reached.** This render did not meet the bar. The defects below are unresolved and must be reported as such — not re-described as acceptable.\n` : ""}

## Scores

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
