#!/usr/bin/env node
/* plan-visuals — the per-scene reasoning step, as a tool.

   Before a render, a film deserves a written note per beat: what is being
   communicated, what the viewer should take from it, what this picture is and
   why it serves that beat better than any other, what carries it into the
   next. This script scaffolds those questions, checks the answers, and writes
   a readable report.

   It does NOT prescribe what any scene looks like. There is no family table,
   no composition vocabulary, no component suggestions, no variety target.
   What each scene shows is the video agent's decision; this tool only insists
   that the agent can say why — and the real judgement of whether the pictures
   work happens later, on the rendered frames, in critique.

   Usage:
     node scripts/plan-visuals.mjs <project> --draft     # scaffold from plan.json
     node scripts/plan-visuals.mjs <project>             # audit + write report
     node scripts/plan-visuals.mjs <project> --suggest   # scaffold + audit

   Writes:
     projects/<slug>/visual-plan.json     the plan itself (you edit it)
     projects/<slug>/out/VISUALS.md       the readable audit (generated)

   Exit code is 1 when a hard rule is broken: no visual plan at all, or a
   scene that reaches for stock imagery instead of saying what its picture
   communicates.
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

const words = loadWords(dir);
const vpPath = join(dir, "visual-plan.json");

const scenes = (plan.scenes || []).map((s, i) => ({
  i, id: s.id || `s${i + 1}`, card: s.card || s.component || s.source || "", data: s.data || {},
  at: resolveSceneTime(s.at, plan, words),
}));
scenes.forEach((s, i) => { s.end = i + 1 < scenes.length ? scenes[i + 1].at.at : plan.duration; s.len = Math.max(0.04, s.end - s.at.at); });

/* ---- Draft mode -------------------------------------------------------- */
if (has("--draft") || has("--suggest")) {
  const doc = {
    project: slug,
    note: "One entry per scene. Answer the questions in your own words — this is your reasoning about the film, not a form to satisfy. The audit refuses a film where this file is missing, and flags pictures that do not say what they communicate.",
    scenes: scenes.map((s) => {
      const beats = suggestBeats(words, s.at.at, s.end, 2);
      return {
        id: s.id,
        at: s.at.at,
        /* The seven questions. Every beat can answer them before it is built.
           `idea` is the one that matters most: what the viewer should SEE for
           this beat. If it can be replaced by a still with a headline and lose
           nothing, it is not yet an idea. */
        says: "",                 // 1 · what exactly is being communicated
        audience_should: "",      // 2 · what the viewer should understand or feel
        idea: "",                 // 3 · what the viewer sees, and why it carries the meaning
        elements: "",             // 4 · whatever this particular picture needs — no preset list
        moves: "",                // 5 · if anything moves, how; write "still" if stillness is right
        transition: "cut",        // 6 · what carries this beat into the next
        sound: "",                // 7 · the cue that supports it, or "silent"
        objective: "",
        why_this_treatment: "",   // why THIS picture and not another
        composition: "",          // where the eye goes first, if relevant
        holds: "",                // what stays still, if relevant
        beats_suggested: beats,
      };
    }),
  };
  writeFileSync(vpPath, JSON.stringify(doc, null, 2) + "\n");
  ok(`wrote visual-plan.json — ${scenes.length} scenes`);
  console.log(DIM("  fill says / idea / why_this_treatment, then run without --draft"));
  if (has("--draft")) process.exit(0);
}

/* ---- Audit ------------------------------------------------------------- */
const vp = readJson(vpPath, null);
const errors = [], warns = [], notes = [];
const E = (m) => errors.push(m), W = (m) => warns.push(m), N = (m) => notes.push(m);

const marketing = plan.marketing !== false;
const entries = (vp && vp.scenes) || [];

if (!vp) {
  if (marketing) E("no visual-plan.json. Run  node scripts/plan-visuals.mjs " + slug + " --draft  and fill it in — a marketing film needs its beats reasoned through, not just listed.");
  else N("no visual-plan.json (non-marketing project) — skipping the per-scene audit.");
} else {
  /* 1 · Every scene planned, and every entry says something. */
  for (const s of scenes) {
    const e = entries.find((x) => x.id === s.id);
    if (!e) { E(`scene '${s.id}' is missing from visual-plan.json.`); continue; }
    if (!e.why_this_treatment || String(e.why_this_treatment).trim().length < 12)
      W(`'${s.id}': why_this_treatment is empty. Say what this picture does that another would not.`);
    if (!e.audience_should || String(e.audience_should).trim().length < 8)
      W(`'${s.id}': audience_should is empty — state what the viewer understands or feels.`);
    if (!e.idea || String(e.idea).trim().length < 20)
      W(`'${s.id}': idea is empty — what does the viewer see for this beat, and why does it carry the meaning?`);
    if (!e.says || String(e.says).trim().length < 8)
      W(`'${s.id}': says is empty — state what is actually being communicated, in plain words.`);
    if (!e.transition || String(e.transition).trim().length < 3)
      W(`'${s.id}': transition is empty — say what carries this beat into the next.`);
  }
  for (const e of entries) if (!scenes.find((s) => s.id === e.id)) W(`visual-plan.json has an entry for '${e.id}', which is not in plan.json.`);

  /* 1b · The stock-footage test, per beat.
     A beat that reaches for a picture instead of an idea is the failure mode
     a marketing film cannot afford. When the plan carries media, the visual
     plan must say which idea that specific picture communicates — and "matches
     the topic" is not an answer. */
  const MEDIA_RE = /\b(stock|footage|photo|photograph|b-?roll|clip)\b/i;
  for (const e of entries) {
    const scene = scenes.find((s) => s.id === e.id);
    if (!scene) continue;
    const d = scene.data || {};
    const hasMedia = !!(scene.asset || d.media || d.image || d.video || d.still);
    if (!hasMedia) continue;
    const why = String(e.why_this_treatment || "") + " " + String(e.idea || "");
    if (MEDIA_RE.test(why) && String(why).length < 90)
      E(`'${e.id}': the treatment leans on ${why.match(MEDIA_RE)[0]} rather than an idea. Say what this specific picture communicates under these words — or choose a different picture.`);
  }

  /* 2 · The transition promised here must exist in the plan, or the render
     ignores it. */
  for (const e of entries) {
    const sc = plan.scenes.find((s) => s.id === e.id);
    if (e.transition && e.transition !== "cut" && sc && !sc.transition)
      W(`'${e.id}': visual-plan promises a '${e.transition}' transition but plan.json has none — add "transition": "${e.transition}" to that scene.`);
  }

  /* 3 · Sound: every scene says something, including "silent". */
  const total = entries.length || 1;
  const silent = entries.filter((e) => /silent|nothing|none/i.test(String(e.sound || ""))).length;
  if (silent === 0 && total > 4) W("no scene is marked silent. A film with sound on every beat has no dynamics — the quiet scenes are what make the loud ones land.");
  if (silent > Math.ceil(total * 0.5)) W(`${silent} of ${total} scenes are silent — check that this is a choice, not an omission.`);

  /* 4 · Narration anchoring. A beat should know where the words are. */
  const anchored = scenes.filter((s) => words.length && wordsIn(words, s.at.at, s.end).length);
  if (words.length && anchored.length < scenes.length * 0.8)
    W(`${scenes.length - anchored.length} scene(s) sit outside the narration. Check the timings against align/words.json.`);

  N(`${entries.length} beats reasoned through · ${entries.filter((e) => e.why_this_treatment).length} with a stated reason`);
}

/* ---- Report ------------------------------------------------------------ */
console.log(`${BOLD(`Alomato · visual plan ${slug}`)}`);
if (!errors.length && !warns.length) ok("every beat says what it is for.");
errors.forEach((m) => bad(m));
warns.forEach((m) => warn(m));
notes.forEach((m) => console.log(`  ${DIM("·")} ${m}`));

mkdirSync(join(dir, "out"), { recursive: true });
if (vp) {
  const rows = entries.map((e, i) => `| ${i + 1} | \`${e.id}\` | ${String(e.says || "—").slice(0, 46)} | ${String(e.idea || "—").slice(0, 56)} | ${e.transition || "cut"} | ${String(e.sound || "—").slice(0, 30)} |`).join("\n");
  const md = `# Visual plan — ${slug}

Generated by \`scripts/plan-visuals.mjs\`. The prose is the plan's; the table is the audit.

## What each beat shows

| # | scene | says | idea (what the viewer sees) | in | sound |
| --- | --- | --- | --- | --- | --- |
${rows}

## Why each scene looks like this

${entries.map((e) => `**${e.id}** — ${e.why_this_treatment || "(not written)"}\n`).join("\n")}

## Audit

${errors.length ? errors.map((m) => `- **ERROR** ${m}`).join("\n") : "- no blocking findings"}
${warns.length ? warns.map((m) => `- warning: ${m}`).join("\n") : ""}
${notes.map((m) => `- ${m}`).join("\n")}
`;
  writeFileSync(join(dir, "out", "VISUALS.md"), md);
  ok(`wrote out/VISUALS.md`);
}

console.log(`\n  ${errors.length} error(s) · ${warns.length} warning(s)`);
if (errors.length) {
  console.log(DIM("  A visual plan is not paperwork: it is the difference between a film and a deck."));
  process.exit(1);
}
