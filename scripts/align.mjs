#!/usr/bin/env node
/* align — turn the narration into word timings.
   Path A (preferred): real ASR. If `faster-whisper` (Python) or a whisper CLI
   is installed, we transcribe and use real word timestamps.
   Path B (always available): the project's own transcript, aligned to the
   measured speech regions by syllable weight and snapped to detected pauses.
   Path B is an ESTIMATE and is labelled as such in words.json.

   Usage: node scripts/align.mjs <project> [--transcript path] [--force-estimate]
*/
import { join } from "node:path";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { projectDir, readJson, writeJson, ok, warn, bad, die, BOLD, DIM, ffmpegBin } from "./lib/sh.mjs";

const slug = process.argv[2];
const dir = projectDir(slug);
const forceEst = process.argv.includes("--force-estimate");
const trFlag = process.argv.indexOf("--transcript");

const analysis = readJson(join(dir, "analysis", "audio.json"), null);
if (!analysis) die(`Run the analysis first:  npm run analyze -- ${slug}`);
const duration = analysis.duration;

/* ---- Find the spoken text ---------------------------------------------- */
function findTranscript() {
  if (trFlag > -1) {
    const p = process.argv[trFlag + 1];
    if (!existsSync(p)) die(`Transcript not found: ${p}`);
    return { path: p, text: readFileSync(p, "utf8") };
  }
  const cands = ["script/narration.txt", "script/NARRATION.txt", "GOOGLE-AI-STUDIO-SCRIPT.txt", "narration.txt"];
  for (const c of cands) {
    const p = join(dir, c);
    if (existsSync(p)) return { path: p, text: readFileSync(p, "utf8") };
  }
  return null;
}

const tr = findTranscript();
if (!tr && !forceEst) die(`No transcript found. Write projects/${slug}/script/narration.txt (the exact words spoken),
  or pass --transcript <file>. A word-aligned edit needs the words.`);

/* Strip audio tags and markdown so only spoken words remain. */
export function spokenWords(raw) {
  let t = raw
    .replace(/<[^>]+>/g, " ")          // angle-bracket audio tags
    .replace(/\[[^\]]*\]/g, " ")        // legacy bracket tags
    .replace(/^#{1,6}\s.*$/gm, " ")     // markdown headings
    .replace(/\*\*|__|\*|`/g, "")       // emphasis marks
    .replace(/^\s*[-–—•]\s*/gm, "")
    .replace(/\|/g, " ");
  return t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
}

/* ---- Path A: real ASR --------------------------------------------------- */
function tryAsr(audioRel) {
  if (forceEst) return null;
  const audio = join(dir, audioRel);
  const py = `
import json,sys
try:
    from faster_whisper import WhisperModel
except Exception as e:
    sys.exit(3)
m = WhisperModel("tiny", device="cpu", compute_type="int8")
segs, info = m.transcribe(sys.argv[1], word_timestamps=True, vad_filter=True)
out=[]
for s in segs:
    for w in (s.words or []):
        out.append({"text": w.word.strip(), "start": round(w.start,3), "end": round(w.end,3)})
print(json.dumps(out))
`;
  const r = spawnSync("python3", ["-c", py, audio], { encoding: "utf8", timeout: 1000 * 60 * 10 });
  if (r.status !== 0) {
    const msg = (r.stderr || "").trim().split("\n").slice(-1)[0] || "unknown";
    if (!/faster_whisper/.test(msg)) warn(`ASR error: ${msg.slice(0, 200)}`);
  }
  if (r.status !== 0 && (r.stderr || "").includes("faster_whisper")) {
    const hint = /metadata_errors|unexpected keyword argument/.test(r.stderr || "")
      ? "faster-whisper and PyAV disagree (needs PyAV 13.x): pip install 'av==13.1.0'"
      : "faster-whisper installed but failed — see the error above.";
    warn(hint);
  }
  if (r.status === 0 && r.stdout.trim().startsWith("[")) {
    try {
      const words = JSON.parse(r.stdout).filter((w) => w.text);
      if (words.length > 5) return words;
    } catch {}
  }
  return null;
}

/* ---- Path B: weighted estimation against measured speech --------------- */
const SYL = (w) => {
  const m = w.toLowerCase().replace(/[^a-z\u0D00-\u0D7F]/g, "").match(/[aeiouy\u0D05-\u0D14\u0D3E-\u0D4C]+/g);
  return Math.max(1, m ? m.length : Math.ceil(w.length / 3));
};

function estimate(words) {
  const speech = analysis.speech.filter((s) => s.end - s.start > 0.05);
  const totalSpeech = speech.reduce((a, s) => a + (s.end - s.start), 0);
  const weights = words.map(SYL);
  const totalW = weights.reduce((a, b) => a + b, 0);

  // Punctuation increases the pause a word carries before the next one.
  const out = [];
  let wi = 0;
  const pauseLen = (w) => {
    if (/[.!?…]$/.test(w)) return 0.30;
    if (/[,;:—–]$/.test(w)) return 0.16;
    return 0.035;
  };

  for (const seg of speech) {
    let cursor = seg.start;
    while (wi < words.length && cursor < seg.end) {
      const share = (weights[wi] / totalW) * totalSpeech;
      const dur = Math.max(0.12, share);
      const start = cursor;
      const end = Math.min(seg.end, start + dur);
      out.push({ text: words[wi], start: +start.toFixed(3), end: +end.toFixed(3) });
      cursor = end + Math.min(0.09, pauseLen(words[wi]));
      wi++;
      if (end >= seg.end - 0.02) break;
    }
    if (wi >= words.length) break;
  }
  // Anything left (more words than speech time allows) is clamped to the tail.
  while (wi < words.length) {
    out.push({ text: words[wi], start: +Math.max(0, duration - 0.3).toFixed(3), end: +duration.toFixed(3) });
    wi++;
  }
  // Snap sentence-final words to the start of the next real pause when close.
  for (const w of out) {
    if (!/[.!?…]$/.test(w.text)) continue;
    const p = analysis.pauses.find((p) => Math.abs(p.start - w.end) < 0.45);
    if (p) w.end = +Math.min(p.start, w.end + 0.02).toFixed(3);
  }
  return out;
}

/* ---- Run --------------------------------------------------------------- */
mkdirSync(join(dir, "align"), { recursive: true });
const audioRel = analysis.file;
let words = null;
let source = "estimate";

if (!forceEst) {
  process.stdout.write(`  ${DIM("trying ASR (faster-whisper)...")}\n`);
  words = tryAsr(audioRel);
  if (words) source = "asr:faster-whisper";
  else warn("No ASR available — using transcript-weighted estimation. Install for exact sync:  pip install faster-whisper");
}

/* ASR gets the timing right and the spelling wrong. If we also have the
   script the narrator was given, map ASR timings onto the script's words with
   a sequence alignment: exact audio timing + the copy as written. */
function reconcile(asrWords, transcriptText) {
  const scriptWords = spokenWords(transcriptText);
  if (!scriptWords.length) return asrWords;
  const ratio = Math.abs(scriptWords.length - asrWords.length) / Math.max(scriptWords.length, asrWords.length);
  if (ratio > 0.18) { warn(`ASR heard ${asrWords.length} words, the script has ${scriptWords.length} — too far apart to reconcile. Keeping ASR text.`); return asrWords; }

  const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const a = asrWords.map((w) => norm(w.text));
  const b = scriptWords.map(norm);
  const n = a.length, m = b.length;
  const GAP = -1, MATCH = 2, SUB = -0.6;
  const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 1; i <= n; i++) dp[i][0] = dp[i - 1][0] + GAP;
  for (let j = 1; j <= m; j++) dp[0][j] = dp[0][j - 1] + GAP;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const same = a[i - 1] === b[j - 1];
      const near = !same && (a[i - 1].startsWith(b[j - 1]) || b[j - 1].startsWith(a[i - 1]) ||
        (a[i - 1].length > 3 && b[j - 1].length > 3 && (a[i - 1].slice(0, 3) === b[j - 1].slice(0, 3))));
      const s = same ? MATCH : near ? 0.8 : SUB;
      dp[i][j] = Math.max(dp[i - 1][j - 1] + s, dp[i - 1][j] + GAP, dp[i][j - 1] + GAP);
    }
  }
  const out = [];
  let i = n, j = m;
  while (i > 0 && j > 0) {
    const same = a[i - 1] === b[j - 1];
    const near = !same && (a[i - 1].startsWith(b[j - 1]) || b[j - 1].startsWith(a[i - 1]));
    const s = same ? MATCH : near ? 0.8 : SUB;
    if (Math.abs(dp[i][j] - (dp[i - 1][j - 1] + s)) < 1e-9) {
      out.push({ text: scriptWords[j - 1], start: asrWords[i - 1].start, end: asrWords[i - 1].end });
      i--; j--;
    } else if (dp[i][j] === dp[i - 1][j] + GAP) i--;
    else j--;
  }
  out.reverse();
  if (out.length < asrWords.length * 0.6) { warn("Reconciliation produced too few words. Keeping ASR text."); return asrWords; }
  // Words the script has but ASR did not mark keep the previous word's timing.
  let k = 0;
  while (k < out.length) { if (out[k].end <= out[k].start) out[k].end = out[k].start + 0.12; k++; }
  return out;
}

if (words && tr) words = reconcile(words, tr.text);

if (!words) {
  const raw = tr ? tr.text : "";
  const w = spokenWords(raw);
  if (!w.length) die("Transcript has no spoken words after stripping tags.");
  words = estimate(w);
}

/* Confidence: estimated words get words the runtime can still sync to, but we
   record how they were produced so nobody mistakes an estimate for ASR. */
const payload = {
  source,
  exact: source !== "estimate",
  duration,
  words,
  generatedAt: new Date().toISOString(),
  note: source === "estimate"
    ? "Estimated from script + measured speech regions. Segment boundaries are reliable (snapped to real pauses); word-level timing is approximate."
    : "Real ASR word timestamps.",
};
writeJson(join(dir, "align", "words.json"), payload);

/* Phrase-level segments: readable, timed, and safe to anchor a scene to.
   Split on punctuation, on any real pause (>=0.42s), and on length (<=7s)
   at the largest gap inside the window. This is what a plan anchors to. */
const segs = [];
let buf = [];
const push = () => {
  if (!buf.length) return;
  segs.push({
    id: `seg-${String(segs.length + 1).padStart(2, "0")}`,
    start: +buf[0].start.toFixed(2),
    end: +buf[buf.length - 1].end.toFixed(2),
    text: buf.map((w) => w.text).join(" ").replace(/\s+([,.;:!?])/g, "$1"),
  });
  buf = [];
};
const GAP = 0.42, MAXLEN = 7;
for (let i = 0; i < words.length; i++) {
  const w = words[i];
  const next = words[i + 1];
  buf.push(w);
  const gap = next ? next.start - w.end : 99;
  const ends = /[.!?…]$/.test(w.text);
  const long = buf[buf.length - 1].end - buf[0].start > MAXLEN;
  if (ends && buf.length >= 3) { push(); continue; }
  if (gap >= GAP && buf.length >= 2) { push(); continue; }
  if (long && gap >= 0.18) { push(); continue; }
  if (long && buf.length >= 9) { push(); continue; }
}
push();
writeJson(join(dir, "align", "segments.json"), { segments: segs });

ok(`${source} · ${words.length} words · ${segs.length} sentences · ${duration.toFixed(2)}s`);
console.log(`  ${DIM("align/words.json · align/segments.json")}`);
if (payload.exact) ok("word-level timing is exact — cards can anchor to individual words");
else warn("word-level timing is estimated — anchor scenes to SENTENCES (align/segments.json), not words");
console.log(`
  Next: read align/segments.json, then write the plan and run  npm run preflight -- ${slug}`);
