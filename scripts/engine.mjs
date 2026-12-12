#!/usr/bin/env node
/* Which production engine will handle this request?
 *
 *   npm run engine -- "Create an Instagram Reel"
 *   node scripts/engine.mjs --json "edit this in DaVinci Resolve"
 *
 * Prints the chosen engine, the rule that fired and why. Exit code is always 0
 * for a successful decision; a "needs confirmation" result prints a warning but
 * still names the default engine, so a caller is never left without an answer.
 */
import { routeEngine, describeRouting, ENGINE_A, ENGINE_B } from "./lib/engines.mjs";
import { BOLD, DIM, GREEN, YEL, RED } from "./lib/sh.mjs";

const argv = process.argv.slice(2);
const json = argv.includes("--json");
const forcedArg = argv.find((a) => a.startsWith("--engine="));
const forced = forcedArg ? forcedArg.split("=")[1] : null;
const text = argv.filter((a) => !a.startsWith("--")).join(" ");

if (!text.trim() && !forced) {
  console.error("usage: npm run engine -- \"the production request\"");
  process.exit(2);
}

if (forced && ![ENGINE_A, ENGINE_B].includes(forced)) {
  console.error(`unknown engine "${forced}" — expected ${ENGINE_A} or ${ENGINE_B}`);
  process.exit(2);
}

const r = routeEngine(text, { forced });

if (json) {
  console.log(JSON.stringify({ request: text, ...r }, null, 2));
  process.exit(0);
}

const colour = r.engine === ENGINE_B ? GREEN : BOLD;
console.log(`\n  request  ${DIM(text)}`);
console.log(`  engine   ${colour(r.engine === ENGINE_B ? "DaVinci Resolve (B)" : "Hyperframes (A)")}`);
console.log(`  rule     ${r.rule}`);
if (r.matched) console.log(`  matched  "${r.matched}"`);
console.log(`  because  ${r.reason}\n`);
if (r.warn) console.log(`  ${YEL("!")} ${r.warn}\n`);
