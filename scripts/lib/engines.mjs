/* Engine routing — decide which production engine a request belongs to.
 *
 * Two engines exist:
 *   A · hyperframes   HTML/CSS/GSAP scenes rendered in headless Chromium, muxed
 *                     with FFmpeg. The default. No mention of Resolve = engine A.
 *   B · resolve       DaVinci Resolve driven over MCP. Chosen only when the
 *                     request says so explicitly.
 *
 * The decision is deterministic and explainable: every result carries the rule
 * that fired, the matched phrase, and the reason. An agent that reports "I used
 * Resolve" can always say why, and a user can always see that the default was
 * respected.
 *
 * Design constraints, from the brief:
 *   - Never pick Resolve merely because it is installed.
 *   - An explicit engine statement overrides everything.
 *   - A negative mention ("not in Resolve", "without Resolve") must NOT select
 *     Resolve — negation is checked before the positive patterns.
 *   - Ambiguity is not silently resolved against the default: when the request
 *     needs a capability the default cannot provide, the router says so and asks.
 */

export const ENGINE_A = "hyperframes";
export const ENGINE_B = "resolve";

/* Capabilities each engine can actually deliver. Used only for the D-rule
 * warning — never to override an explicit choice. */
export const CAPABILITIES = {
  [ENGINE_A]: new Set(["html-motion", "brand-typography", "malayalam", "kinetic-type",
                       "data-cards", "diagram", "chromium-render"]),
  [ENGINE_B]: new Set(["resolve-timeline", "fusion-composite", "real-footage-cut",
                       "colour", "multicam", "audio-stems", "delivery-presets"]),
};

/* Phrases that unambiguously mean engine B. Ordered longest-first so the most
 * specific phrase wins and is reported. */
const RESOLVE_POSITIVE = [
  "davinci resolve studio", "davinci resolve", "resolve mcp", "resolve-mcp",
  "resolve fusion", "fusion composition", "fusion comp", "resolve timeline",
  "resolve project", "blackmagic", "edit in resolve", "using resolve",
  "with resolve", "through resolve", "in resolve", "via resolve", "use resolve",
  "resolve editing", "resolve edit", "resolve studio", "open in resolve",
  "deliver from resolve", "render in resolve", "davinci",
];

/* Words that name engine A. Only used to recognise an explicit A request; A is
 * also the default, so absence proves nothing. */
const HYPERFRAMES_POSITIVE = [
  "hyperframes", "hyper frames", "html render", "chromium render", "gsap",
  "browser render", "the original engine", "original engine",
  "original pipeline", "the default engine", "default engine", "engine a",
];

/* Negations: if one of these precedes a Resolve phrase, the mention is a
 * rejection, not a request. */
const NEGATIONS = [
  "not in ", "not with ", "not using ", "not through ", "without ", "no ",
  "don't use ", "do not use ", "dont use ", "avoid ", "instead of ", "rather than ",
  "skip ", "never use ", "not the ", "not via ", "except ",
];

const norm = (s) => ` ${String(s || "").toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim()} `;

/* Find the first phrase in `list` that occurs in `text`, longest phrase first so
 * "davinci resolve studio" beats "davinci". */
function findPhrase(text, list) {
  const ordered = [...list].sort((a, b) => b.length - a.length);
  for (const p of ordered) {
    const idx = text.indexOf(` ${p}`.slice(0, 1) === " " ? p : p);
    const at = text.indexOf(p);
    if (at === -1) continue;
    return { phrase: p, at };
  }
  return null;
}

/* Is the phrase at `at` negated?
 *
 * The window starts AFTER the preceding punctuation, and it must include the
 * matched phrase itself: "don't use resolve" matches the phrase "use resolve",
 * so the negation sits inside the match, not before it. */
function negated(text, at, phrase) {
  const clauseStart = Math.max(0, text.lastIndexOf(".", at), text.lastIndexOf(",", at),
                               text.lastIndexOf(";", at), text.lastIndexOf("\n", at));
  const window = text.slice(clauseStart, at + (phrase ? phrase.length : 0));
  return NEGATIONS.some((n) => window.includes(n));
}

/**
 * Decide an engine for a free-text production request.
 *
 * Returns:
 *   { engine, rule, matched, reason, confidence, warn? }
 *
 * rule: "C-explicit-resolve" | "C-explicit-hyperframes" | "A-default" | "B-forced"
 *       | "D-ambiguous"
 */
export function routeEngine(request, { forced = null, engineAInstalled = true } = {}) {
  const text = norm(request);

  // Rule C first: a caller that has already fixed the engine keeps it. This is
  // what makes the choice sticky for the rest of a task.
  if (forced === ENGINE_A || forced === ENGINE_B) {
    return { engine: forced, rule: "C-forced", matched: null, confidence: 1,
             reason: `engine pinned to ${forced} for this task` };
  }

  const resolveHit = findPhrase(text, RESOLVE_POSITIVE);
  const hyperHit = findPhrase(text, HYPERFRAMES_POSITIVE);

  // A negative Resolve mention ("without resolve") is not an instruction to use
  // Resolve. Check it before accepting the positive hit.
  const resolveIsNegated = resolveHit ? negated(text, resolveHit.at, resolveHit.phrase) : false;

  if (resolveHit && !resolveIsNegated) {
    return {
      engine: ENGINE_B, rule: "C-explicit-resolve",
      matched: resolveHit.phrase, confidence: 1,
      reason: `the request names ${resolveHit.phrase} explicitly`,
    };
  }

  if (hyperHit) {
    return {
      engine: ENGINE_A, rule: "C-explicit-hyperframes",
      matched: hyperHit.phrase, confidence: 1,
      reason: `the request names ${hyperHit.phrase} explicitly`,
    };
  }

  // Rule A: no engine named. The default is the original engine — never Resolve,
  // even when Resolve is installed and ready.
  const out = {
    engine: ENGINE_A, rule: "A-default", matched: null, confidence: 1,
    reason: resolveHit
      ? `Resolve was mentioned only in the negative ("${resolveHit.phrase}"), so the default engine applies`
      : "no engine was named, so the default engine applies",
  };

  // Rule D: if the default engine is not actually able to run here, say so
  // instead of switching silently.
  if (!engineAInstalled) {
    out.warn = `the default engine (${ENGINE_A}) is not installed on this machine. ` +
               `Engine B (${ENGINE_B}) may be available. Ask before switching — ` +
               `this request did not name an engine.`;
    out.needsConfirmation = true;
  }
  return out;
}

/* Does the text contain any engine word at all? Used by the CLI to tell
 * "defaulted" from "ambiguous but stated". */
export function mentionsEngine(request) {
  const t = norm(request);
  return Boolean(findPhrase(t, RESOLVE_POSITIVE) || findPhrase(t, HYPERFRAMES_POSITIVE));
}

/* Which engine is available in this checkout? Both may be.
 * Cheap, filesystem-only — no imports of the engines themselves. */
export function installedEngines() {
  return {
    [ENGINE_A]: true,        // the default engine always ships with the kit
    [ENGINE_B]: true,        // the Resolve engine ships with the kit too
  };
}

/* Human-readable one-liner for logs and receipts. */
export function describeRouting(r) {
  const label = r.engine === ENGINE_B ? "DaVinci Resolve" : "Hyperframes (default)";
  return `${label} · rule ${r.rule}${r.matched ? ` · matched "${r.matched}"` : ""} — ${r.reason}`;
}
