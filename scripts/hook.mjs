#!/usr/bin/env node
/* hook — score, review and approve marketing hooks before a script is written.
 *
 *   npm run hook -- <project>                      # gate the candidate file
 *   npm run hook -- <project> --show               # full table of candidates
 *   npm run hook -- <project> --brief              # print the exploration worksheet
 *   npm run hook -- <project> --adversarial <id>   # what the three reviewers must answer
 *
 * The workflow this enforces:
 *   1. research/audience.md      — who, what they believe, what they fear
 *   2. research/hooks.json        — ≥15 candidates across ≥6 mechanisms
 *   3. score each one /100, mark critical rejections
 *   4. three adversarial reviews per finalist, each naming a weakness
 *   5. rewrite the winner, re-score, then APPROVE
 *   6. only then does the script exist
 *
 * `--gate` exits non-zero until at least one hook passes. preflight calls it.
 */
import { join } from "node:path";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { projectDir, readJson, writeJson, ok, warn, bad, die, BOLD, DIM, ROOT } from "./lib/sh.mjs";
import {
  CRITERIA, PASS_MARK, REJECTIONS, REVIEWERS, FAMILIES, MECHANISMS,
  gateHook, scoreHook, diversityReport, mechanicalFlags, mechanismOk, reviewComplete,
} from "./lib/hook.mjs";

const argv = process.argv.slice(2);
const slug = argv[0];
if (!slug) die("Usage: npm run hook -- <project> [--gate|--show|--brief|--adversarial <id>]");
const dir = projectDir(slug);
const has = (f) => argv.includes(f);

const HOOKS = join(dir, "research", "hooks.json");
const AUDIENCE = join(dir, "research", "audience.md");

/* ---- brief: the worksheet an agent fills before writing ------------------ */
if (has("--brief")) {
  console.log(`${BOLD("Hook exploration")}  ${DIM(`projects/${slug}/research/`)}`);
  console.log(`
  Before a single line is written, answer these in research/audience.md:

    1. TARGET AUDIENCE   Who exactly? Not "businesses" — a role, a size, a situation.
    2. CONTEXT           What are they doing when they see this? What interrupted them?
    3. REAL PROBLEMS     Three problems they would admit out loud.
    4. ASSUMPTIONS       What do they already believe about this problem?
    5. FRUSTRATIONS      What have they already tried that failed, and why?
    6. DESIRES           What do they actually want — in their words, not yours?
    7. OBJECTIONS        Why would they not buy? What are they afraid of?
    8. SITUATIONS        One specific moment where the problem becomes visible.
    9. CURIOSITY         What do they not know that they would want to know?

  Mark anything from research as [VERIFIED: source] or [HYPOTHESIS].
  Invented statistics are forbidden. A hypothesis is honest; a fake number is not.

  Then write ≥15 candidates in research/hooks.json across at least 6 of:

    ${FAMILIES.join(" · ")}

  Each candidate, with every field filled:

    {
      "id": "h01",
      "family": "specific-scenario",
      "mechanism": "${MECHANISMS[1]}",
      "spoken": "the first line, as it will be said",
      "visual": "what is on screen in the first frame",
      "on_screen_text": "the words on the card, if any (≤6 words)",
      "audience_reaction": "what the viewer should feel or think — precise",
      "why_it_works": "one sentence on the psychology",
      "product_connection": "how this opens onto what Alomato actually does",
      "story_connection": "how the rest of the video fulfils this opening",
      "transition": "the beat that carries us into scene 2",
      "scores": { "attention": 9, "curiosity": 8, "relevance": 9, "specificity": 8,
                  "impact": 8, "visual": 8, "delivery": 9, "product": 7, "originality": 7 },
      "rejections": { "generic": false, "interchangeable": false, "no-curiosity": false,
                      "unsupported": false, "unclear": false, "no-visual": false,
                      "explains": false, "self-intro": false, "overpromise": false },
      "review": {
        "attention": { "verdict": "keep|revise|reject", "weakness": "…", "fix": "…" },
        "audience":  { "verdict": "keep|revise|reject", "weakness": "…", "fix": "…" },
        "director":  { "verdict": "keep|revise|reject", "weakness": "…", "fix": "…" }
      }
    }

  ${BOLD("The bar")}  ≥ ${PASS_MARK}/100 AND no critical rejection AND no mechanical trap AND
           three reviews that each name a weakness. A high score never overrides a rejection.

  ${BOLD("Then")}     npm run hook -- ${slug} --gate`);
  if (!existsSync(join(dir, "research"))) mkdirSync(join(dir, "research"), { recursive: true });
  const audienceTpl = join(dir, "research", "audience.md");
  if (!existsSync(audienceTpl)) {
    writeFileSync(audienceTpl, `# Audience research — ${slug}

Every line below is either [VERIFIED: source] or [HYPOTHESIS]. No invented numbers.

## Target audience
## Context (when and where they see this)
## Real problems (three, in their words)
## Existing assumptions
## Frustrations / what they already tried
## Desires and motivations
## Objections
## Specific situations
## What would make them curious
`);
    ok("wrote research/audience.md");
  }
  if (!existsSync(HOOKS)) {
    writeJson(HOOKS, { project: slug, candidates: [], approved: null });
    ok("wrote research/hooks.json (empty — fill it with ≥15 candidates)");
  }
  process.exit(0);
}

/* ---- load --------------------------------------------------------------- */
if (!existsSync(HOOKS)) die(`No research/hooks.json. Start with:  npm run hook -- ${slug} --brief`);
const doc = readJson(HOOKS);
const candidates = doc.candidates || [];
if (!candidates.length) die(`research/hooks.json has no candidates. Run  npm run hook -- ${slug} --brief`);

/* ---- adversarial prompt for one candidate ------------------------------- */
if (has("--adversarial")) {
  const id = argv[argv.indexOf("--adversarial") + 1];
  const h = candidates.find((c) => c.id === id);
  if (!h) die(`No candidate '${id}'.`);
  console.log(`${BOLD(`Adversarial review · ${h.id}`)}  ${DIM(`"${h.spoken}"`)}
`);
  REVIEWERS.forEach((r) => console.log(`  ${BOLD(r.who)}\n    ${r.asks}\n`));
  console.log(`  ${DIM("Each reviewer must produce: verdict (keep/revise/reject), weakness, fix.")}
  ${DIM("A review with no weakness is rejected by the gate — someone is not looking.")}
  ${DIM("Record the answers in hooks.json → candidates[].review, then rewrite and re-score.")}`);
  process.exit(0);
}

/* ---- show: the full table ---------------------------------------------- */
if (has("--show")) {
  console.log(`${BOLD(`Hook candidates · ${slug}`)}  ${DIM(`${candidates.length} candidates`)}\n`);
  for (const h of candidates) {
    const g = gateHook(h);
    const { total } = scoreHook(h);
    const mark = g.pass ? "✓" : "·";
    console.log(`  ${mark} ${h.id.padEnd(5)} ${String(total).padStart(5)}/100  ${DIM((h.family || "?").padEnd(22))} "${String(h.spoken || "").slice(0, 62)}"`);
  }
  console.log(`\n  ${DIM(`PASS_MARK ${PASS_MARK}. Run --gate for the reasons.`)}`);
  process.exit(0);
}

/* ---- gate --------------------------------------------------------------- */
console.log(`${BOLD(`Hook gate · ${slug}`)}  ${DIM(`${candidates.length} candidates · pass ≥ ${PASS_MARK}/100 + no rejection + 3 reviews`)}`);

/* Research must exist before the hooks are trustworthy. */
const researchMissing = [];
if (!existsSync(AUDIENCE)) researchMissing.push("research/audience.md");
else {
  const a = readFileSync(AUDIENCE, "utf8");
  /* "Filled in" means real prose under the headings, not the empty template. */
  const body = a.replace(/^#.*$/gm, "").replace(/\[.*?\]/g, "").trim();
  const sections = (a.match(/^##\s+\S/gm) || []).length;
  if (body.length < 400 || sections < 4)
    researchMissing.push(`research/audience.md still looks like the template (${body.length} chars of prose, ${sections} sections). The hook gate needs real audience understanding behind it.`);
}
const diversity = diversityReport(candidates);

const results = candidates.map((h) => ({ h, g: gateHook(h), mech: mechanismOk(h) }));
/* Diversity is a gate, not advice. "Fifteen candidates" that are six rewordings
   of one idea do not satisfy the brief, and a candidate that is a paraphrase of
   another is not an independent option — it cannot be approved as if it were. */
const paraphraseIds = new Set();
{
  const near = diversity.problems.filter((p) => p.startsWith("paraphrases"));
  if (near.length) {
    for (const m of near.join(" ").matchAll(/\b([a-z0-9_-]+) ≈ ([a-z0-9_-]+) \(/g)) {
      paraphraseIds.add(m[1]); paraphraseIds.add(m[2]);
    }
  }
}
const diversityBlocking = diversity.problems.length > 0;
const passing = results.filter((r) => r.g.pass && r.mech.ok && !diversityBlocking);

/* Ranked report */
const ranked = results.slice().sort((a, b) => b.g.score - a.g.score);
for (const { h, g, mech } of ranked) {
  const status = g.pass && mech.ok && !diversityBlocking ? "APPROVED" : "rejected";
  const line = `${h.id} ${String(g.score).padStart(5)}/100 ${(h.family || "?").padEnd(20)} ${status}`;
  if (status === "APPROVED") console.log(`  ${BOLD("✓")} ${line}`);
  else console.log(`  ${DIM("·")} ${DIM(line)}  ${DIM("— " + [g.reasons[0], mech.ok ? null : mech.why].filter(Boolean).slice(0, 1).join(""))}`);
}

console.log("");
if (researchMissing.length) researchMissing.forEach((m) => bad(m));
if (diversityBlocking) bad("candidate set is not diverse enough to approve anything — fix the set, not the wording.");
if (diversity.problems.length) diversity.problems.forEach((m) => warn(m));
if (results.some((r) => !r.mech.ok)) warn(`${results.filter((r) => !r.mech.ok).length} candidate(s) do not name a curiosity mechanism — they cannot be approved until they do.`);
if (candidates.length < 15) warn(`only ${candidates.length} candidates. The brief requires ≥15 genuinely different openings.`);

if (!passing.length) {
  console.log(`\n  ${BOLD("NO HOOK APPROVED.")} This is the correct outcome when nothing earns it.`);
  if (diversityBlocking) {
    console.log(`  The candidate set itself fails: ${diversity.problems.length} diversity problem(s) above.`);
    console.log(`  ${DIM("Write genuinely different openings — different mechanisms, not different sentences.")}`);
    process.exit(1);
  }
  const best = ranked[0];
  if (best) {
    console.log(`  Best candidate ${best.h.id} (${best.g.score}/100) fails on:`);
    [...best.g.reasons, ...(best.mech.ok ? [] : [best.mech.why])].forEach((r) => console.log(`    · ${r}`));
  }
  console.log(`\n  ${DIM("Rewrite the strongest two or three candidates against those reasons, then re-run.")}
  ${DIM("Do not lower the bar. Do not ship the first idea because it exists.")}`);
  process.exit(1);
}

const winner = passing.sort((a, b) => b.g.score - a.g.score)[0];
console.log(`  ${BOLD("APPROVED:")} ${winner.h.id} · ${winner.g.score}/100 · ${winner.h.family} · "${winner.h.spoken}"`);
if (!doc.approved) {
  doc.approved = winner.h.id;
  doc.approved_at = new Date().toISOString();
  writeJson(HOOKS, doc);
  ok(`recorded approved: ${winner.h.id} in research/hooks.json`);
} else if (doc.approved !== winner.h.id) {
  warn(`hooks.json already records '${doc.approved}' as approved; the gate's best is '${winner.h.id}'. Update deliberately.`);
}
process.exit(0);
