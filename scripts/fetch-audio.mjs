#!/usr/bin/env node
/* fetch-audio — download narration from a URL into the project, then verify it
   is really audio. Never claims success on an HTML error page.

   Usage: node scripts/fetch-audio.mjs <project> <url> [--name narration]
*/
import { join, extname } from "node:path";
import { existsSync, statSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { ffmpegBin, ffprobeBin, run, projectDir, ok, warn, bad, die, human, BOLD, DIM } from "./lib/sh.mjs";

const slug = process.argv[2];
const url = process.argv[3];
if (!slug || !url) die("Usage: node scripts/fetch-audio.mjs <project> <direct-audio-url>");
const dir = projectDir(slug);
const nameIdx = process.argv.indexOf("--name");
const base = nameIdx > -1 ? process.argv[nameIdx + 1] : "narration";

const outDir = join(dir, "audio");
mkdirSync(outDir, { recursive: true });

console.log(`${BOLD("Alomato · fetch audio")}  ${DIM(url.slice(0, 120))}`);

let res;
try {
  res = await fetch(url, { redirect: "follow", headers: { "user-agent": "AlomatoEditKit/1.0" } });
} catch (e) {
  die(`Download failed: ${e.message}\n  Check the URL is reachable from this machine and is a public direct link.`);
}
if (!res.ok) {
  die(`HTTP ${res.status} ${res.statusText}.
  This is not a usable direct media URL.
  Fix: open the file's share menu and use a direct-download link (Drive: "anyone with the link",
  Dropbox: replace ?dl=0 with ?raw=1). Pages that need login or cookies cannot be fetched remotely.`);
}
const ctype = res.headers.get("content-type") || "";
const buf = Buffer.from(await res.arrayBuffer());
const sniff = buf.subarray(0, 16).toString("latin1");

const looksHtml = /text\/html/i.test(ctype) || /^<!doctype|^<html/i.test(sniff.trim().slice(0, 32).toLowerCase());
if (looksHtml) {
  die(`Got a web page (${ctype || "html"}), not audio.
  The link is a viewer/share page. Provide a direct file URL instead:
    • Google Drive: https://drive.google.com/uc?export=download&id=<FILE_ID>
    • Dropbox:      replace ?dl=0 with ?raw=1
    • S3 / R2 / GitHub raw: use the object URL, not the bucket page.
  Nothing was saved.`);
}

const urlExt = (extname(new URL(url).pathname) || "").toLowerCase();
const extFromType = { "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/mpeg": ".mp3",
  "audio/mp4": ".m4a", "audio/aac": ".aac", "audio/flac": ".flac", "audio/ogg": ".ogg" }[ctype.split(";")[0]] || "";
const ext = [".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg", ".opus"].includes(urlExt) ? urlExt : (extFromType || ".wav");
const file = join(outDir, base + ext);
writeFileSync(file, buf);
ok(`downloaded ${human(buf.length)} → audio/${base}${ext}`);

/* Verify it decodes as audio. ffmpeg is the honest test. */
const pf = ffprobeBin();
let dur = 0, streams = [];
if (pf) {
  const r = run(pf, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], { allowFail: true });
  if (r.status === 0) { const j = JSON.parse(r.stdout); dur = +(j.format?.duration || 0); streams = j.streams || []; }
}
if (!streams.some((s) => s.codec_type === "audio")) {
  const dec = run(ffmpegBin(), ["-hide_banner", "-i", file, "-f", "null", "-"], { allowFail: true });
  if (dec.status !== 0) {
    warn(`File saved but does not decode as audio. Inspect it: ${file}`);
    die("Aborting — an undecodable file would break alignment later.");
  }
}
if (dur < 1.5) die(`Audio is only ${dur.toFixed(2)}s. That is not a narration track.`);

/* Normalise to a working copy: mono 24k wav keeps downstream timing stable.
   The original is preserved next to it, untouched. */
const norm = join(outDir, "narration-normalised.wav");
run(ffmpegBin(), ["-y", "-hide_banner", "-loglevel", "error", "-i", file,
  "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", norm]);
const probeN = pf ? run(pf, ["-v", "error", "-print_format", "json", "-show_format", norm], { allowFail: true }) : null;
const ndur = probeN ? +(JSON.parse(probeN.stdout).format?.duration || dur) : dur;

ok(`verified: ${ndur.toFixed(2)}s · normalised copy at audio/narration-normalised.wav`);
console.log(`
  Set it in plan.json:
    "audio": "audio/${base}${ext}",
    "duration": ${ndur.toFixed(2)}

  Then: npm run analyze -- ${slug}`);
