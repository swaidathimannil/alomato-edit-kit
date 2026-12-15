#!/usr/bin/env node
/* handoff — close Phase 1 and record that the project is waiting on a human.

   Usage: node scripts/handoff.mjs <slug>

   Why this is a command and not a paragraph of instructions: an agent that
   "remembers" to stop is not a safeguard. This writes SPEECH-HANDOFF.json into
   the project, which does three things a sentence cannot:

     1. Makes "waiting for the customer's audio" a STATE on disk, so the next
        session (or the next agent) knows where it left off instead of starting
        over or, worse, pressing on.
     2. Freezes the creative decisions made in Phase 1 — the hook, the central
        idea, the concept that won — so Phase 2 continues the same project
        rather than quietly inventing a different one.
     3. Gives `npm run render` something to refuse against.

   It refuses to record a hand-off that is not actually ready: no speech script,
   no voice direction, no approved hook, or a script that fails its own check.
*/
import { join } from "node:path";
import { existsSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { projectDir, readJson, ok, warn, bad, die, BOLD, DIM } from "./lib/sh.mjs";
import { phaseOf, HANDOFF_FILE } from "./lib/phase.mjs";

const slug = process.argv[2];
if (!slug) die("Usage: node scripts/handoff.mjs <slug>");
const dir = projectDir(slug);

const SCRIPT_FILES = ["GOOGLE-AI-STUDIO-SCRIPT.txt", "script/GOOGLE-AI-STUDIO-SCRIPT.txt"];
const VOICE_FILES = ["VOICE-DIRECTION.txt", "script/VOICE-DIRECTION.txt"];
const find = (list) => list.map((f) => ({ f, abs: join(dir, f) })).find((x) => existsSync(x.abs));

console.log(`${BOLD("Alomato · speech hand-off")}  ${DIM(slug)}`);

const plan = readJson(join(dir, "plan.json"), null) || readJson(join(dir, "project.json"), null) || {};

/* A hand-off already done is not an error — it is the state being confirmed. */
const existing = readJson(join(dir, HANDOFF_FILE), null);

const problems = [];

/* 1. The paste-ready script must exist. */
const scriptFile = find(SCRIPT_FILES);
if (!scriptFile) problems.push("no GOOGLE-AI-STUDIO-SCRIPT.txt — the customer cannot paste anything.");

/* 2. Voice direction must exist. A script without delivery direction produces a
      voice reading it flat, which is the single most common reason a good script
      underperforms. */
const voiceFile = find(VOICE_FILES);
if (!voiceFile) problems.push("no VOICE-DIRECTION.txt — the script has no delivery direction, so the voice will read it flat.");

/* 3. The script must pass its own gate. Running it here means the hand-off
      cannot certify a script the tooling would reject. */
if (scriptFile) {
  const r = spawnSync("node", [join(process.cwd(), "scripts", "check-speech-script.mjs"), slug,
    "--file", scriptFile.f], { encoding: "utf8" });
  if (r.status !== 0) problems.push(`check-speech-script fails on ${scriptFile.f} — fix it before handing over:\n${(r.stdout || "").split("\n").filter((l) => /✗|error/.test(l)).join("\n")}`);
}

/* 4. The hook must be approved. This is the creative priority made procedural:
      a film whose opening was never gated does not get to leave Phase 1. */
const hooksPath = join(dir, "research", "hooks.json");
const hooks = existsSync(hooksPath) ? readJson(hooksPath, {}) : null;
if (!hooks) {
  problems.push("no research/hooks.json — the hook was never engineered, so the opening is a guess.");
} else if (!hooks.approved) {
  problems.push("research/hooks.json records no approved hook. Run: npm run hook -- " + slug + " --gate");
} else {
  const h = (hooks.candidates || []).find((c) => c.id === hooks.approved);
  if (!h) problems.push(`hooks.json approves '${hooks.approved}' but no such candidate exists.`);
}

/* 5. A creative brief must exist, so Phase 2 inherits a concept rather than
      inventing one. */
const briefPath = join(dir, "creative-brief.json");
const brief = existsSync(briefPath) ? readJson(briefPath, null) : null;
if (!brief) problems.push("no creative-brief.json — Phase 2 would start from nothing and invent a different film.");

/* 6. Audio must NOT exist. If it does, this project is already in Phase 2 and a
      hand-off would be a lie. */
const phase = phaseOf(dir, plan);

if (problems.length) {
  bad(`${problems.length} problem(s) — Phase 1 is not ready to close:`);
  problems.forEach((p) => console.log(`  ${DIM("·")} ${p}`));
  console.log(`\n  ${DIM("A hand-off is a promise that the script is final. Fix these, not the record.")}`);
  process.exit(1);
}

if (phase.phase === 2) {
  warn("narration audio already exists — this project is in Phase 2. Recording a hand-off anyway would misrepresent its state.");
}

/* Freeze the creative decisions. Phase 2 reads this, so continuity is evidence
   rather than memory. */
const hook = (hooks.candidates || []).find((c) => c.id === hooks.approved) || {};
const record = {
  schema: 1,
  project: slug,
  handedOffAt: new Date().toISOString(),
  phase: 1,
  status: phase.phase === 2 ? "superseded-by-audio" : "awaiting-audio",
  /* The decisions Phase 2 must honour. If a later session wants to change one of
     these, it is a creative decision to make openly — not something to drift
     away from silently because nobody wrote it down. */
  creative: {
    centralIdea: brief && brief.centralIdea || null,
    insight: brief && brief.insight || null,
    chosenConcept: brief && brief.chosenConcept || null,
    audience: brief && brief.audience || null,
    wrongBelief: brief && brief.audiencePsychology && brief.audiencePsychology.wrongBelief || null,
    visualWorld: brief && brief.visualWorld || null,
    motionLanguage: brief && brief.motionLanguage || null,
  },
  hook: {
    id: hooks.approved,
    spoken: hook.spoken || null,
    visual: hook.visual || null,
    onScreenText: hook.on_screen_text || null,
    family: hook.family || null,
  },
  files: {
    script: scriptFile && scriptFile.f,
    voiceDirection: voiceFile && voiceFile.f,
    brief: brief ? "creative-brief.json" : null,
    hooks: hooks ? "research/hooks.json" : null,
  },
  waitingFor: "the customer's Google AI Studio narration audio, placed at plan.audio (conventionally audio/narration.wav)",
  nextStep: `Place the narration file, then run: npm run analyze -- ${slug}`,
};

writeFileSync(join(dir, HANDOFF_FILE), JSON.stringify(record, null, 2) + "\n");

ok(`Phase 1 closed — wrote ${HANDOFF_FILE}`);
console.log(`  ${DIM("·")} hook        ${record.hook.id || "—"} "${String(record.hook.spoken || "").slice(0, 56)}${String(record.hook.spoken || "").length > 56 ? "…" : ""}"`);
console.log(`  ${DIM("·")} concept     ${record.creative.chosenConcept || "—"}`);
console.log(`  ${DIM("·")} script      ${record.files.script}`);
console.log(`  ${DIM("·")} direction   ${record.files.voiceDirection}`);
console.log(`\n  ${BOLD("STOP.")} Phase 1 is complete. Do not build scenes, do not render, do not`);
console.log(`  synthesise a placeholder voice. Production is blocked until the customer's`);
console.log(`  narration audio exists. The render step enforces this — it is not advice.`);
if (existing) console.log(`  ${DIM("(re-recorded; previous hand-off replaced)")}`);
