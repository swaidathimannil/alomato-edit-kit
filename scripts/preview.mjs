#!/usr/bin/env node
/* preview — open a project in the browser with the scrubber and audio.
   Usage: node scripts/preview.mjs <project> [--port 8080]
   Serves the whole kit so ../brand, ../library and node_modules/gsap resolve.
*/
import { createServer } from "node:http";
import { join, extname, resolve } from "node:path";
import { existsSync, statSync, createReadStream } from "node:fs";
import { ROOT, die, ok, BOLD, DIM } from "./lib/sh.mjs";

const slug = process.argv[2];
if (!slug) die("Usage: node scripts/preview.mjs <project> [--port 8080]");
if (!existsSync(join(ROOT, "projects", slug, "plan.json"))) die(`No projects/${slug}/plan.json.`);
const pIdx = process.argv.indexOf("--port");
const port = pIdx > -1 ? parseInt(process.argv[pIdx + 1], 10) : 8080;

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".mp4": "video/mp4", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4" };

createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = resolve(ROOT, "." + p);
  if (!file.startsWith(ROOT) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
  const size = statSync(file).size;
  const type = MIME[extname(file).toLowerCase()] || "application/octet-stream";
  const range = req.headers.range;
  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    const s = m[1] ? +m[1] : 0, e = m[2] ? +m[2] : size - 1;
    res.writeHead(206, { "content-type": type, "content-range": `bytes ${s}-${e}/${size}`,
      "content-length": e - s + 1, "accept-ranges": "bytes" });
    createReadStream(file, { start: s, end: e }).pipe(res); return;
  }
  res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes" });
  createReadStream(file).pipe(res);
}).listen(port, "0.0.0.0", () => {
  console.log(`${BOLD("Alomato preview")}  ${DIM(`project: ${slug}`)}`);
  console.log(`  http://localhost:${port}/engine/player.html?project=${slug}`);
  console.log(`  ${DIM("space play/pause · ←/→ frame step · scrubber seeks")}`);
});
