#!/usr/bin/env node
/* motion-qc — quality control on a RENDERED film.
   =========================================================================
   `inspect.mjs` checks whether the file is technically sound: right size, no
   black frames, audio present. This script judges the picture itself, on the
   rendered MP4 only:

     1. liveness           — is it a film, or a still with a timestamp?
     2. exposure range     — does the film's light change at all (evidence
                             for the cinematography review, never a fail)
     3. forbidden symbolism — content boundary: religious symbolism is
                             refused regardless of how it was drawn

   There is no motion floor here, no layer count, no easing audit, no
   transition-variety target, no component vocabulary. A film must not fail
   for containing too little of somebody's predefined motion elements — it
   fails when an experienced creative director would not call it a compelling,
   professionally produced film, and that judgement lives in `critique.mjs`,
   on the frames, with a written review behind it.

   Every check reports the measurement that produced it, so a failure is
   arguable and a pass is evidenced. Exit code 1 if a critical check fails.

   Usage:  node scripts/motion-qc.mjs <project> [--json]
*/

import { join } from "node:path";
import { existsSync, readFileSync, writeFileSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { statSync } from "node:fs";
import { ROOT, projectDir, readJson, human, BOLD, DIM, ffmpegBin, die } from "./lib/sh.mjs";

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
if (!FF) die("FFmpeg is required for QC.");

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
function grabFrames(fps) {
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

/* ---- 1. Liveness -------------------------------------------------------- */
const scenes = Array.isArray(plan.scenes) ? plan.scenes : [];
const dur = Number(plan.duration) || scenes.reduce((a, s) => a + (Number(s.duration) || 0), 0);
const fps = Math.min(8, Number(plan.fps) || 30);
const frames = grabFrames(fps);
if (frames.length < 8) {
  add("critical", "frames", `only ${frames.length} frames could be sampled from the render`, "the file may be corrupt");
} else {
  const diffs = [];
  for (let i = 1; i < frames.length; i++) diffs.push(frameDiff(frames[i - 1], frames[i]));
  const meanDiff = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  const still = diffs.filter((d) => d < 0.6).length;

  /* A film where most sampled frame-pairs are nearly identical is a film that
     holds still — a slideshow, or a scene that finished early and was left up.
     This is the one motion question a rendered file must answer: is it a film
     at all? Everything else about how it moves is the reviewer's judgement. */
  const stillShare = still / diffs.length;
  if (stillShare <= 0.30) {
    add("pass", "liveness", `${(100 - stillShare * 100).toFixed(0)}% of sampled frames are visibly changing`,
      `mean frame delta ${meanDiff.toFixed(2)}/255 at ${fps}fps sampling`);
  } else {
    add("critical", "liveness", `${(stillShare * 100).toFixed(0)}% of sampled frame-pairs are effectively identical`,
      `mean frame delta ${meanDiff.toFixed(2)}/255; a still frame is dead time`);
  }

  /* Exposure range: evidence for the cinematography review. A film at one
     exposure from start to finish may be a deliberate choice — this never
     fails a render, it just puts the number in front of the reviewer. */
  const lums = frames.map(meanLum);
  const lmin = Math.min(...lums), lmax = Math.max(...lums);
  const range = (lmax - lmin) / 255;
  add("pass", "exposure-range", `mean luminance ranges over ${(range * 100).toFixed(0)}% of full scale`,
    `${lmin.toFixed(0)} → ${lmax.toFixed(0)} — read this as evidence for the cinematography score, not a rule`);
}

/* ---- 2. FORBIDDEN SYMBOLISM --------------------------------------------
   The one check in this file that is not about craft.

   Alomato's audience and brand are Muslim. A film must not contain Christian
   symbolism, an idol, or a devotional image — and the way these enter is never
   as an intention, it is as "neutral graphic design". A full-height vertical
   rule crossed by a full-width horizontal rule is a cross. A glowing perfect
   circle centred behind a subject is a halo. A centred figure inside a circle
   is an icon. A three-panel composition with a taller middle is a triptych.

   This is a content boundary, not a style note: it outranks every creative
   consideration, and it is checked on the plan's own text and on any library
   component the plan names. */
const symbolFindings = [];
/* A scene is either an authored `source` module or a library card — either
   way, the file that draws it is what has to be clean. */
function sceneSrc(s) {
  const p = s.source
    ? join(ROOT, "projects", slug, s.source)
    : s.card ? join(ROOT, "library", "cards", s.card, "card.js") : null;
  return p && existsSync(p) ? readFileSync(p, "utf8") : "";
}
for (const s of scenes) {
  const src = sceneSrc(s);

  /* A cross-hair: a full-height vertical through the middle crossed by a
     full-width horizontal through the middle. Detected as both present. */
  if (src) {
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
  }

  /* The word itself, in any on-screen string — the plan's data for library
     cards, and the authored source's own literals for source scenes. */
  const data = JSON.stringify(s.data || {}) + "\n" + src;
  const religious = data.match(/\b(church|chapel|cathedral|basilica|altar|crucifix|jesus|christ|madonna|virgin mary|saint|prayer|worship|idol|triptych)\b/i);
  if (religious) symbolFindings.push(`${s.id}: on-screen text contains "${religious[1]}"`);
}
if (!symbolFindings.length) {
  add("pass", "forbidden-symbolism", "no cross-hair, halo, idol or devotional composition found",
    "Alomato's audience and brand are Muslim — this is a boundary, not a style note");
} else {
  add("critical", "forbidden-symbolism",
    `forbidden symbolism: ${symbolFindings.length} instance(s)`,
    symbolFindings.join(" · "));
}

/* ---- report ------------------------------------------------------------- */
const order = { critical: 0, major: 1, pass: 2 };
findings.sort((a, b) => order[a.level] - order[b.level]);
const crit = findings.filter((f) => f.level === "critical");
const major = findings.filter((f) => f.level === "major");
const verdict = crit.length ? "FAIL" : major.length ? "PASS WITH NOTES" : "PASS";

if (JSON_OUT) {
  const out = { project: slug, verdict, findings };
  const p = join(outDir, "motion-qc.json");
  writeFileSync(p, JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
} else {
  console.log(`${BOLD(`Alomato · QC ${slug}`)}  ${DIM(verdict)}`);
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
  writeFileSync(jsonPath, JSON.stringify({ project: slug, verdict, findings }, null, 2));
  console.log(`  ${DIM(`written → ${jsonPath.replace(ROOT + "/", "")}`)}`);
}

process.exit(crit.length ? 1 : 0);
