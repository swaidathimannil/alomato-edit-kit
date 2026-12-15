#!/usr/bin/env node
/* cards — inventory of the card library.

   This is a maintenance tool for the toolkit's own components: it lists what
   exists in library/cards/ so a developer can see the library's shape. It is
   NOT a creative selection assistant — it does not answer "what should this
   beat look like", does not suggest components for narrative jobs, and does
   not audit a film for composition variety. What a film shows is the video
   agent's decision; these cards are tools it may use, not instructions it
   follows.

   Usage:
     node scripts/cards.mjs list [--family diagram] [--dense airy]

   Everything is read from library/card-meta.json, which is generated from the
   cards' own @alo annotations — so this tool cannot drift from the library.
*/
import { join } from "node:path";
import { ROOT, readJson, die, BOLD, DIM } from "./lib/sh.mjs";

const argv = process.argv.slice(2);
const cmd = argv[0] || "list";
const get = (f, d) => { const i = argv.indexOf(f); return i > -1 ? argv[i + 1] : d; };

const meta = readJson(join(ROOT, "library", "card-meta.json"), null);
if (!meta) die("library/card-meta.json missing — run  npm run cards");

if (cmd === "list") {
  const fam = get("--family", null);
  const dense = get("--dense", null);
  const rows = Object.entries(meta)
    .filter(([, m]) => (!fam || m.family === fam) && (!dense || m.dense === dense))
    .sort((a, b) => a[1].family.localeCompare(b[1].family) || a[0].localeCompare(b[0]));
  let lastFam = null;
  for (const [name, m] of rows) {
    if (m.family !== lastFam) {
      console.log(`\n  ${BOLD(m.family)}`);
      lastFam = m.family;
    }
    console.log(`    ${name.padEnd(14)} ${DIM(m.axis.padEnd(12))} ${DIM(m.dense.padEnd(7))} ${DIM(m.motion.padEnd(9))}`);
  }
  console.log(`\n  ${rows.length} cards`);
  process.exit(0);
}

die(`unknown command "${cmd}" — usage: node scripts/cards.mjs list [--family <f>] [--dense <d>]`);
