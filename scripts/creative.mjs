#!/usr/bin/env node
/* creative — the gate between a request and a film.

   Two jobs, in order:

     creative --check <project>     validate the brief. Exits non-zero if it has
                                    not been thought through.
     creative --brief <project>     print what still has to be decided.

   And one report:

     creative --shots <project>     audit the shot language across the plan:
                                    distances, light, movement, footage share.

   The point of this file is that it can say no. A brief that reads "modern,
   clean, engaging" fails here, before a single frame renders, because the
   cheapest place to reject weak work is at the idea stage.
*/
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, ok, warn, bad as fail, BOLD, DIM } from "./lib/sh.mjs";
import {
  validateBrief, validateShot, artScore, lensFor, DISTANCES, LIGHTS,
  MOTIONS, PERSPECTIVES, STANDARDS, BRIEF_FIELDS,
} from "./lib/creative.mjs";

const argv = process.argv.slice(2);
const mode = argv.find((a) => a.startsWith("--")) || "--check";
const slug = argv.find((a) => !a.startsWith("--"));
if (!slug) {
  console.error("usage: creative --check|--brief|--shots <project-slug>");
  process.exit(2);
}
const dir = join(ROOT, "projects", slug);
if (!existsSync(dir)) { fail(`no project "${slug}" in projects/`); process.exit(2); }

const readJson = (f) => {
  const p = join(dir, f);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
};

const brief = readJson("creative-brief.json");
const plan = readJson("plan.json");

if (mode === "--brief") {
  if (!brief) {
    console.log(`No creative brief. Create projects/${slug}/creative-brief.json with:`);
    for (const f of BRIEF_FIELDS) console.log(`  ${f.key.padEnd(16)} ${f.because}`);
    process.exit(1);
  }
  console.log(`${brief.centralIdea || "(no central idea)"}`);
  console.log(`  client    ${brief.client || "—"}`);
  console.log(`  audience  ${brief.audience || "—"}`);
  console.log(`  belief    ${brief.belief || "—"}`);
  if (brief.objective) console.log(`  objective feel: ${brief.objective.emotional || "—"} · understand: ${brief.objective.intellectual || "—"}`);
  process.exit(0);
}

if (mode === "--check") {
  const res = validateBrief(brief);
  for (const w of res.warnings) warn(w);
  if (!res.ok) {
    console.error(`\nCreative brief rejected (${res.errors.length} problem(s)):\n`);
    for (const e of res.errors) console.error(`  ✗ ${e}`);
    console.error(`\nA film built without these decisions is a slideshow with music.\n`);
    process.exit(1);
  }
  ok(`creative brief valid — "${brief.centralIdea}"`);

  /* The shot language must hold across every media scene. */
  if (plan && Array.isArray(plan.scenes)) {
    let bad = 0;
    for (const s of plan.scenes) {
      const d = s.data || {};
      if (!d.media) continue;
      const v = validateShot({
        distance: d.distance, light: d.light, motion: d.motion,
        motionWhy: d.motionWhy, subject: d.subject,
      });
      for (const w of v.warnings) warn(`scene ${s.id}: ${w}`);
      for (const e of v.errors) { fail(`scene ${s.id}: ${e}`); bad++; }
    }
    if (bad) process.exit(1);
  }
  process.exit(0);
}

if (mode === "--shots") {
  if (!plan) { fail("no plan.json"); process.exit(2); }
  const scenes = plan.scenes || [];
  const media = scenes.filter((s) => (s.data || {}).media);
  const dur = Number(plan.duration) || scenes.reduce((a, s) => a + (Number(s.duration) || 0), 0);


  console.log(`Shot audit · ${slug}`);
  console.log(`  runtime        ${dur}s`);
  /* The share comes from artScore, which handles plans that time scenes by
     `at` rather than by `duration`. Recomputing it here would let the audit and
     the gate disagree about the same film. */
  const art = artScore(plan, null);
  console.log(`  motion share   ${(art.motionShare * 100).toFixed(0)}%  (standard: ≥${STANDARDS.minMotionShare * 100}%)`);
  console.log(`  footage share  ${(art.footageShare * 100).toFixed(0)}%  (ceiling: ≤${STANDARDS.maxFootageShare * 100}%)`);
  console.log(`  shots          ${media.length}  (standard: ≥${STANDARDS.minShots})`);
  console.log("");
  for (const s of scenes) {
    const d = s.data || {};
    if (!d.media) { console.log(`  ${s.id.padEnd(12)} graphic`); continue; }
    const dist = d.distance || "medium";
    const light = d.light || "—";
    const mot = d.motion || "—";
    console.log(`  ${s.id.padEnd(12)} ${dist.padEnd(7)} ${lensFor(dist).padEnd(6)} ${String(light).padEnd(10)} ${String(mot).padEnd(6)} ${d.motionWhy ? "" : DIM("(no stated reason)")}`);
  }
  console.log("");
  console.log(`  art score      ${art.score}/100  ${art.findings.length ? DIM(`${art.findings.length} finding(s)`) : ""}`);
  for (const f of art.findings) console.log(`    ${f.severity === "critical" ? "✗" : "!"} ${f.what} ${f.evidence}`);
  process.exit(art.score >= 90 ? 0 : 1);
}

if (mode === "--perspectives") {
  for (const p of PERSPECTIVES) {
    console.log(`${p.key} — ${p.asks}`);
    console.log(`  looks at: ${p.sees}`);
  }
  process.exit(0);
}

console.error(`unknown mode ${mode}`);
process.exit(2);
