#!/usr/bin/env node
/* analyze-audio — the narration is the timing authority.
   Measures duration, silence, speech segments, loudness envelope and
   emphasis peaks into analysis/audio.json. Everything downstream reads this.

   Usage: node scripts/analyze-audio.mjs <project> [--audio path/to/file]
*/
import { join } from "node:path";
import * as FS from "node:fs";
import { writeJson, readJson, projectDir, ffmpeg, ffmpegVerbose, ffprobeBin, run, ok, warn, bad, die, human, existsSync, statSync, BOLD, DIM } from "./lib/sh.mjs";

const slug = process.argv[2];
const audioFlag = process.argv.indexOf("--audio");
const dir = projectDir(slug);

/* Find the audio file: explicit flag → plan.audio → audio/ dir → source/. */
function findAudio() {
  if (audioFlag > -1) {
    const p = process.argv[audioFlag + 1];
    if (!existsSync(p)) die(`Audio not found: ${p}`);
    return p;
  }
  const plan = readJson(join(dir, "plan.json"), null);
  if (plan?.audio && existsSync(join(dir, plan.audio))) return join(dir, plan.audio);
  const { readdirSync } = FS;
  for (const sub of ["audio", "source", "."]) {
    const d = join(dir, sub);
    if (!existsSync(d)) continue;
    const f = readdirSync(d).find((n) => /\.(wav|mp3|m4a|aac|flac|ogg|opus|webm)$/i.test(n));
    if (f) return join(d, f);
  }
  die(`No audio found in projects/${slug}. Put the narration in projects/${slug}/audio/ or upload it:  npm run fetch-audio -- ${slug} <url>`);
}

const audioPath = findAudio();
const info = run(info_ffprobe(), ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", audioPath]);
const meta = JSON.parse(info.stdout);
const aStream = (meta.streams || []).find((s) => s.codec_type === "audio");
if (!aStream) die(`No audio stream in ${audioPath}`);
const duration = +(meta.format?.duration || aStream.duration || 0);
if (!duration) die("Could not read audio duration.");

function info_ffprobe() {
  const p = ffprobeBin();
  if (!p) die("FFprobe is required for audio analysis. Install FFmpeg with ffprobe, or set ALO_FFPROBE.");
  return p;
}

console.log(`${BOLD("Alomato · audio analysis")}  ${DIM(audioPath)}`);
ok(`duration ${duration.toFixed(2)}s · ${aStream.sample_rate} Hz · ${aStream.channels}ch · ${aStream.codec_name}`);

/* ---- 1. Loudness envelope ------------------------------------------------
   One RMS value per 20ms frame via astats. Used for emphasis peaks and to
   sanity-check the mix. */
const frameSec = 0.02;
const stat = ffmpegVerbose(["-i", audioPath, "-af",
  `aresample=16000,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-`,
  "-f", "null", "-"], { allowFail: true });
const rms = [];
for (const line of (stat.stdout || "").split("\n")) {
  const m = line.match(/RMS_level=(-?[\d.]+|-inf)/);
  if (m) rms.push(m[1] === "-inf" ? -90 : +m[1]);
}
const env = rms.length ? rms : [];

/* ---- 2. Silence detection ----------------------------------------------- */
const sil = ffmpegVerbose(["-i", audioPath, "-af",
  "silencedetect=noise=-38dB:d=0.32", "-f", "null", "-"], { allowFail: true });
const silences = [];
let cur = null;
for (const line of (sil.stderr || "").split("\n")) {
  const s = line.match(/silence_start:\s*(-?[\d.]+)/);
  const e = line.match(/silence_end:\s*([\d.]+)/);
  if (s) cur = { start: Math.max(0, +s[1]) };
  if (e && cur) { cur.end = +e[1]; silences.push(cur); cur = null; }
}
if (cur) { cur.end = duration; silences.push(cur); }

/* ---- 3. Speech segments (complement of silence) ------------------------- */
const speech = [];
let t = 0;
for (const s of silences) {
  if (s.start - t > 0.06) speech.push({ start: +t.toFixed(3), end: +s.start.toFixed(3) });
  t = s.end;
}
if (duration - t > 0.06) speech.push({ start: +t.toFixed(3), end: +duration.toFixed(3) });

/* ---- 4. Emphasis & pauses ------------------------------------------------
   Emphasis = local RMS peaks above 1.35× the running median.
   Pauses  = internal silences ≥ 0.25s that sit inside a speech region. */
const med = (arr) => { const a = [...arr].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : -60; };
const medRms = med(env);
const emphasis = [];
const win = 25; // 0.5s window
for (let i = win; i < env.length - win; i++) {
  const local = env[i];
  if (local > medRms + 6 && local >= env[i - 1] && local >= env[i + 1]) {
    const ts = +(i * frameSec).toFixed(2);
    if (!emphasis.length || ts - emphasis[emphasis.length - 1] > 1.2) emphasis.push(ts);
  }
}
const pauses = silences.filter((s) => s.end - s.start >= 0.25).map((s) => ({
  start: +s.start.toFixed(2), end: +s.end.toFixed(2), len: +(s.end - s.start).toFixed(2),
}));

/* ---- 5. Energy timeline for scene pacing --------------------------------- */
const blocks = [];
const blockSec = 2;
for (let b = 0; b * blockSec < duration; b++) {
  const from = Math.floor((b * blockSec) / frameSec);
  const to = Math.min(env.length, Math.floor(((b + 1) * blockSec) / frameSec));
  const slice = env.slice(from, to);
  if (!slice.length) continue;
  const avg = slice.reduce((a, v) => a + v, 0) / slice.length;
  blocks.push({ t: +(b * blockSec).toFixed(1), rms: +avg.toFixed(1) });
}

const out = {
  file: audioPath.replace(dir + "/", ""),
  duration: +duration.toFixed(3),
  sampleRate: +aStream.sample_rate,
  channels: aStream.channels,
  codec: aStream.codec_name,
  speech,
  silences,
  pauses,
  emphasis,
  rmsMedian: +medRms.toFixed(1),
  envelope: { frameSec, values: env.map((v) => +v.toFixed(1)) },
  energy: blocks,
  analyzedAt: new Date().toISOString(),
};
writeJson(join(dir, "analysis", "audio.json"), out);

/* ---- 6. Report --------------------------------------------------------- */
const speechTotal = speech.reduce((a, s) => a + (s.end - s.start), 0);
const lead = silences[0] && silences[0].start < 0.05 ? silences[0].end - silences[0].start : 0;
console.log(`  ${BOLD("speech")}  ${speechTotal.toFixed(1)}s in ${speech.length} segments · ${(100 * speechTotal / duration).toFixed(0)}% of runtime`);
console.log(`  ${BOLD("silence")} ${(duration - speechTotal).toFixed(1)}s · ${silences.length} gaps · ${pauses.length} internal pauses ≥0.25s`);
console.log(`  ${BOLD("emphasis")} ${emphasis.length} peaks detected`);
if (lead > 0.4) warn(`Narration starts with ${lead.toFixed(2)}s of silence — the hero card will hold. Confirmed in plan pacing.`);
if (duration - (speech[speech.length - 1]?.end || duration) > 0.8) warn("Tailing silence >0.8s. Hold the end card through it (that reads as confidence).");
if (speechTotal < duration * 0.4) warn("Less than 40% speech. Music-forward edit — confirm that is intended.");
ok(`wrote analysis/audio.json (${human(statSync(join(dir, "analysis/audio.json")).size)})`);
