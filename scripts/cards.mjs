#!/usr/bin/env node
/* cards — the visual variety engine.

   Two jobs:
     1. Answer "what could this beat be?" with real options, grouped by
        composition family, so an agent writing scene 7 does not reach for the
        same layout it used in scene 3.
     2. Audit a whole film for the failure no single scene can see: repetition.

   Usage:
     node scripts/cards.mjs list [--family diagram] [--dense airy]
     node scripts/cards.mjs jobs
     node scripts/cards.mjs suggest --job proof [--exclude statement,ui]
     node scripts/cards.mjs audit <project>

   Everything is read from library/card-meta.json, which is generated from the
   cards' own @alo annotations — so this tool cannot drift from the library.
*/
import { join } from "node:path";
import { existsSync } from "node:fs";
import { ROOT, projectDir, readJson, ok, warn, bad, die, BOLD, DIM } from "./lib/sh.mjs";

const argv = process.argv.slice(2);
const cmd = argv[0] || "list";
const get = (f, d) => { const i = argv.indexOf(f); return i > -1 ? argv[i + 1] : d; };
const has = (f) => argv.includes(f);

const meta = readJson(join(ROOT, "library", "card-meta.json"), null);
if (!meta) die("library/card-meta.json missing — run  npm run cards");

const FAMILY_ROLE = {
  typography: "words as the image",
  interface: "a screen the customer would hold",
  diagram: "a mechanism, drawn",
  object: "a physical thing carrying the idea",
  data: "a number or a shape that proves",
  split: "two states held against each other",
  brand: "identity, earned at the end",
};
const ALL_JOBS = [...new Set(Object.values(meta).flatMap((m) => m.jobs))].sort();

if (cmd === "list") {
  const fam = get("--family", null);
  const dense = get("--dense", null);
  const rows = Object.entries(meta)
    .filter(([, m]) => (!fam || m.family === fam) && (!dense || m.dense === dense))
    .sort((a, b) => a[1].family.localeCompare(b[1].family) || a[0].localeCompare(b[0]));
  let lastFam = null;
  for (const [name, m] of rows) {
    if (m.family !== lastFam) {
      console.log(`\n  ${BOLD(m.family)} ${DIM("— " + (FAMILY_ROLE[m.family] || "composition"))}`);
      lastFam = m.family;
    }
    console.log(`    ${name.padEnd(14)} ${DIM(m.axis.padEnd(12))} ${DIM(m.dense.padEnd(7))} ${DIM(m.motion.padEnd(9))} ${m.jobs.join(", ")}`);
    if (has("--long") && m.best[0]) console.log(`    ${" ".repeat(14)} ${DIM("best: " + m.best[0])}`);
  }
  console.log(`\n  ${rows.length} cards · families: ${[...new Set(rows.map(([, m]) => m.family))].join(", ")}`);
  console.log(DIM("  node scripts/cards.mjs suggest --job <job>   for options on one beat"));
}

if (cmd === "jobs") {
  console.log(`${BOLD("Narrative jobs")} ${DIM("— what a beat is for, and which cards can carry it")}\n`);
  for (const job of ALL_JOBS) {
    const cards = Object.entries(meta).filter(([, m]) => m.jobs.includes(job)).map(([n]) => n);
    console.log(`  ${job.padEnd(14)} ${DIM(cards.join(", "))}`);
  }
  console.log(`\n${DIM("  A job is not a card. 'proof' can be a chat, a stat, a kpi-row or a bar chart —")}`);
  console.log(DIM("  choose by what the audience needs to believe, not by what you used last."));
}

if (cmd === "suggest") {
  const job = get("--job", null);
  if (!job) die(`Pass a job: node scripts/cards.mjs suggest --job <${ALL_JOBS.join("|")}>`);
  const exclude = (get("--exclude", "") || "").split(",").filter(Boolean);
  const used = (get("--used", "") || "").split(",").filter(Boolean);
  const options = Object.entries(meta)
    .filter(([n, m]) => m.jobs.includes(job) && !exclude.includes(n))
    .sort((a, b) => (used.includes(a[0]) ? 1 : 0) - (used.includes(b[0]) ? 1 : 0));
  if (!options.length) die(`No card carries the job '${job}'. Jobs: ${ALL_JOBS.join(", ")}`);
  console.log(`${BOLD(`Options for '${job}'`)}  ${DIM(options.length + " cards")}\n`);
  const byFam = {};
  for (const [n, m] of options) (byFam[m.family] ||= []).push([n, m]);
  for (const [fam, list] of Object.entries(byFam)) {
    console.log(`  ${BOLD(fam)} ${DIM("— " + FAMILY_ROLE[fam])}`);
    for (const [n, m] of list) {
      const mark = used.includes(n) ? DIM(" (already used)") : "";
      console.log(`    ${n.padEnd(14)} ${DIM(m.dense.padEnd(7))} ${m.best[0] || ""}${mark}`);
      if (m.avoid) console.log(`    ${" ".repeat(14)} ${DIM("avoid: " + m.avoid)}`);
    }
    console.log();
  }
  console.log(DIM("  Pick the one that changes the film's visual rhythm — not the one you used last."));
}

if (cmd === "audit") {
  const slug = argv[1] && !argv[1].startsWith("--") ? argv[1] : argv[2];
  if (!slug) die("node scripts/cards.mjs audit <project>");
  const dir = projectDir(slug);
  const plan = readJson(join(dir, "plan.json"), null);
  if (!plan) die(`No plan.json in projects/${slug}`);
  const scenes = plan.scenes || [];
  const fams = scenes.map((s) => (meta[s.card] || {}).family || "typography");
  const counts = fams.reduce((a, f) => ((a[f] = (a[f] || 0) + 1), a), {});
  const total = scenes.length;

  console.log(`${BOLD(`Alomato · composition audit ${slug}`)}  ${DIM(`${total} scenes`)}`);
  console.log();
  for (const [f, n] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
    const pct = Math.round((n / total) * 100);
    const bar = "█".repeat(Math.max(1, Math.round(pct / 4)));
    console.log(`  ${f.padEnd(12)} ${String(n).padStart(2)}  ${DIM(bar)} ${pct}%`);
  }
  console.log();
  const problems = [];
  // runs
  let run = 1;
  for (let i = 1; i < fams.length; i++) {
    if (fams[i] === fams[i - 1]) {
      run++;
      if (run >= 3) problems.push(`${scenes[i - 2].id} → ${scenes[i].id}: ${run} consecutive '${fams[i]}' scenes`);
    } else run = 1;
  }
  const dominant = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  if (dominant && dominant[1] / total > 0.4) problems.push(`'${dominant[0]}' is ${Math.round((dominant[1] / total) * 100)}% of the film`);
  const axes = scenes.map((s) => (meta[s.card] || {}).axis || "left-asym");
  const axisCounts = axes.reduce((a, x) => ((a[x] = (a[x] || 0) + 1), a), {});
  const topAxis = Object.entries(axisCounts).sort((a, b) => b[1] - a[1])[0];
  if (topAxis && topAxis[1] / total > 0.55) problems.push(`every scene pulls the eye ${topAxis[0]} (${topAxis[1]}/${total}) — vary the axis`);

  if (!problems.length) ok("composition variety holds.");
  else problems.forEach((p) => warn(p));
  console.log(`\n  ${problems.length} finding(s) · cards: ${[...new Set(scenes.map((s) => s.card))].join(", ")}`);
  if (problems.length) process.exit(1);
}
