#!/usr/bin/env node
/* new-project — scaffold a project folder with a plan the Resolve planner accepts.
   Usage: node scripts/new-project.mjs <slug> [--format vertical|landscape]
*/
import { join, resolve } from "node:path";
import { mkdirSync, existsSync, writeFileSync, readFileSync } from "node:fs";
import { ROOT, ok, bad, die, BOLD, DIM } from "./lib/sh.mjs";

const slug = process.argv[2];
if (!slug) die("Usage: node scripts/new-project.mjs <slug> [--format vertical|landscape]");
if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) die("Slug must be lowercase letters, numbers, hyphens (e.g. lead-capture-60s).");

const fmtArg = process.argv.indexOf("--format");
const format = fmtArg > -1 ? process.argv[fmtArg + 1] : "vertical";

const dir = join(ROOT, "projects", slug);
if (existsSync(dir)) die(`projects/${slug} already exists.`);
mkdirSync(join(dir, "audio"), { recursive: true });
mkdirSync(join(dir, "analysis"), { recursive: true });
mkdirSync(join(dir, "align"), { recursive: true });
mkdirSync(join(dir, "out"), { recursive: true });
mkdirSync(join(dir, "assets"), { recursive: true });
mkdirSync(join(dir, "research"), { recursive: true });
mkdirSync(join(dir, "sfx"), { recursive: true });

// The scaffold must satisfy resolve/lib/plan_timeline.py — a project it rejects
// is a trap, because the mistake surfaces only after the narration is recorded.
const plan = {
  $schema: "https://alomato.local/resolve-project.schema.json",
  slug,
  title: slug,
  style: "editorial-warm",
  format: format,                       // vertical | landscape
  tail: 0.4,                            // seconds of picture after the last word
  narration: { file: "audio/narration.wav", duration: 0, words: [] },
  sfx: { ducking: true, cues: [] },
  scenes: [
    { id: "hook", family: "typography", component: "kinetic-headline",
      at: { seconds: 0 }, text: "Replace this with the real claim" },
    { id: "beat-2", family: "data", component: "stat-pair",
      at: { seconds: 4 }, text: "Replace with a measured number" },
    { id: "close", family: "brand", component: "logo-endcard",
      at: { seconds: 8 }, text: "Systems, not promises." },
  ],
};

writeFileSync(join(dir, "project.json"), JSON.stringify(plan, null, 2) + "\n");
writeFileSync(join(dir, "NOTES.md"),
`# ${slug}

## Brief
(one paragraph: topic, audience, objective, CTA)

## Decisions
- format: ${plan.format} @ 30fps · style ${plan.style}
- narration: (pending)

## Hook
(approved hook id from research/hooks.json, once  npm run hook -- ${slug} --gate  passes)

## Sound design
| cue | sound | at | purpose |
| --- | --- | --- | --- |
| | | | |

Licence ledger:  npm run sfx -- report ${slug}

## Claims on screen
| claim | source | where |
| --- | --- | --- |

## Assets
| file | source | licence | used in |
| --- | --- | --- | --- |
`);

console.log(`${BOLD("Created")} projects/${slug}  ${DIM(`(${plan.format}, ${plan.style})`)}`);
console.log(`
Next:
  1. Drop the narration in  projects/${slug}/audio/   (or: npm run fetch-audio -- ${slug} <url>)
  2. npm run analyze -- ${slug}    Then copy the real word timings into project.json
  3. npm run plan -- projects/${slug} --check
  4. Write the plan in    projects/${slug}/project.json  (read skills/video-production/SKILL.md + resolve/fusion/components/)
  5. npm run sfx -- list && npm run sfx -- events ${slug}   → add project.sfx.cues
  6. npm run preflight -- ${slug}
  7. npm run demo -- --render     It drives DaVinci Resolve over MCP and builds the timeline`);
