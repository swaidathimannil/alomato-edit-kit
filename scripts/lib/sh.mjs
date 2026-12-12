/* Shared shell/config helpers for the Alomato Edit Kit scripts. */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { basename, dirname, join, resolve, extname } from "node:path";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const GREEN = (s) => `\x1b[32m${s}\x1b[0m`;
export const RED = (s) => `\x1b[31m${s}\x1b[0m`;
export const YEL = (s) => `\x1b[33m${s}\x1b[0m`;
export const DIM = (s) => `\x1b[2m${s}\x1b[0m`;
export const BOLD = (s) => `\x1b[1m${s}\x1b[0m`;
export const ok = (m) => console.log(`  ${GREEN("✓")} ${m}`);
export const warn = (m) => console.log(`  ${YEL("!")} ${m}`);
export const bad = (m) => console.log(`  ${RED("✗")} ${m}`);
export const die = (m) => { console.error(`${RED("✗")} ${m}`); process.exit(1); };

/* ---- FFmpeg resolution -------------------------------------------------
   Order: $ALO_FFMPEG → ffmpeg-static (npm) → imageio-ffmpeg (pip) → PATH.
   Every failure names the fix, because a future agent should never guess. */
let _ff = null;
export function ffmpegBin() {
  if (_ff) return _ff;
  const candidates = [];
  if (process.env.ALO_FFMPEG) candidates.push(process.env.ALO_FFMPEG);
  const staticDir = join(ROOT, "node_modules/ffmpeg-static");
  if (existsSync(staticDir)) {
    try {
      const rel = readFileSync(join(staticDir, "index.js"), "utf8").match(/path\.join\(__dirname,\s*['"]([^'"]+)['"]\)/);
      if (rel) candidates.push(join(staticDir, rel[1]));
    } catch {}
    try {
      const alt = join(staticDir, "ffmpeg");
      if (existsSync(alt)) candidates.push(alt);
    } catch {}
  }
  try {
    const out = execFileSync("python3",
      ["-c", "import imageio_ffmpeg,sys;sys.stdout.write(imageio_ffmpeg.get_ffmpeg_exe())"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    if (out.trim() && existsSync(out.trim())) candidates.push(out.trim());
  } catch {}
  candidates.push("ffmpeg");
  for (const c of candidates) {
    try {
      if (spawnSync(c, ["-version"], { encoding: "utf8" }).status === 0) { _ff = c; return c; }
    } catch {}
  }
  die("No FFmpeg found. Fix: npm install (installs ffmpeg-static), or set ALO_FFMPEG=/path/to/ffmpeg, or `pip install imageio-ffmpeg`.");
}

let _fp = null;
export function ffprobeBin() {
  if (_fp) return _fp;
  const cands = [];
  if (process.env.ALO_FFPROBE) cands.push(process.env.ALO_FFPROBE);
  try {
    const p = join(ROOT, "node_modules/@ffprobe-installer/linux-x64/ffprobe");
    if (existsSync(p)) cands.push(p);
  } catch {}
  try {
    const out = execFileSync("python3",
      ["-c", "import imageio_ffmpeg,os,sys;sys.stdout.write(os.path.join(os.path.dirname(imageio_ffmpeg.get_ffmpeg_exe()),'ffprobe'))"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    if (out.trim()) cands.push(out.trim());
  } catch {}
  const sibling = ffmpegBin().replace(/ffmpeg([^/\\]*)$/, "ffprobe$1");
  cands.push(sibling, "ffprobe");
  for (const c of cands) {
    try { if (spawnSync(c, ["-version"], { encoding: "utf8" }).status === 0) { _fp = c; return c; } } catch {}
  }
  return null; // callers degrade gracefully (duration can be parsed from ffmpeg)
}

export function run(bin, args, opts = {}) {
  const r = spawnSync(bin, args, { encoding: "utf8", maxBuffer: 1024 * 1024 * 64, ...opts });
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error(`${bin} failed (exit ${r.status})\n${(r.stderr || "").slice(-2500)}`);
  }
  return r;
}

/* Same binary, but keeps FFmpeg's INFO output. Filter reports
   (silencedetect, blackdetect, volumedetect) write there, not to stderr at
   error level — using the quiet runner is why silence detection returned 0. */
export function ffmpegVerbose(args, opts = {}) {
  return run(ffmpegBin(), ["-hide_banner", "-nostats", "-loglevel", "info", ...args], opts);
}

export function ffmpeg(args, opts = {}) {
  return run(ffmpegBin(), ["-hide_banner", "-loglevel", "error", ...args], opts);
}

export function probe(file) {
  const fp = ffprobeBin();
  if (fp) {
    const r = run(fp, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file]);
    return JSON.parse(r.stdout);
  }
  // Fallback: parse ffmpeg's stderr header for the essentials.
  const r = run(ffmpegBin(), ["-hide_banner", "-i", file], { allowFail: true });
  const txt = r.stderr || "";
  const dur = +((txt.match(/Duration:\s*(\d+):(\d+):([\d.]+)/) || []).slice(1).reduce((a, v, i) => i === 0 ? +v * 3600 : i === 1 ? a + +v * 60 : a + +v, 0));
  const audio = txt.match(/Audio:\s*([^,]+),\s*(\d+)\s*Hz,\s*([^,]+)/);
  return {
    format: { duration: String(dur) },
    streams: audio ? [{ codec_type: "audio", codec_name: audio[1].trim(), sample_rate: audio[2], channels: audio[3] }] : [],
    _fallback: true,
  };
}

/* ---- Paths & IO -------------------------------------------------------- */
export function projectDir(slug) {
  if (!slug) die("Missing project slug. Usage: node <script> <project-slug>   (folder under projects/)");
  const p = resolve(ROOT, "projects", slug);
  if (!existsSync(p)) die(`Project not found: projects/${slug}\n  Create one first:  npm run new -- ${slug}`);
  return p;
}

export function readJson(file, fallback = null) {
  if (!existsSync(file)) return fallback;
  return JSON.parse(readFileSync(file, "utf8"));
}
export function writeJson(file, obj) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(obj, null, 2) + "\n");
}
export function human(bytes) {
  const u = ["B", "KB", "MB", "GB"]; let i = 0; let n = bytes;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${u[i]}`;
}
export function dirSize(dir) {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) total += dirSize(p); else total += statSync(p).size;
  }
  return total;
}
export function ensureDir(p) { mkdirSync(p, { recursive: true }); return p; }
export function readText(file) { return existsSync(file) ? readFileSync(file, "utf8") : null; }
export function writeText(file, text) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); }

export function requireBin(name, hint) {
  const r = spawnSync("which", [name], { encoding: "utf8" });
  if (r.status !== 0) die(`Required command not found: ${name}\n  ${hint}`);
  return r.stdout.trim();
}

export { fs, existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync,
  basename, dirname, join, resolve, extname };
