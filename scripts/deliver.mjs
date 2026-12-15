#!/usr/bin/env node
/* deliver — the final gate. Nothing leaves the kit without passing this.

   Why a separate command: "render finished" and "video is deliverable" used to
   be the same event, which is how technically-valid, visually-mediocre films
   get shipped. This command is the only thing that produces a DELIVERY.md, and
   it refuses unless:

     · the render exists and matches the plan's canvas/duration
     · inspect (container, loudness, sound, frames) is clean
     · critique (measured frames + written review from four perspectives) passes
       at 90/100 with zero critical defects

   It does not trust out/critique.json blindly: it checks the review was written
   AFTER this render (mtime + a hash of the file), so a passing review from an
   older cut cannot be reused to wave a new render through.

   Usage: node scripts/deliver.mjs <slug> [--strict]
   Exit:  0 delivered · 1 blocked
*/
import { join } from "node:path";
import { existsSync, readdirSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { projectDir, readJson, ffprobeBin, run, ok, warn, bad, die, BOLD, DIM, ROOT } from "./lib/sh.mjs";
import { planPosterFindings } from "./lib/critique-rules.mjs";

const slug = process.argv[2];
const dir = projectDir(slug);
const reviewPath = join(dir, "out", "critique.json");
const qcPath = join(dir, "out", "critique.json");

function hashFile(p) {
  return createHash("sha256").update(readFileSync(p)).digest("hex").slice(0, 16);
}

/* ---- 1. The render ------------------------------------------------------ */
const outDir = join(dir, "out");
if (!existsSync(outDir)) die(`No out/ folder.  npm run demo -- --render`);
const finals = readdirSync(outDir).filter((f) => /\.mp4$/i.test(f) && !/-draft/.test(f));
if (!finals.length) die(`Only a draft render exists. A draft is never a delivery:  npm run demo -- --render`);
const video = join(outDir, finals[0]);
const plan = readJson(join(dir, "plan.json"), {});
const fp = ffprobeBin();
const probe = JSON.parse(run(fp, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", video]).stdout);
const v = (probe.streams || []).find((s) => s.codec_type === "video");
const a = (probe.streams || []).find((s) => s.codec_type === "audio");
const dur = +(probe.format?.duration || 0);

const blocks = [];
if (plan.width && v && (+v.width !== +plan.width || +v.height !== +plan.height))
  blocks.push(`Canvas is ${v.width}×${v.height}; plan says ${plan.width}×${plan.height}. Render without --scale/--draft.`);
if (plan.duration && Math.abs(dur - plan.duration) > 0.6)
  blocks.push(`Duration ${dur.toFixed(2)}s vs plan ${plan.duration}s.`);
if (plan.audio && !a) blocks.push("Plan declares narration but the file has no audio stream.");

/* ---- The phase boundary on the way OUT ----------------------------------
   `render` already refuses to build a delivery film in Phase 1, but a silent
   file produced with --no-audio during card inspection could otherwise be
   delivered: it has a video stream, so nothing above objects. A marketing film
   with no narration is not a film, it is a plate.

   The test is the same evidence-based one render uses, so the two cannot
   disagree about what counts as a voice. */
const { phaseOf } = await import("./lib/phase.mjs");
const phase = phaseOf(dir, plan);
if (phase.phase !== 2) {
  blocks.push(
    `This project is in PHASE 1 (${phase.reason}). A marketing film is delivered spoken, not silent.`
    + (phase.blocking.length ? " " + phase.blocking.join(" ") : "")
    + ` Place the customer's narration and re-render: npm run analyze -- ${slug}`
  );
}
if (!a) blocks.push("The render has no audio stream at all — this is a silent plate.");

/* ---- 2. inspect (container / sound / frames) ---------------------------- */
console.log(`${BOLD(`Alomato · deliver ${slug}`)}  ${DIM(finals[0])}`);
const insp = spawnSync("node", [join(ROOT, "scripts", "inspect.mjs"), slug], { encoding: "utf8" });
const qc = readJson(join(outDir, "QC.md"), null);
const qcText = existsSync(join(outDir, "QC.md")) ? readFileSync(join(outDir, "QC.md"), "utf8") : "";
const qcFail = (qcText.match(/^\|\s*FAIL/gm) || []).length;
const qcPass = (qcText.match(/^\|\s*PASS/gm) || []).length;
if (insp.status !== 0) blocks.push("inspect failed — see out/QC.md.");
if (qcFail > 0) blocks.push(`inspect reports ${qcFail} FAIL line(s) in out/QC.md.`);
ok(`inspect: ${qcPass} pass · ${qcFail} fail`);

/* ---- 2c. poster gate (plan-level, independent of the review) ------------
   A deliverable that is a sequence of posters is not a deliverable. This is
   checked from timeline.json here as well as in critique, so a review file that
   was written before the plan changed cannot wave a slideshow through. */
/* Both plan-level gates, from one source of truth, on either plan file.
   Running only the poster gate let a film through with an unexplained
   photograph in it — `unrelated-stock` is a critical id and delivery is the
   last place it can be enforced. */
const posterPlan = readJson(join(dir, "timeline.json"), null)
  || readJson(join(dir, "plan.json"), null);
if (posterPlan) {
  const found = planPosterFindings(posterPlan);
  for (const f of found) {
    blocks.push(`PLAN GATE (${f.id}): ${f.what} ${f.fix || ""}`.trim());
  }
}

/* ---- 3. critique (the mandatory visual gate) ---------------------------- */
if (!existsSync(reviewPath)) {
  blocks.push("no out/critique.json — the video was never visually scrutinised. Run: npm run critique -- " + slug);
} else {
  const review = readJson(reviewPath, {});
  const reviewMtime = statSync(reviewPath).mtimeMs;
  const videoMtime = statSync(video).mtimeMs;
  const videoHash = hashFile(video);
  if (review.videoHash && review.videoHash !== videoHash)
    blocks.push(`The critique on file was written for a DIFFERENT render (${review.videoHash} vs ${videoHash}). Re-run critique on this cut.`);
  if (reviewMtime < videoMtime)
    blocks.push("The critique is older than the render it claims to judge. Re-run: npm run critique -- " + slug);
  if (!review.pass) {
    blocks.push(`critique FAILS: ${review.score}/${review.maxScore} — ${(review.reasons || []).join(" ")}`);
    for (const f of (review.findings || []).filter((x) => x.severity === "critical").slice(0, 5))
      console.log(`    ${bad("")}${f.id}: ${f.what}`);
  } else {
    ok(`critique: PASS ${review.score}/${review.maxScore} · ${review.counts.critical} critical · ${review.counts.major} major · ${review.counts.minor} minor`);
    if (review.exhausted) blocks.push("critique reached its iteration limit without a clean pass.");
  }
}

if (blocks.length) {
  console.log("");
  blocks.forEach((b) => bad(b));
  console.log(`\n  ${BOLD("Not delivered.")} ${DIM("A video with known defects is not a delivery — it is a render someone shipped.")}`);
  process.exit(1);
}

/* ---- 4. Write the delivery record --------------------------------------- */
const review = readJson(reviewPath, {});
const delivered = {
  schema: 1,
  project: slug,
  file: `out/${finals[0]}`,
  deliveredAt: new Date().toISOString(),
  video: { codec: v?.codec_name, width: v?.width, height: v?.height, fps: v?.r_frame_rate, duration: +dur.toFixed(2) },
  audio: a ? { codec: a.codec_name, sampleRate: a.sample_rate, channels: a.channels } : null,
  inspect: { pass: qcPass, fail: qcFail, report: "out/QC.md" },
  critique: {
    score: review.score, maxScore: review.maxScore, iteration: review.iteration,
    counts: review.counts, report: "out/CRITIQUE.md",
    revisions: (review.review?.revisions || []).length,
  },
  remainingWarnings: review.counts?.minor || 0,
};
writeFileSync(join(outDir, "DELIVERY.md"), `# Delivery — ${slug}

Delivered ${delivered.deliveredAt}
File: \`${delivered.file}\`

| | |
| --- | --- |
| video | ${delivered.video.codec} ${delivered.video.width}×${delivered.video.height} @ ${delivered.video.fps} |
| audio | ${a ? `${delivered.audio.codec} ${delivered.audio.sampleRate}Hz ${delivered.audio.channels}ch` : "none"} |
| duration | ${delivered.video.duration}s |
| technical QC | ${qcPass} pass · ${qcFail} fail (\`out/QC.md\`) |
| visual self-critique | **${review.score}/${review.maxScore}** — iteration ${review.iteration}, ${delivered.critique.revisions} revision(s) (\`out/CRITIQUE.md\`) |
| remaining minor findings | ${review.counts.minor} |

Both gates passed. The numbers above come from the rendered file, not from the
plan: \`inspect\` probes the container and measures the mix, \`critique\` samples
frames across every scene and scores them against a written review.

Delivering with known unresolved findings is not permitted by this kit. If you
believe a finding is wrong, decline it in \`out/critique.json\` with a reason —
that decision is recorded in \`out/CRITIQUE.md\`.
`);
ok("wrote out/DELIVERY.md");
console.log(`\n  ${BOLD("Delivered.")} ${DIM(`${review.score}/${review.maxScore} · ${qcPass} technical checks · 0 blocking findings`)}`);
