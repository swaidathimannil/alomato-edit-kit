#!/usr/bin/env node
/* card-meta — read the @alo annotations out of every card and write
   library/card-meta.json.

   Cards declare what they are in their header comment:

     @alo family=typography axis=left-asym dense=airy motion=kinetic
     @alo sound=0.55,1.35

   family  the MATERIAL the card is made of (motion | typography | interface |
           diagram | object | data | split | brand | narrative | footage)
   composition  the shape of the frame it makes (radial | horizontal | planar |
           field | orbit | left-asym | centre | rows | graph ...). A film needs
           three distinct *compositions*; every motion card shares the family
           "motion", so family alone can never measure variety in a motion film.
   axis    where the composition's weight sits (left-asym | centre | right |
           rows | graph | split | centre-sym)
   dense   airy | medium | dense — how much the frame carries
   motion  the card's one motion idea
   sound   the timings, relative to the scene, where a cue would land

   This file is what makes an automatic repetition audit possible: without it
   the tools can only see card names, and two different cards can be the same
   composition.

   Usage: node scripts/card-meta.mjs [--check]
     --check  exit 1 if the file is stale (a card changed without rebuilding)
*/
import { join } from "node:path";
import { readdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { ROOT, ok, warn, die, DIM } from "./lib/sh.mjs";

const dir = join(ROOT, "library", "cards");
const out = join(ROOT, "library", "card-meta.json");
const check = process.argv.includes("--check");

const names = readdirSync(dir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(dir, d.name, "card.js")))
  .map((d) => d.name).sort();

const meta = {};
const missing = [];
for (const name of names) {
  const src = readFileSync(join(dir, name, "card.js"), "utf8");
  const m = {};
  for (const line of src.split("\n").slice(0, 40)) {
    const at = line.match(/@alo\s+(.+)/);
    if (!at) continue;
    for (const pair of at[1].matchAll(/(\w+)=(\S+)/g)) m[pair[1]] = pair[2];
  }
  if (!m.family) { missing.push(name); m.family = "typography"; }
  // prose annotations may contain spaces: re-read them per line
  const line1 = (re) => (src.match(re) || [])[1] || "";
  meta[name] = {
    family: m.family,
    /* `family` says what MATERIAL the card is made of — every motion card is
       family=motion, which is why a motion-first film could never satisfy a
       "three distinct families" rule. `composition` says what the frame is
       organised as, which is the thing a repetition audit actually cares about.
       Falls back to family for cards that were written before the distinction. */
    composition: m.composition || m.family,
    axis: m.axis || "left-asym",
    dense: m.dense || "medium",
    motion: m.motion || "reveal",
    /* jobs: which narrative jobs this card can carry. Read by the variety
       engine to answer "what else could this beat be?" */
    jobs: m.jobs ? m.jobs.split("|") : [],
    best: (line1(/@alo\s+best=([^\n]+)/) || "").split("|"),
    /* avoid/best are prose, so they run to the end of the line, not to the
       first space — a regex word match truncates them to "never". */
    avoid: line1(/@alo\s+avoid=([^\n]+)/),
    sound: m.sound ? m.sound.split(",").map(Number).filter((n) => !isNaN(n)) : [],
  };
}

const json = JSON.stringify(meta, null, 2) + "\n";
if (check) {
  const prev = existsSync(out) ? readFileSync(out, "utf8") : "";
  if (prev !== json) die("library/card-meta.json is stale — run  npm run cards  (it rebuilds meta too).");
  ok(`${names.length} cards annotated, meta is current`);
} else {
  writeFileSync(out, json);
  ok(`${names.length} cards annotated → library/card-meta.json`);
  const fam = {};
  for (const [n, v] of Object.entries(meta)) (fam[v.family] ||= []).push(n);
  for (const [f, cards] of Object.entries(fam)) console.log(`   ${DIM(f.padEnd(12))} ${cards.join(", ")}`);
  if (missing.length) warn(`no @alo family annotation: ${missing.join(", ")} (defaulted to typography)`);
}
