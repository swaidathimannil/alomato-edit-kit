#!/usr/bin/env node
/* doctor — verify the environment before a production session.
   Reports every dependency, the browser, FFmpeg, optional ASR, and disk use.
   Usage: node scripts/doctor.mjs
*/
import { existsSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { ROOT, ffmpegBin, ffprobeBin, run, ok, warn, bad, human, dirSize, BOLD, DIM, RED, GREEN, YEL } from "./lib/sh.mjs";
const sfxMod = await import("./lib/sfx.mjs");

const checks = [];
const check = (name, fn) => { try { const m = fn(); checks.push({ name, pass: true, msg: m }); } catch (e) { checks.push({ name, pass: false, msg: e.message }); } };

console.log(`${BOLD("Alomato Edit Kit · doctor")}\n`);

check("Node version", () => {
  const v = process.versions.node.split(".").map(Number);
  if (v[0] < 20) throw new Error(`Node ${process.versions.node} — needs 20+`);
  return `v${process.versions.node}`;
});

check("gsap", () => {
  const p = join(ROOT, "node_modules/gsap/dist/gsap.min.js");
  if (!existsSync(p)) throw new Error("missing — run npm install");
  return "3.x";
});

check("browser automation (not used by the pipeline)", () => {
  // The picture is made in Resolve now, so a browser is no longer required.
  // Report it as information, never as a failure: a missing Chromium used to
  // block doctor with a red cross for a dependency nothing uses any more.
  if (!existsSync(join(ROOT, "node_modules/playwright"))) return "not installed · not needed";
  try {
    const r = spawnSync("node", ["-e",
      "const {chromium}=require('playwright');chromium.launch({args:['--no-sandbox']}).then(async b=>{await b.close();process.exit(0)}).catch(e=>{process.exit(1)})"],
      { encoding: "utf8", timeout: 30000 });
    return r.status === 0 ? "available · unused" : "installed, cannot launch · unused";
  } catch { return "available · unused"; }
});

check("ffmpeg", () => {
  const bin = ffmpegBin();
  const v = run(bin, ["-version"]).stdout.split("\n")[0].slice(0, 60);
  return `${v}  ${DIM(bin.replace(ROOT + "/", ""))}`;
});

check("ffprobe", () => {
  const bin = ffprobeBin();
  if (!bin) throw new Error("not found — npm install (brings @ffprobe-installer) or install FFmpeg");
  return bin.replace(ROOT + "/", "");
});

check("encoders", () => {
  const out = run(ffmpegBin(), ["-hide_banner", "-encoders"]).stdout;
  if (!/libx264/.test(out)) throw new Error("libx264 missing — the output would not be H.264");
  if (!/aac/.test(out)) throw new Error("aac encoder missing");
  return "libx264 + aac";
});

check("filters", () => {
  const out = run(ffmpegBin(), ["-hide_banner", "-filters"]).stdout;
  for (const f of ["silencedetect", "loudnorm", "scale", "tile"]) if (!new RegExp(`\\b${f}\\b`).test(out)) throw new Error(`missing filter: ${f}`);
  return "silencedetect · loudnorm · tile · scale";
});

check("brand assets", () => {
  const need = ["brand/tokens.css", "brand/brand.css", "brand/logo/alomato-mark.png",
    "brand/fonts/PlusJakartaSans-400.woff2", "brand/fonts/PlusJakartaSans-800.woff2"];
  for (const f of need) if (!existsSync(join(ROOT, f))) throw new Error(`missing ${f}`);
  return "tokens · fonts · mark";
});

check("fusion component library", () => {
  const dir = join(ROOT, "resolve/fusion/components");
  if (!existsSync(dir)) throw new Error("resolve/fusion/components is missing");
  const names = readdirSync(dir).filter((f) => f.endsWith(".json") && !f.endsWith(".docs.json"));
  if (!names.length) throw new Error("no components found");
  const uncompiled = names.filter((f) => !existsSync(join(dir, f.replace(/\.json$/, ".setting"))));
  if (uncompiled.length)
    throw new Error(`${uncompiled.length} component(s) not compiled — run npm run components`);
  return `${names.length} components`;
});

check("sound library", () => {
  const sfx = sfxMod;
  const cat = sfx.loadCatalog();
  if (!cat.entries.length) throw new Error("library/sfx/catalog.json is empty — nothing can be scored");
  const music = cat.entries.filter((e) => sfx.isMusic(e));
  if (music.length) throw new Error(`${music.length} music entr(y/ies) in the catalogue — the music ban is unconditional`);
  const missing = cat.entries.filter((e) => !existsSync(join(sfx.SFX_DIR, e.file)));
  if (missing.length) throw new Error(`${missing.length} catalogue file(s) missing — run npm run sfx -- verify`);
  return `${cat.entries.length} effects, all supplied locally`;
});

check("optional: faster-whisper (exact word timing)", () => {
  const r = spawnSync("python3", ["-c", "import faster_whisper"], { encoding: "utf8" });
  if (r.status !== 0) throw new Error("not installed (optional) — pip install faster-whisper \"av==13.1.0\"");
  return "available";
});

/* Disk */
const total = dirSize(ROOT);
const nm = dirSize(join(ROOT, "node_modules"));
console.log();
let failed = 0;
for (const c of checks) {
  if (c.pass) console.log(`  ${GREEN("✓")} ${c.name.padEnd(46)} ${DIM(c.msg)}`);
  else { failed++; console.log(`  ${RED("✗")} ${c.name.padEnd(46)} ${c.msg}`); }
}
console.log(`\n  ${DIM("source")}      ${human(total - nm)}   ${DIM("(excluding node_modules)")}`);
console.log(`  ${DIM("node_modules")} ${human(nm)}`);
console.log(`  ${DIM("total")}         ${human(total)}`);
if (total - nm > 120 * 1024 * 1024) warn("Source exceeds 120 MB — trim projects/ and brand/ before committing.");
if (failed) { console.log(`\n  ${RED(`${failed} check(s) failed.`)} Fix these before producing a video.`); process.exit(1); }
console.log(`\n  ${GREEN("Environment ready.")}  Next: ${BOLD("npm run new -- <slug>")}`);
