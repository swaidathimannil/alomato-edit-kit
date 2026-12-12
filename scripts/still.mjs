#!/usr/bin/env node
/* still — capture full-size frames at exact times, without encoding a video.

   Contact sheets are for spotting problems across a film; this is for judging
   one frame at 1080×1920: is the type right, is the hierarchy readable, did
   the mask land. It uses the same runtime and the same seek path as the
   renderer, so what you see is the frame the renderer would have captured.

   Usage:
     node scripts/still.mjs <project> 12.5 30 44.2
     node scripts/still.mjs <project> --scene hook,gap,close    # at +0.9s into each
     node scripts/still.mjs <project> --all --gap 3            # every 3s
     node scripts/still.mjs <project> 12.5 --scale 0.5 --out /tmp/frames

   Output: projects/<slug>/out/stills/ (named by time), or --out <dir>.
*/
import { createServer } from "node:http";
import { join, extname, resolve } from "node:path";
import { existsSync, createReadStream, statSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { ROOT, projectDir, readJson, ok, warn, die, BOLD, DIM } from "./lib/sh.mjs";

const slug = process.argv[2];
if (!slug) die("node scripts/still.mjs <project> <t…> [--scene ids] [--all] [--scale 0.5] [--out dir]");
const dir = projectDir(slug);
const plan = readJson(join(dir, "plan.json"), null);
if (!plan) die(`No plan.json in projects/${slug}`);
const argv = process.argv.slice(2);
const val = (f, d) => { const i = argv.indexOf(f); return i > -1 ? argv[i + 1] : d; };
const has = (f) => argv.includes(f);

const scale = parseFloat(val("--scale", "1"));
const outDir = val("--out", join(dir, "out", "stills"));

/* Which times? Explicit numbers, named scenes, or every N seconds. */
let times = argv.slice(1).filter((a) => /^[\d.]+$/.test(a)).map(Number);
if (has("--scene")) {
  const ids = val("--scene", "").split(",").filter(Boolean);
  const off = parseFloat(val("--offset", "0.9"));
  const anchors = plan.anchors || {};
  for (const s of plan.scenes || []) {
    if (!ids.includes(s.id)) continue;
    const at = typeof s.at === "number" ? s.at
      : typeof s.at === "string" ? anchors[s.at]
      : s.at && s.at.anchor ? (anchors[s.at.anchor] || 0) + (s.at.offset || 0) : 0;
    times.push(+(at + off).toFixed(2));
  }
}
if (has("--all")) {
  const gap = parseFloat(val("--gap", "3"));
  for (let t = 0.5; t < plan.duration; t += gap) times.push(+t.toFixed(2));
}
if (!times.length) die("no times given — pass seconds, --scene a,b or --all");
times = [...new Set(times)].sort((a, b) => a - b);

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2",
  ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".wav": "audio/wav" };
const server = createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const f = resolve(ROOT, "." + u);
  if (!f.startsWith(ROOT) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" });
  createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));

const { chromium } = await import("playwright");
const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage",
  "--font-render-hinting=none", "--force-color-profile=srgb", "--hide-scrollbars"] });
const page = await browser.newPage({ viewport: { width: plan.width, height: plan.height }, deviceScaleFactor: 1 });
await page.goto(`http://127.0.0.1:${server.address().port}/engine/player.html?project=${slug}&render=1`,
  { waitUntil: "load", timeout: 60000 });
await page.waitForFunction(() => document.body.dataset.ready === "1" || document.body.dataset.error, { timeout: 180000 });
const err = await page.evaluate(() => document.body.dataset.error || null);
if (err) { await browser.close(); server.close(); die(`Composition failed to mount: ${err}`); }
await page.evaluate(() => {
  const s = document.createElement("style");
  s.textContent = ".alo-preview-bar{display:none!important}";
  document.head.appendChild(s);
});

mkdirSync(outDir, { recursive: true });
console.log(`${BOLD(`Alomato · still ${slug}`)}  ${DIM(`${times.length} frame(s) at ${plan.width}x${plan.height}`)}`);
for (const t of times) {
  await page.evaluate((tt) => window.__alo.seek(tt), Math.min(t, plan.duration - 1e-3));
  /* JPEG, not PNG: the renderer captures JPEG, and a PNG straight from the
     compositor can carry a different colour profile than the delivered frame.
     Reviewing a still that does not match the delivery is worse than useless. */
  const buf = await page.screenshot({ type: "jpeg", quality: 96, animations: "disabled" });
  const name = `t${String(t.toFixed(2)).padStart(6, "0")}s.jpg`;
  writeFileSync(join(outDir, name), buf);
  const scene = await page.evaluate(() => {
    const st = [...document.querySelectorAll(".alo-scene")].find((n) => n.style.display !== "none");
    return st ? st.dataset.scene : "?";
  });
  console.log(`  ${DIM(name)}  scene: ${scene}`);
}
await browser.close();
server.close();
ok(`stills → ${outDir}${scale !== 1 ? "" : ""}`);
