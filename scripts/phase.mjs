#!/usr/bin/env node
/* phase — report which phase a project is in, from evidence.

   Usage: node scripts/phase.mjs <slug>

   Prints the phase, the reason, what is blocking, and the frozen creative
   decisions from the hand-off (if one was recorded). This is the command an
   agent should run first when picking up an existing project: it answers
   "what state is this in?" without reading a chat log.
*/
import { join } from "node:path";
import { existsSync } from "node:fs";
import { projectDir, readJson, BOLD, DIM } from "./lib/sh.mjs";
import { phaseOf, HANDOFF_FILE } from "./lib/phase.mjs";

const slug = process.argv[2];
if (!slug || slug.startsWith("-")) {
  console.error("usage: node scripts/phase.mjs <slug>");
  process.exit(1);
}
const dir = projectDir(slug);
const plan = readJson(join(dir, "plan.json"), null) || readJson(join(dir, "project.json"), null) || {};

const p = phaseOf(dir, plan);
const handoff = existsSync(join(dir, HANDOFF_FILE)) ? readJson(join(dir, HANDOFF_FILE), null) : null;

console.log(`${BOLD("Alomato · phase")}  ${DIM(slug)}`);
console.log(`\n  ${BOLD(`PHASE ${p.phase}`)} — ${p.reason}`);
console.log(`  ${DIM("audio")}  ${p.audio || "none"}`);

if (p.phase === 1) {
  console.log(`\n  ${BOLD("Production is blocked.")} Phase 1 is a complete state.`);
  for (const b of p.blocking) console.log(`  ${DIM("·")} ${b}`);
  console.log(`\n  ${DIM("Deliver the script + speech instructions, then stop. Do not render.")}`);
} else {
  console.log(`\n  ${BOLD("Phase 2")} — audio-led production may proceed. The narration is the clock.`);
}

if (handoff) {
  console.log(`\n  ${BOLD("Frozen from Phase 1")} ${DIM(`(${handoff.handedOffAt ? handoff.handedOffAt.slice(0, 10) : "—"})`)}`);
  console.log(`  ${DIM("hook")}     ${handoff.hook && handoff.hook.id} "${String((handoff.hook && handoff.hook.spoken) || "").slice(0, 60)}"`);
  console.log(`  ${DIM("concept")}  ${handoff.creative && handoff.creative.chosenConcept}`);
  console.log(`  ${DIM("idea")}     ${String((handoff.creative && handoff.creative.centralIdea) || "").slice(0, 70)}`);
  console.log(`\n  ${DIM("Phase 2 continues THIS project. Changing a frozen decision is allowed —")}`);
  console.log(`  ${DIM("but it is a decision to make openly, not to drift away from.")}`);
} else if (p.phase === 2) {
  console.log(`\n  ${DIM("No hand-off recorded — this project predates the two-phase workflow.")}`);
}
