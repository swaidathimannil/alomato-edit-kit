#!/usr/bin/env node
/* creative — the gate between a request and a film.

   Two jobs, in order:

     creative --check <project>     validate the brief. Exits non-zero if it has
                                    not been thought through.
     creative --brief <project>     print what still has to be decided.

   The point of this file is that it can say no. A brief that reads "modern,
   clean, engaging" fails here, before a single frame renders, because the
   cheapest place to reject weak work is at the idea stage.

   This gate judges the MESSAGE only. It never asks what the pictures will be —
   that decision belongs to the video agent after the handoff.
*/
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, ok, warn, bad as fail } from "./lib/sh.mjs";
import { validateBrief, PERSPECTIVES, BRIEF_FIELDS } from "./lib/creative.mjs";

const argv = process.argv.slice(2);
const mode = argv.find((a) => a.startsWith("--")) || "--check";
const slug = argv.find((a) => !a.startsWith("--"));
if (!slug) {
  console.error("usage: creative --check|--brief|--perspectives <project-slug>");
  process.exit(2);
}
const dir = join(ROOT, "projects", slug);
if (!existsSync(dir)) { fail(`no project "${slug}" in projects/`); process.exit(2); }

const readJson = (f) => {
  const p = join(dir, f);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
};

const brief = readJson("creative-brief.json");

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
    console.error(`\nA film built without these decisions is decoration.\n`);
    process.exit(1);
  }
  ok(`creative brief valid — "${brief.centralIdea}"`);
  process.exit(0);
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
