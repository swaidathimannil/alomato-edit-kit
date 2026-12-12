#!/usr/bin/env node
/* gallery — build a plan containing every card, so you can see the whole
   library at once at the preview or in a render.

   node scripts/gallery.mjs [--format vertical] [--hold 3.2] [--only card-a,card-b]
     → writes projects/_gallery/plan.json
   npm run render -- _gallery --scale 0.5 --no-audio
*/
import { writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, ok, BOLD, DIM } from "./lib/sh.mjs";

const args = process.argv.slice(2);
const get = (f, d) => { const i = args.indexOf(f); return i > -1 ? args[i + 1] : d; };
const format = get("--format", "landscape");
const hold = parseFloat(get("--hold", "3.2"));
const only = get("--only", "").split(",").filter(Boolean);
const vertical = /vert/i.test(format);

const samples = JSON.parse(await import("node:fs").then((fs) => fs.readFileSync(join(ROOT, "library/cards/samples.json"), "utf8")));
const dir = join(ROOT, "library/cards");
const cards = readdirSync(dir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(dir, d.name, "card.js")))
  .map((d) => d.name)
  .filter((n) => !only.length || only.includes(n))
  .sort();

const scenes = [];
let t = 0;
for (const card of cards) {
  const data = samples[card] ?? {};
  scenes.push({ id: card, card, at: +t.toFixed(2), data });
  t += hold;
}

const plan = {
  project: "_gallery",
  title: "Card gallery",
  format: vertical ? "9:16" : "16:9",
  width: vertical ? 1080 : 1920,
  height: vertical ? 1920 : 1080,
  fps: 30,
  duration: +t.toFixed(2),
  audio: null,
  captions: { enabled: false },
  scenes,
};

const out = join(ROOT, "projects/_gallery");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "plan.json"), JSON.stringify(plan, null, 2) + "\n");

console.log(`${BOLD("Gallery")} · ${cards.length} cards · ${plan.format} · ${plan.duration}s`);
console.log(DIM(`  projects/_gallery/plan.json`));
console.log(DIM(`  npm run render -- _gallery --scale 0.5 --no-audio`));
console.log(DIM(`  npm run preview -- _gallery`));
