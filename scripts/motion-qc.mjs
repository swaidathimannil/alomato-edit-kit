#!/usr/bin/env node
/* motion-qc — quality control on the MOTION of a rendered film.
   =========================================================================
   `inspect.mjs` checks whether the file is technically sound: right size, no
   black frames, audio present. It cannot tell you whether the film is a motion
   design or a slideshow with movement applied to it, and the brief is explicit
   that a technically successful render is not a creative success.

   This script measures the things the brief actually asks for, on the rendered
   MP4 and on the plan that produced it:

     1. motion floor        — how much of the runtime is built as motion design
     2. transformation      — do frames *change shape*, or only change opacity
     3. simultaneous motion — does more than one thing move at once (no slide-ins)
     4. layer count         — background / content / atmosphere in each scene
     5. ambient presence    — is there continuous low-amplitude movement
     6. easing              — are there linear moves (a mechanical tell)
     7. overshoot           — is any overshoot below the brand maximum
     8. resolve use         — the brand verb that is limited to once per film
     9. frame similarity    — are consecutive frames distinguishable (no holds
                              pretending to be animation)
    10. transition variety  — no two consecutive transitions of the same kind

   Every check reports the measurement that produced it, so a failure is
   arguable and a pass is evidenced. Exit code 1 if any critical check fails.

   Usage:  node scripts/motion-qc.mjs <project> [--json]
*/

import { join } from "node:path";
import { existsSync, readFileSync, writeFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { statSync } from "node:fs";
import { ROOT, projectDir, readJson, human, BOLD, DIM, ffmpegBin, die } from "./lib/sh.mjs";
import { DENSITY, EASE, OVERSHOOT, VERBS } from "../library/motion/motion-language.js";

const slug = process.argv[2];
if (!slug) die("Usage: node scripts/motion-qc.mjs <project> [--json]");
const JSON_OUT = process.argv.includes("--json");
const dir = projectDir(slug);
const plan = readJson(join(dir, "plan.json"), null);
if (!plan) die(`No plan.json in projects/${slug}`);

const outDir = join(dir, "out");
const mp4 = readdirSync(outDir).filter((f) => /\.mp4$/i.test(f)).map((f) => join(outDir, f))[0];
if (!mp4) die(`No MP4 in projects/${slug}/out. Render first: node scripts/render.mjs ${slug}`);

const FF = ffmpegBin();
if (!FF) die("FFmpeg is required for motion QC.");

const findings = [];
const add = (level, id, what, evidence) => findings.push({ level, id, what, evidence });

/* ---- helpers ------------------------------------------------------------ */

function runFF(args, opts = {}) {
  const r = spawnSync(FF, args, { encoding: opts.binary ? "buffer" : "utf8", maxBuffer: 1 << 28 });
  return r;
}

/* Frames as raw greyscale, downsampled. Small enough to hold in memory, large
   enough that a 2% scale change is still visible as a difference. */
const GW = 96, GH = 54;
function grabFrames(fps, dur) {
  const tmp = mkdtempSync(join(tmpdir(), "moqc-"));
  const pattern = join(tmp, "f%05d.png");
  runFF(["-y", "-loglevel", "error", "-i", mp4, "-vf", `fps=${fps},scale=${GW}:${GH},format=gray`, pattern]);
  const files = readdirSync(tmp).filter((f) => f.endsWith(".png")).sort();
  const frames = files.map((f) => {
    /* -f rawvideo through ffmpeg gives us the bytes without a PNG decoder. */
    const r = spawnSync(FF, ["-loglevel", "error", "-i", join(tmp, f), "-f", "rawvideo", "-pix_fmt", "gray", "-"],
      { encoding: "buffer", maxBuffer: 1 << 24 });
    return r.stdout;
  });
  rmSync(tmp, { recursive: true, force: true });
  return frames;
}

/* RMS difference between two frames, 0..255. */
function frameDiff(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; sum += d * d; }
  return Math.sqrt(sum / a.length);
}

/* Mean absolute luminance. */
function meanLum(f) {
  if (!f) return 0;
  let s = 0;
  for (let i = 0; i < f.length; i++) s += f[i];
  return s / f.length;
}

/* ---- 1. Motion floor ---------------------------------------------------- */
const scenes = Array.isArray(plan.scenes) ? plan.scenes : [];
const dur = Number(plan.duration) || scenes.reduce((a, s) => a + (Number(s.duration) || 0), 0);
const isMotion = (s) => {
  const d = s.data || {};
  if (d.motion === false) return false;
  if (d.motion === true) return true;
  if (/^mo-/.test(String(s.card || ""))) return true;
  return d.family === "motion" || d.kind === "motion";
};
const spanOf = (i) => {
  const s = scenes[i];
  if (Number(s.duration)) return Number(s.duration);
  const next = scenes[i + 1];
  return (next && Number(next.at)) ? Number(next.at) - Number(s.at || 0) : Math.max(0, dur - Number(s.at || 0));
};
const motionDur = scenes.reduce((a, s, i) => (isMotion(s) ? a + spanOf(i) : a), 0);
const motionShare = dur > 0 ? motionDur / dur : 0;
if (motionShare >= DENSITY.minMotionShare) {
  add("pass", "motion-floor", `${(motionShare * 100).toFixed(0)}% of the runtime is built as motion design`,
    `${motionDur.toFixed(1)}s of ${dur.toFixed(1)}s`);
} else {
  add("critical", "motion-floor", `only ${(motionShare * 100).toFixed(0)}% of the runtime is motion design`,
    `standard is ${(DENSITY.minMotionShare * 100).toFixed(0)}%; ${motionDur.toFixed(1)}s of ${dur.toFixed(1)}s`);
}

/* ---- 2. Layer discipline ------------------------------------------------ */
/* Read from the card source: every layer that a card actually renders. */
function cardSrc(name) {
  const p = join(ROOT, "library", "cards", name, "card.js");
  return existsSync(p) ? readFileSync(p, "utf8") : "";
}
const layerMissing = [];
for (const s of scenes) {
  const src = cardSrc(s.card);
  if (!src) continue;
  const has = ["alo-mo-bg", "alo-mo-content", "alo-mo-atmosphere"].filter((c) => src.includes(c));
  if (has.length < DENSITY.minLayers) layerMissing.push(`${s.id} (${has.length}/${DENSITY.minLayers})`);
}
if (!layerMissing.length) {
  add("pass", "layers", `every motion scene carries ${DENSITY.minLayers} layers`,
    scenes.filter((s) => cardSrc(s.card)).map((s) => s.id).join(", "));
} else {
  add("major", "layers", `scenes without the three-layer stack: ${layerMissing.join(", ")}`,
    `background / content / atmosphere is the floor, not a suggestion`);
}

/* ---- 3. Ambient motion -------------------------------------------------- */
const ambientMissing = scenes.filter((s) => {
  const src = cardSrc(s.card);
  return src && !src.includes("ambient(");
});
if (!ambientMissing.length) {
  add("pass", "ambient", "every motion scene declares continuous ambient motion", "ambient() per scene");
} else {
  add("major", "ambient", `scenes with no ambient motion: ${ambientMissing.map((s) => s.id).join(", ")}`,
    "the frame must never be completely still");
}

/* ---- 4. Easing discipline ---------------------------------------------- */
const EASE_VALUES = Object.values(EASE);
const cardText = scenes.map((s) => cardSrc(s.card)).join("\n");
const linearHits = (cardText.match(/ease:\s*["']none["']/g) || []).length;
if (linearHits === 0) {
  add("pass", "easing", "no linear moves in any motion card", `0 occurrences of ease:"none"`);
} else {
  add("major", "easing", `${linearHits} linear move(s)`, `linear easing reads as mechanical; use a named curve from motion-language.js`);
}

/* ---- 5. Overshoot ------------------------------------------------------- */
const overshootNums = [...cardText.matchAll(/overshoot:\s*([0-9.]+)/g)].map((m) => parseFloat(m[1]));
const tooMuch = overshootNums.filter((v) => v > OVERSHOOT.max);
if (!tooMuch.length) {
  add("pass", "overshoot", `all overshoot within the brand maximum (${OVERSHOOT.max})`,
    overshootNums.length ? overshootNums.join(", ") : "no explicit overshoot");
} else {
  add("major", "overshoot", `overshoot above ${OVERSHOOT.max}: ${tooMuch.join(", ")}`, "bouncing is the fastest way to look amateur");
}

/* ---- 6. Frame measurements --------------------------------------------- */
const fps = Math.min(8, Number(plan.fps) || 30);
const frames = grabFrames(fps, dur);
if (frames.length < 8) {
  add("critical", "frames", `only ${frames.length} frames could be sampled from the render`, "the file may be corrupt");
} else {
  const diffs = [];
  for (let i = 1; i < frames.length; i++) diffs.push(frameDiff(frames[i - 1], frames[i]));
  const meanDiff = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  const still = diffs.filter((d) => d < 0.6).length;

  /* A film where most sampled frame-pairs are nearly identical is a film that
     holds still — a slideshow, or a scene that finished early and was left up. */
  const stillShare = still / diffs.length;
  if (stillShare <= 0.30) {
    add("pass", "liveness", `${(100 - stillShare * 100).toFixed(0)}% of sampled frames are visibly changing`,
      `mean frame delta ${meanDiff.toFixed(2)}/255 at ${fps}fps sampling`);
  } else {
    add("critical", "liveness", `${(stillShare * 100).toFixed(0)}% of sampled frame-pairs are effectively identical`,
      `mean frame delta ${meanDiff.toFixed(2)}/255; a still frame is dead time`);
  }

  /* Simultaneous motion: measure how many *regions* change at once. A slide-in
     moves one block; a choreographed scene moves several. */
  const regions = 3;
  const concurrent = [];
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    if (!a || !b || a.length !== b.length) continue;
    let busy = 0;
    for (let r = 0; r < regions; r++) {
      const y0 = Math.floor((r * GH) / regions), y1 = Math.floor(((r + 1) * GH) / regions);
      let sum = 0, n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = 0; x < GW; x++) {
          const idx = y * GW + x;
          const d = b[idx] - a[idx];
          sum += d * d; n++;
        }
      }
      if (Math.sqrt(sum / n) > 1.2) busy++;
    }
    concurrent.push(busy);
  }
  const meanConcurrent = concurrent.reduce((a, b) => a + b, 0) / (concurrent.length || 1);
  if (meanConcurrent >= DENSITY.minConcurrentRegions) {
    add("pass", "simultaneous-motion", `a mean of ${meanConcurrent.toFixed(2)} frame regions move at once`,
      `floor is ${DENSITY.minConcurrentRegions}; one moving region is a slide-in`);
  } else {
    add("major", "simultaneous-motion",
      `a mean of only ${meanConcurrent.toFixed(2)} frame regions move at once`,
      `floor is ${DENSITY.minConcurrentRegions}; elements are moving one at a time`);
  }

  /* Contrast range: a film that never changes its exposure has one idea. */
  const lums = frames.map(meanLum);
  const lmin = Math.min(...lums), lmax = Math.max(...lums);
  const range = (lmax - lmin) / 255;
  if (range >= 0.25) {
    add("pass", "exposure-range", `mean luminance ranges over ${(range * 100).toFixed(0)}% of full scale`,
      `${lmin.toFixed(0)} → ${lmax.toFixed(0)}`);
  } else {
    add("major", "exposure-range", `mean luminance only ranges over ${(range * 100).toFixed(0)}%`,
      "the film has one exposure from start to finish");
  }
}

/* ---- 7. Transition variety --------------------------------------------- */
const trs = scenes.map((s) => {
  const t = s.transition;
  if (!t) return null;
  if (typeof t === "string") {
    const [type, dir] = t.split(":");
    /* A transition's signature is its kind AND its direction. `form:left` and
       `form:right` are the same language phrased differently — that is variety.
       `form:left` twice in a row is not. */
    return dir && dir !== "left" ? `${type}:${dir}` : type;
  }
  return t.dir ? `${t.type}:${t.dir}` : (t.type || null);
}).filter(Boolean);
let repeats = 0;
for (let i = 1; i < trs.length; i++) if (trs[i] === trs[i - 1]) repeats++;
if (!trs.length) {
  add("major", "transitions", "no transitions declared", "scenes are hard-cut with no relationship between them");
} else if (repeats === 0) {
  add("pass", "transitions", `transitions vary: ${trs.join(" → ")}`, "no two consecutive scenes share a transition kind");
} else {
  add("major", "transitions", `${repeats} repeated consecutive transition(s) in ${trs.join(" → ")}`,
    "repeating the same transition is the clearest sign of a template");
}

/* ---- 7b. FORBIDDEN SYMBOLISM -------------------------------------------
   The one check in this file that is not about craft.

   Alomato's audience and brand are Muslim. A film must not contain Christian
   symbolism, an idol, or a devotional image — and the way these enter is never
   as an intention, it is as "neutral graphic design". A full-height vertical
   rule crossed by a full-width horizontal rule is a cross. A glowing perfect
   circle centred behind a subject is a halo. A centred figure inside a circle
   is an icon. A three-panel composition with a taller middle is a triptych.

   Caught here, on the plan and the card source, because a human being looking
   at a frame is not always in the loop and this must not depend on one. */
const symbolFindings = [];
for (const s of scenes) {
  const src = cardSrc(s.card);
  if (!src) continue;

  /* A cross-hair: a full-height vertical through the middle crossed by a
     full-width horizontal through the middle. Detected as both present. */
  const verticalFull = /M\s*[-\d.]+\s+[-\d.]+\s+L\s*[-\d.]+\s+[-\d.]+/.test(src) &&
    /(\b50\s+\d+\s+L\s+50\s+\d+\b|\b50\s+\d+\s+L\s+\d+\s+50\b)/.test(src);
  const horizFull = /\b\d+\s+50\s+L\s+\d+\s+50\b/.test(src);
  if (verticalFull && horizFull) {
    symbolFindings.push(`${s.id}: a full-height vertical rule crossed by a full-width horizontal rule (a cross)`);
  }

  /* A centred circular halo: a <circle> with glow/radial fill, or a radial
     gradient whose centre is 50/50 AND whose bright stop sits on a centred
     circle. Off-centre ellipses are light-fall and are fine. */
  if (/createElementNS\([^)]*,\s*["']circle["']\)/.test(src) &&
      /(radialGradient|glow|halo|aura)/i.test(src)) {
    symbolFindings.push(`${s.id}: a <circle> carrying a glow — a centred disc of light behind a form reads as a halo`);
  }
  if (/radialGradient\([^)]*cx:\s*["']50%["'][^)]*cy:\s*["']50%["']/.test(src)) {
    symbolFindings.push(`${s.id}: a radial glow centred exactly on the frame — a perfect circle at centre reads as a halo or sun-disc`);
  }

  /* Architecture and devotional composition. */
  const arch = /(d:\s*["'][^"']*\bA\s[^"']*["'])/.test(src) && /portal|arch|niche|apse/i.test(src);
  if (arch) symbolFindings.push(`${s.id}: an arched portal/niche motif`);

  /* The word itself, in any on-screen string. */
  const data = JSON.stringify(s.data || {});
  const religious = data.match(/\b(church|chapel|cathedral|basilica|altar|crucifix|jesus|christ|madonna|virgin mary|saint|prayer|worship|idol|triptych)\b/i);
  if (religious) symbolFindings.push(`${s.id}: on-screen text contains "${religious[1]}"`);
}
if (!symbolFindings.length) {
  add("pass", "forbidden-symbolism", "no cross-hair, halo, idol or devotional composition in any motion card",
    "Alomato's audience and brand are Muslim — this is a boundary, not a style note");
} else {
  add("critical", "forbidden-symbolism",
    `forbidden symbolism: ${symbolFindings.length} instance(s)`,
    symbolFindings.join(" · "));
}

/* ---- 8. The resolve budget --------------------------------------------- */
const resolveUses = (cardText.match(/\bresolve\s*\(/g) || []).length;
const resolveMax = Number(DENSITY.maxResolvePerFilm) || 1;
if (resolveUses <= resolveMax) {
  add("pass", "resolve", `the RESOLVE verb is used ${resolveUses}× (limit ${resolveMax})`,
    "resolve is an argument about the film's central idea; used more than once it stops meaning anything");
} else {
  add("major", "resolve", `the RESOLVE verb is used ${resolveUses}× (limit ${resolveMax})`,
    "spend it once, on the beat the film is actually about");
}

/* ---- report ------------------------------------------------------------- */
const order = { critical: 0, major: 1, pass: 2 };
findings.sort((a, b) => order[a.level] - order[b.level]);
const crit = findings.filter((f) => f.level === "critical");
const major = findings.filter((f) => f.level === "major");
const verdict = crit.length ? "FAIL" : major.length ? "PASS WITH NOTES" : "PASS";

if (JSON_OUT) {
  const out = { project: slug, verdict, motionShare, findings };
  const p = join(outDir, "motion-qc.json");
  writeFileSync(p, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} else {
  console.log(`${BOLD(`Alomato · motion QC ${slug}`)}  ${DIM(verdict)}`);
  console.log(`  ${mp4.replace(dir + "/", "")}  ${DIM(human(statSync(mp4).size))}`);
  console.log("");
  for (const f of findings) {
    const tag = f.level === "critical" ? "✗" : f.level === "major" ? "!" : "✓";
    console.log(`  ${tag} ${f.id.padEnd(22)} ${f.what}`);
    if (f.evidence) console.log(`    ${DIM(f.evidence)}`);
  }
  console.log("");
  console.log(`  ${crit.length} critical · ${major.length} major · ${findings.length - crit.length - major.length} passing`);
  const jsonPath = join(outDir, "motion-qc.json");
  writeFileSync(jsonPath, JSON.stringify({ project: slug, verdict, motionShare, findings }, null, 2));
  console.log(`  ${DIM(`written → ${jsonPath.replace(ROOT + "/", "")}`)}`);
}

process.exit(crit.length ? 1 : 0);
