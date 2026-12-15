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
  format: format,                       // vertical | landscape
  tail: 0.4,                            // seconds of picture after the last word
  narration: { file: "audio/narration.wav", duration: 0, words: [] },
  sfx: { ducking: true, cues: [] },
  // No placeholder scenes. Scenes are written against the real word timings,
  // after narration exists — placeholder beats are how a scaffold turns into
  // a film nobody directed.
  scenes: [],
};

writeFileSync(join(dir, "project.json"), JSON.stringify(plan, null, 2) + "\n");

/* Phase 1 scaffolding. A new project starts BEFORE it has a hook, so it gets the
   two files that Phase 1 exists to produce, both empty and both refusing to be
   filled with guesses. Creating them empty is deliberate: an agent that finds
   hooks.json already present will fill it, and filling it is the work. An agent
   that finds nothing will start writing scenes. */
const hooksPath = join(dir, "research", "hooks.json");
if (!existsSync(hooksPath)) {
  mkdirSync(join(dir, "research"), { recursive: true });
  writeFileSync(hooksPath, JSON.stringify({
    $note: "Engineer the hook BEFORE the script. A film with a weak opening has no later scene that can rescue it.",
    audience: "",
    candidates: [],
    approved: null,
  }, null, 2) + "\n");
}
const briefPath = join(dir, "creative-brief.json");
if (!existsSync(briefPath)) {
  writeFileSync(briefPath, JSON.stringify({
    $note: "The MESSAGE this film argues — and nothing about how it looks. Fill this before writing scenes. Run: npm run creative -- " + slug + " --brief",
    client: "Alomato",
    product: "",
    audience: "",
    belief: "",
    objective: "",
    insight: "",
    centralIdea: "",
    tension: "",
    sound: "",
    audiencePsychology: "",
    hook: "",
    hookIdea: "",
  }, null, 2) + "\n");
}
writeFileSync(join(dir, "NOTES.md"),
`# ${slug}

## Brief
(one paragraph: topic, audience, objective, CTA)

## Phase
**PHASE 1** — creative development. This project cannot render until narration
exists. Check with:  npm run phase -- ${slug}

Fill in order: research/audience.md → research/hooks.json → creative-brief.json
→ script → speech hand-off. Then stop:  npm run handoff -- ${slug}

## Decisions
- format: ${plan.format} @ 30fps · direction: PENDING (author direction.json)
- narration: PENDING — production is blocked until it exists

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

console.log(`${BOLD("Created")} projects/${slug}  ${DIM(`(${plan.format})`)}`);
console.log(`
PHASE 1 - creative development. Nothing below this line renders yet.

  1. research/audience.md          who this is for, and what they believe that is wrong
  2. research/hooks.json           engineer the opening; it is decided before the script
       npm run hook -- ${slug}
  3. creative-brief.json           the concept the film is built on
       npm run creative -- ${slug} --brief
     direction.json                the film's own visual identity — author it after the brief
       npm run direction -- ${slug} --scaffold
  4. the script                    write it AFTER the hook is approved
       npm run check-speech -- ${slug}
  5. npm run handoff -- ${slug}    closes Phase 1 and freezes the decisions. STOP HERE.

PHASE 2 - begins only when the customer's narration exists.

  6. drop it at projects/${slug}/audio/narration.wav  (or: npm run fetch-audio -- ${slug} <url>)
     npm run analyze -- ${slug}    -> real word timings
  7. write the scenes in projects/${slug}/project.json against those timings
     npm run plan -- projects/${slug} --check
  8. npm run sfx -- list && npm run sfx -- events ${slug}   -> project.sfx.cues
  9. npm run preflight -- ${slug} && npm run render -- ${slug} && npm run inspect -- ${slug}
     (Engine B: npm run demo -- --render — drives DaVinci Resolve over MCP)`);
