/* Hook engineering — the evaluation engine behind scripts/hook.mjs.
 *
 * Two things are enforced here, and the second one matters more:
 *   1. A 100-point score across nine weighted criteria, with an 85 floor.
 *   2. Eight critical rejections that a high score CANNOT override.
 *
 * The second rule exists because scoring frameworks rot into agreement: an agent
 * writes fifteen variations of the same competent idea, scores them all 88, and
 * ships the first one. A hook that is generic, or could sell anything, fails
 * regardless of its arithmetic.
 */
import { existsSync, readFileSync } from "node:fs";

/* ---- 1. The scorecard --------------------------------------------------- */
export const CRITERIA = [
  { key: "attention",   weight: 20, label: "Immediate attention potential",
    asks: "Does the first second interrupt a scrolling thumb — through a specific situation, a number, a contradiction, or visible motion?" },
  { key: "curiosity",   weight: 15, label: "Curiosity",
    asks: "Is there an open loop the viewer must close? A question they cannot answer without continuing?" },
  { key: "relevance",   weight: 15, label: "Audience relevance",
    asks: "Would the specific intended viewer recognise this as *their* situation within one second?" },
  { key: "specificity", weight: 10, label: "Specificity",
    asks: "Concrete nouns, real times, real numbers, real objects — not categories and abstractions." },
  { key: "impact",      weight: 10, label: "Emotional / intellectual impact",
    asks: "Does it land as cost, relief, surprise, recognition or discomfort — something felt, not merely understood?" },
  { key: "visual",      weight: 10, label: "Visual potential",
    asks: "Can the first frame carry this without words? Is there a picture, not just a sentence?" },
  { key: "delivery",    weight: 10, label: "Spoken delivery",
    asks: "Can a person say this naturally in one breath, with a rhythm that lands?" },
  { key: "product",     weight: 5,  label: "Product relevance",
    asks: "Does it point at what Alomato actually does, without naming the company or the service?" },
  { key: "originality", weight: 5,  label: "Originality",
    asks: "Have you heard this opening on ten other ads? Would it survive being read next to them?" },
];
export const PASS_MARK = 85;

/* ---- 2. Critical rejections --------------------------------------------
   Each rule is a question with an honest yes/no. ONE yes = rejected, whatever
   the score. The agent must answer these in the hook file; hook.mjs does not
   try to guess them from text (a regex cannot tell whether a claim is true),
   but it DOES catch the mechanical ones below. */
export const REJECTIONS = [
  { key: "generic",   label: "Sounds generic — could be any business's opening line" },
  { key: "interchangeable", label: "Could advertise almost any company in this category" },
  { key: "no-curiosity", label: "No meaningful curiosity — nothing withheld, nothing to resolve" },
  { key: "unsupported", label: "Makes a claim the video cannot support with evidence" },
  { key: "unclear",   label: "Difficult to understand on one hearing" },
  { key: "no-visual", label: "No compelling visual execution available for it" },
  { key: "explains",  label: "Requires excessive explanation before it makes sense" },
  { key: "self-intro", label: "Introduces the company / 'we are a…' unnecessarily" },
  { key: "overpromise", label: "Promises something the video does not deliver" },
];

/* Mechanical traps that can be detected from the text itself. These are the
   openings that read well in a document and die in a feed. */
const MECHANICAL = [
  { key: "self-intro", re: /^\s*(hi,?\s*)?(i'?m|we'?re|welcome to|at \w+,? we|our company|alomato is)/i, why: "opens by introducing the company instead of the viewer's problem" },
  { key: "vague-open", re: /^\s*(in today'?s|in a world|nowadays|these days|ever wondered|have you ever|are you tired of|imagine|picture this|what if i told you)/i, why: "stock opening formula — it is the same hook every AI writes" },
  { key: "buzzword", re: /\b(unlock|supercharge|revolutioni[sz]e|game[- ]chang(er|ing)|cutting[- ]edge|seamless(ly)?|next[- ]level|elevate your|take (it|your \w+) to the next level|leverage (the power|synerg)|ai[- ]powered magic|transform your business)\b/i, why: "buzzword vocabulary that carries no information" },
  { key: "category", re: /^\s*(business(es)?|companies|brands|entrepreneurs|marketers|everyone|people)\s+(need|should|must|deserve|struggle)/i, why: "starts from a category, not from one specific person in one specific moment" },
  { key: "question-weak", re: /^\s*(do you|are you|is your|does your)\b[^?]*\?/i, why: "a yes/no question the viewer can answer 'no' to (unless it is a question that stings — justify it in `why_it_works`)" },
];

export function mechanicalFlags(spoken) {
  return MECHANICAL.filter((m) => m.re.test(spoken)).map((m) => ({ key: m.key, why: m.why }));
}

/* ---- 3. Scoring --------------------------------------------------------- */
export function scoreHook(hook) {
  const scores = hook.scores || {};
  let total = 0;
  const missing = [];
  for (const c of CRITERIA) {
    const v = scores[c.key];
    if (v == null) { missing.push(c.key); continue; }
    total += Math.max(0, Math.min(10, Number(v))) / 10 * c.weight;
  }
  return { total: Math.round(total * 10) / 10, missing };
}

/* Adversarial review. Three perspectives, each required to find a weakness —
   a review with no criticism is not a review. The attention strategist and the
   creative director are scored; the audience representative is a yes/no with a
   required sentence of evidence. */
export const REVIEWERS = [
  { key: "attention", who: "Attention strategist", asks: "Would this interrupt someone scrolling? Name the exact moment of interruption." },
  { key: "audience",  who: "Target audience representative", asks: "Would the intended viewer care enough to spend 40 seconds? Say why, in their voice." },
  { key: "director",  who: "Creative director", asks: "Is this original, interesting and visually compelling? Name what is still weak." },
];

export function reviewComplete(review) {
  if (!review) return { ok: false, why: "no adversarial review recorded" };
  const missing = REVIEWERS.filter((r) => !review[r.key]);
  if (missing.length) return { ok: false, why: `missing reviewer(s): ${missing.map((r) => r.who).join(", ")}` };
  const noWeakness = REVIEWERS.filter((r) => !review[r.key].weakness || String(review[r.key].weakness).trim().length < 8);
  if (noWeakness.length) return { ok: false, why: `${noWeakness.map((r) => r.who).join(", ")} found no weakness. A review with no criticism is not a review — look harder.` };
  const verdicts = REVIEWERS.map((r) => review[r.key].verdict);
  if (verdicts.includes("reject")) return { ok: false, why: `rejected by ${REVIEWERS.filter((r) => review[r.key].verdict === "reject").map((r) => r.who).join(", ")}` };
  return { ok: true };
}

/**
 * Full gate for one hook.
 * @param {object} hook  a candidate from hooks.json
 * @returns {{id, score, pass, reasons: string[]}}
 */
export function gateHook(hook) {
  const reasons = [];
  const { total, missing } = scoreHook(hook);
  if (missing.length) reasons.push(`unscored criteria: ${missing.join(", ")}`);
  if (total < PASS_MARK) reasons.push(`score ${total}/${PASS_MARK} minimum`);

  const rejected = Object.entries(hook.rejections || {}).filter(([, v]) => v === true).map(([k]) => k);
  if (rejected.length) reasons.push(`critical rejection: ${rejected.join(", ")}`);

  const mech = mechanicalFlags(hook.spoken || "");
  mech.forEach((m) => reasons.push(`mechanical: ${m.why}`));

  const rev = reviewComplete(hook.review);
  if (!rev.ok) reasons.push(`review: ${rev.why}`);

  /* A candidate must connect forward: curiosity without a payoff is a lie. */
  if (!hook.story_connection || String(hook.story_connection).trim().length < 12)
    reasons.push("no story_connection — how does this open into the actual video?");
  if (!hook.transition || String(hook.transition).trim().length < 8)
    reasons.push("no transition into the next scene");

  return { id: hook.id, score: total, pass: reasons.length === 0, reasons, mechanical: mech.map((m) => m.key) };
}

/* ---- 4. Diversity -------------------------------------------------------
   Fifteen superficial variations of one idea is not fifteen candidates. These
   rules force genuinely different *mechanisms*: the family must differ, and the
   first line must not be a paraphrase of another. */
export const FAMILIES = [
  "curiosity", "unexpected-observation", "contradiction", "relatable-situation",
  "specific-scenario", "hidden-consequence", "pattern-interrupt", "counterintuitive",
  "open-loop", "emotional-recognition", "before-after", "assumption-question",
  "visual-surprise",
];

const STOP = new Set("the a an and or but if then that this it is are was were to of in on for with you your we our they their i my me at as be been do does did not no so just very really can could would should will what when how why who which".split(" "));
function tokens(s) {
  return new Set(String(s || "").toLowerCase().replace(/[^a-z0-9\s']/g, " ").split(/\s+/).filter((w) => w && !STOP.has(w)));
}
function jaccard(a, b) {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  A.forEach((w) => { if (B.has(w)) inter++; });
  return inter / (A.size + B.size - inter);
}

export function diversityReport(hooks) {
  const problems = [];
  const fams = hooks.map((h) => h.family);
  const uniqueFams = new Set(fams);
  if (uniqueFams.size < Math.min(FAMILIES.length, Math.max(5, Math.ceil(hooks.length * 0.6))))
    problems.push(`only ${uniqueFams.size} distinct mechanisms across ${hooks.length} candidates (${[...uniqueFams].join(", ")}). Different mechanisms, not different wording.`);

  const near = [];
  for (let i = 0; i < hooks.length; i++) {
    for (let j = i + 1; j < hooks.length; j++) {
      const sim = jaccard(hooks[i].spoken, hooks[j].spoken);
      if (sim >= 0.5) near.push(`${hooks[i].id} ≈ ${hooks[j].id} (${(sim * 100).toFixed(0)}% shared language)`);
    }
  }
  if (near.length) problems.push(`paraphrases, not alternatives: ${near.slice(0, 6).join("; ")}`);

  /* The whole point of 15 candidates is that the first idea is not automatically
     the best one. If the winner is candidates[0], say so — and require a reason. */
  return { problems, uniqueFamilies: [...uniqueFams] };
}

/* ---- 5. Korean-style "why it works" ------------------------------------
   Every hook must state its mechanism. If the agent cannot name why it works,
   it does not know why it works. */
const MECHANISMS = [
  "withheld-information", "specific-number", "unexpected-comparison",
  "recognition", "loss-aversion", "contradiction-of-belief", "visible-motion",
  "time-pressure", "unanswered-question", "status-threat",
];
export function mechanismOk(h) {
  if (!h.mechanism) return { ok: false, why: "no curiosity mechanism named (one of: " + MECHANISMS.join(", ") + ")" };
  if (!MECHANISMS.includes(h.mechanism) && !/^[a-z][a-z-]{3,30}$/.test(h.mechanism))
    return { ok: false, why: `mechanism "${h.mechanism}" is not one of the recognised mechanisms` };
  if (!h.why_it_works || String(h.why_it_works).trim().length < 20)
    return { ok: false, why: "why_it_works is missing or too thin — one sentence on the psychology" };
  return { ok: true };
}
export { MECHANISMS };
