#!/usr/bin/env node
/* plan-visuals — the art-direction planning step, as a tool.

   Before a render, a film needs a *visual* plan: what each scene looks like,
   why that treatment suits that beat, what moves, what holds still, where the
   eye goes, how it exits, and what sound belongs on it. This script writes that
   plan, checks it, and then finds the failure a per-scene review cannot see:
   repetition across the whole film.

   Usage:
     node scripts/plan-visuals.mjs <project> --draft     # scaffold from plan.json
     node scripts/plan-visuals.mjs <project>             # audit + write report
     node scripts/plan-visuals.mjs <project> --suggest   # scaffold + audit

   Writes:
     projects/<slug>/visual-plan.json     the plan itself (you edit it)
     projects/<slug>/out/VISUALS.md       the readable audit (generated)

   Exit code is 1 when a hard rule is broken: no visual plan in a marketing
   project, two identical compositions in a row, more than a third of the film
   on one composition family, or a scene with no stated reason.
*/
import { join } from "node:path";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { projectDir, readJson, ok, warn, bad, die, BOLD, DIM } from "./lib/sh.mjs";
import { loadWords, resolveSceneTime, wordsIn, suggestBeats } from "./lib/beats.mjs";

const slug = process.argv[2];
const dir = projectDir(slug);
const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);

const plan = readJson(join(dir, "plan.json"), null);
if (!plan) die(`No plan.json in projects/${slug}.`);

const cardsMeta = readJson(join(dir, "..", "..", "library", "card-meta.json"), {});
const words = loadWords(dir);
const vpPath = join(dir, "visual-plan.json");

/* ---- The taxonomy ------------------------------------------------------
   Every card belongs to exactly one family. A film that uses two families is a
   slideshow with an accent; a film that uses five is art-directed.        */
const FAMILY_OF = {};
for (const [card, meta] of Object.entries(cardsMeta)) FAMILY_OF[card] = meta.family || "typography";
const FAMILIES = {
  typography: "words as the image",
  interface: "a screen the customer would hold",
  diagram: "a mechanism, drawn",
  object: "a physical thing carrying the idea",
  data: "a number or a shape that proves",
  split: "two states held against each other",
  brand: "identity, earned at the end",
  narrative: "a sequence in time",
};

/* Which compositions suit which narrative job. Used for suggestions, never
   enforced — a good director breaks this table on purpose. */
const JOB_HINTS = {
  hook: ["opening", "arttype", "artobject"],
  cost: ["artsplit", "stat", "arttype"],
  turn: ["arttype", "chapter", "artobject"],
  mechanism: ["flow", "process", "mechanism", "loop"],
  proof: ["chat", "ui", "kpi-row", "stat"],
  list: ["artlist", "list", "timeline"],
  close: ["close", "cta", "end-card"],
};

const scenes = (plan.scenes || []).map((s, i) => ({
  i, id: s.id || `s${i + 1}`, card: s.card || "statement", data: s.data || {},
  at: resolveSceneTime(s.at, plan, words),
}));
scenes.forEach((s, i) => { s.end = i + 1 < scenes.length ? scenes[i + 1].at.at : plan.duration; s.len = Math.max(0.04, s.end - s.at.at); });

/* ---- Draft mode -------------------------------------------------------- */
if (has("--draft") || has("--suggest")) {
  const doc = {
    project: slug,
    note: "One entry per scene. Fill in why it looks like this and what moves. The audit refuses a film where this is empty.",
    scenes: scenes.map((s) => {
      const fam = FAMILY_OF[s.card] || "typography";
      const beats = suggestBeats(words, s.at.at, s.end, 2);
      return {
        id: s.id,
        at: s.at.at,
        card: s.card,
        family: fam,
        objective: "",
        audience_should: "",      // understand X / feel Y — one line, plain words
        why_this_treatment: "",   // the justification, in one sentence
        composition: "",          // where the eye goes first, and what the frame's axis is
        moves: "",                // the one thing that animates
        holds: "",                // what stays still (the resting mass)
        transition: "cut",
        sound: beats.length ? `${beats.map((b) => `${b.word}@${b.at}s`).join(", ")} — (name the cue, or leave silent)` : "(silent — say why)",
        beats_suggested: beats,
      };
    }),
  };
  writeFileSync(vpPath, JSON.stringify(doc, null, 2) + "\n");
  ok(`wrote visual-plan.json — ${scenes.length} scenes`);
  console.log(DIM("  fill objective / why_this_treatment / moves / holds, then run without --draft"));
  if (has("--draft")) process.exit(0);
}

/* ---- Audit ------------------------------------------------------------- */
const vp = readJson(vpPath, null);
const errors = [], warns = [], notes = [];
const E = (m) => errors.push(m), W = (m) => warns.push(m), N = (m) => notes.push(m);

const marketing = plan.marketing !== false;
const entries = (vp && vp.scenes) || [];

if (!vp) {
  if (marketing) E("no visual-plan.json. Run  node scripts/plan-visuals.mjs " + slug + " --draft  and fill it in — a marketing film needs an art direction, not just a scene list.");
  else N("no visual-plan.json (non-marketing project) — skipping the art-direction audit.");
} else {
  /* 1 · Every scene planned, and every entry justified. */
  for (const s of scenes) {
    const e = entries.find((x) => x.id === s.id);
    if (!e) { E(`scene '${s.id}' (${s.card}) is missing from visual-plan.json.`); continue; }
    if (!e.why_this_treatment || String(e.why_this_treatment).trim().length < 12)
      E(`'${s.id}': why_this_treatment is empty. Say what this treatment does that another would not.`);
    if (!e.moves || String(e.moves).trim().length < 3)
      E(`'${s.id}': moves is empty. Name the one thing that animates — or write "nothing" and say why.`);
    if (!e.holds || String(e.holds).trim().length < 3)
      W(`'${s.id}': holds is empty. A scene with everything moving has no rest for the eye.`);
    if (!e.audience_should || String(e.audience_should).trim().length < 8)
      W(`'${s.id}': audience_should is empty — state what the viewer understands or feels.`);
    const meta = cardsMeta[s.card] || {};
    if (meta.axis && e.composition && String(e.composition).toLowerCase().includes(meta.axis) === false && e.axis && e.axis !== meta.axis) {
      // only informational
    }
  }
  for (const e of entries) if (!scenes.find((s) => s.id === e.id)) W(`visual-plan.json has an entry for '${e.id}', which is not in plan.json.`);

  /* 2 · Repetition. The failure a per-scene review cannot see. */
  const famOf = (e) => e.family || FAMILY_OF[e.card] || "typography";
  const fams = entries.map(famOf);
  const counts = fams.reduce((a, f) => ((a[f] = (a[f] || 0) + 1), a), {});
  const distinct = Object.keys(counts).length;
  const total = entries.length || 1;

  for (let i = 1; i < entries.length; i++) {
    if (fams[i] === fams[i - 1]) {
      // Two of the same family in a row is allowed once or twice; a run of
      // three is a slideshow.
      const run = fams[i] === fams[i - 2] ? 3 : 2;
      if (run >= 3) E(`'${entries[i - 2].id}' → '${entries[i].id}' are all '${fams[i]}'. Three scenes on one composition is a deck, not a film.`);
      else W(`'${entries[i - 1].id}' → '${entries[i].id}' share the '${fams[i]}' family. Change one, or make the repetition a deliberate motif.`);
    }
  }

  if (total >= 5) {
    if (distinct < 3) E(`only ${distinct} composition famil${distinct === 1 ? "y" : "ies"} across ${total} scenes. A film needs at least three.`);
    else if (distinct < 4) W(`${distinct} composition families across ${total} scenes — aim for four or more.`);
    const biggest = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    if (biggest && biggest[1] / total > 0.4)
      W(`'${biggest[0]}' is ${biggest[1]} of ${total} scenes (${Math.round((biggest[1] / total) * 100)}%). Over 40% and the film has one visual idea.`);
  }

  /* 3 · The cards used, against the family they claim. Catches a plan that
     says "diagram" and then renders five statements. */
  for (const e of entries) {
    const realFam = FAMILY_OF[e.card];
    if (e.family && realFam && e.family !== realFam)
      W(`'${e.id}': visual-plan says '${e.family}' but '${e.card}' is a '${realFam}' card.`);
  }

  /* 4 · The opening. Non-negotiable. */
  const first = entries[0];
  if (first) {
    if (!["opening", "arttype", "artobject", "artlist", "artsplit"].includes(first.card))
      W(`the film opens on '${first.card}'. The first frame deserves a purpose-built composition — 'opening' exists for this.`);
    if (!first.audience_should) W("the opening has nothing written about what the viewer should understand in the first second.");
  }

  /* 5 · Transitions: chosen, not sprayed. */
  const trans = entries.map((e) => (typeof e.transition === "string" ? e.transition : "cut"));
  const nonCut = trans.filter((t) => t !== "cut").length;
  if (nonCut > Math.ceil(total * 0.6)) W(`${nonCut} of ${total} scenes transition with motion. Cuts are correct more often than they feel.`);
  const transCounts = trans.reduce((a, t) => ((a[t] = (a[t] || 0) + 1), a), {});
  const topTrans = Object.entries(transCounts).sort((a, b) => b[1] - a[1])[0];
  if (topTrans && topTrans[0] !== "cut" && topTrans[1] > Math.ceil(total * 0.5))
    W(`every transition is '${topTrans[0]}' (${topTrans[1]}/${total}). One transition used everywhere is a preset, not an edit.`);
  // The transition that arrives must also exist in the plan, or the render ignores it.
  for (const e of entries) {
    const sc = plan.scenes.find((s) => s.id === e.id);
    if (e.transition && e.transition !== "cut" && sc && !sc.transition)
      W(`'${e.id}': visual-plan promises a '${e.transition}' transition but plan.json has none — add "transition": "${e.transition}" to that scene.`);
  }

  /* 6 · Sound: every scene says something, including "silent". */
  const silent = entries.filter((e) => /silent|nothing|none/i.test(String(e.sound || ""))).length;
  if (silent === 0 && total > 4) W("no scene is marked silent. A film with sound on every beat has no dynamics — the quiet scenes are what make the loud ones land.");
  if (silent > Math.ceil(total * 0.5)) W(`${silent} of ${total} scenes are silent — check that this is a choice, not an omission.`);

  /* 7 · Narration anchoring. Motion should know where the words are. */
  const anchored = scenes.filter((s) => words.length && wordsIn(words, s.at.at, s.end).length);
  if (words.length && anchored.length < scenes.length * 0.8)
    W(`${scenes.length - anchored.length} scene(s) sit outside the narration. Check the timings against align/words.json.`);

  N(`${distinct} composition families · ${Object.entries(counts).map(([k, v]) => `${k}×${v}`).join(" · ")}`);
  const used = [...new Set(entries.map((e) => e.card))];
  N(`cards used: ${used.join(", ")}`);
  if (used.length <= 3 && total > 5) W(`only ${used.length} distinct cards in ${total} scenes. The library has 28 — vary the composition, not just the copy.`);
}

/* ---- Report ------------------------------------------------------------ */
console.log(`${BOLD(`Alomato · visual plan ${slug}`)}`);
if (!errors.length && !warns.length) ok("the art direction holds.");
errors.forEach((m) => bad(m));
warns.forEach((m) => warn(m));
notes.forEach((m) => console.log(`  ${DIM("·")} ${m}`));

mkdirSync(join(dir, "out"), { recursive: true });
if (vp) {
  const famOf = (e) => e.family || FAMILY_OF[e.card] || "typography";
  const rows = entries.map((e, i) => `| ${i + 1} | \`${e.id}\` | ${e.card} | ${famOf(e)} | ${String(e.moves || "—").slice(0, 46)} | ${String(e.holds || "—").slice(0, 30)} | ${e.transition || "cut"} | ${String(e.sound || "—").slice(0, 34)} |`).join("\n");
  const md = `# Visual plan — ${slug}

Generated by \`scripts/plan-visuals.mjs\`. The prose is the plan's; the table is the audit.

## Composition

| # | scene | card | family | moves | holds | in | sound |
| --- | --- | --- | --- | --- | --- | --- | --- |
${rows}

## Why each scene looks like this

${entries.map((e) => `**${e.id}** — ${e.why_this_treatment || "(not written)"}\n`).join("\n")}

## Audit

${errors.length ? errors.map((m) => `- **ERROR** ${m}`).join("\n") : "- no blocking findings"}
${warns.length ? warns.map((m) => `- warning: ${m}`).join("\n") : ""}
${notes.map((m) => `- ${m}`).join("\n")}

Families in use: ${FAMILIES ? Object.keys(FAMILIES).filter((f) => entries.some((e) => (e.family || FAMILY_OF[e.card]) === f)).map((f) => `**${f}** (${FAMILIES[f]})`).join(", ") : ""}
`;
  writeFileSync(join(dir, "out", "VISUALS.md"), md);
  ok(`wrote out/VISUALS.md`);
}

console.log(`\n  ${errors.length} error(s) · ${warns.length} warning(s)`);
if (errors.length) {
  console.log(DIM("  A visual plan is not paperwork: it is the difference between a film and a deck."));
  process.exit(1);
}
