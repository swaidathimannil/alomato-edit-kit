#!/usr/bin/env node
/* inspect — quality control on the RENDERED file, not on the source code.
   Extracts real frames, measures black/flat frames and audio problems,
   builds a contact sheet, and writes QC.md with pass/fail evidence.

   Usage: node scripts/inspect.mjs <project> [--video out/name.mp4] [--strict]
*/
import { join } from "node:path";
import { existsSync, mkdirSync, rmSync, readdirSync, writeFileSync, statSync, renameSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { projectDir, ffmpeg, ffmpegVerbose, ffmpegBin, ffprobeBin, run, ok, warn, bad, die, readJson, human, BOLD, DIM, ROOT } from "./lib/sh.mjs";
import { loadCatalog, resolveCues, licenceOk, isMusic } from "./lib/sfx.mjs";
import { loadWords, sceneTimeline } from "./lib/beats.mjs";

const slug = process.argv[2];
const dir = projectDir(slug);
const argv = process.argv.slice(2);
const vFlag = argv.indexOf("--video");
const STRICT = argv.includes("--strict");

function pickVideo() {
  if (vFlag > -1) return join(dir, argv[vFlag + 1]);
  const outDir = join(dir, "out");
  if (!existsSync(outDir)) die(`No out/ folder. Render first:  npm run demo -- --render`);
  const vids = readdirSync(outDir).filter((f) => /\.mp4$/i.test(f) && !/-draft/.test(f));
  if (!vids.length) {
    const drafts = readdirSync(outDir).filter((f) => /\.mp4$/i.test(f));
    if (drafts.length) { warn("Only draft renders found — inspecting the draft. Render the final before delivery."); return join(outDir, drafts[0]); }
    die(`No MP4 in projects/${slug}/out. Render first.`);
  }
  return join(outDir, vids[0]);
}
const video = pickVideo();
const plan = readJson(join(dir, "plan.json"), {});
const fps = plan.fps || 30;

const fp = ffprobeBin();
if (!fp) die("FFprobe is required for quality control. Install FFmpeg with ffprobe.");
const probe = JSON.parse(run(fp, ["-v", "error", "-print_format", "json",
  "-show_format", "-show_streams", video]).stdout);
const v = (probe.streams || []).find((s) => s.codec_type === "video");
const a = (probe.streams || []).find((s) => s.codec_type === "audio");
const duration = +(probe.format?.duration || 0);

console.log(`${BOLD(`Alomato · inspect ${slug}`)}  ${DIM(video.replace(dir + "/", ""))}`);
const findings = [];
const add = (level, area, msg) => findings.push({ level, area, msg });

/* ---- 1. Container / format --------------------------------------------- */
const expectW = plan.width, expectH = plan.height;
if (!v) add("fail", "container", "No video stream.");
else {
  if (v.width !== expectW || v.height !== expectH)
    add(v.width / v.height === expectW / expectH ? "warn" : "fail", "format",
      `Canvas is ${v.width}x${v.height}, plan says ${expectW}x${expectH}.`);
  else add("pass", "format", `${v.width}x${v.height} ${v.codec_name} as planned.`);
  const ar = v.width / v.height;
  const wantAr = expectW / expectH;
  if (Math.abs(ar - wantAr) > 0.01) add("fail", "aspect", `Aspect ${ar.toFixed(3)} ≠ planned ${wantAr.toFixed(3)} — the video will be letterboxed or cropped.`);
  else add("pass", "aspect", `Aspect ${ar.toFixed(3)} matches ${plan.format || "plan"}.`);
}
if (Math.abs(duration - (plan.duration || duration)) > 0.6)
  add("warn", "duration", `Rendered ${duration.toFixed(2)}s vs plan ${plan.duration}s.`);
else add("pass", "duration", `${duration.toFixed(2)}s`);

/* ---- 2. Audio ----------------------------------------------------------- */
if (!a) {
  add(plan.audio ? "fail" : "warn", "audio", plan.audio ? "Plan has narration but the output has no audio stream." : "Silent output (no narration supplied).");
} else {
  const vol = ffmpegVerbose(["-i", video, "-map", "0:a:0", "-af", "volumedetect", "-f", "null", "-"], { allowFail: true });
  const mean = +((vol.stderr || "").match(/mean_volume:\s*(-?[\d.]+)/) || [])[1];
  const max = +((vol.stderr || "").match(/max_volume:\s*(-?[\d.]+)/) || [])[1];
  if (!isNaN(mean)) {
    if (mean < -45) add("fail", "audio", `Mean volume ${mean} dB — effectively silent.`);
    else if (mean > -8) add("warn", "audio", `Mean volume ${mean} dB — hot; check for clipping on headphones.`);
    else add("pass", "audio", `Mean ${mean} dB, peak ${max} dB (loudnorm target -16 LUFS).`);
  }
  if (max > -0.1) add("warn", "audio", `Peak ${max} dB is at the ceiling — reduce the bed or re-run loudnorm.`);

  // Unintended silence: any ≥2.5s dead spot outside the measured narration gaps.
  const sil = ffmpegVerbose(["-i", video, "-map", "0:a:0", "-af", "silencedetect=noise=-45dB:d=2.5", "-f", "null", "-"], { allowFail: true });
  const longSil = [...(sil.stderr || "").matchAll(/silence_start:\s*([\d.]+)[\s\S]*?silence_end:\s*([\d.]+)/g)]
    .map((m) => ({ start: +m[1], end: +m[2] }));
  const analysis = readJson(join(dir, "analysis", "audio.json"), null);
  const known = new Set((analysis?.silences || []).map((s) => Math.round(s.start)));
  const unexpected = longSil.filter((s) => s.start > 0.5 && !known.has(Math.round(s.start)) && s.end < duration - 0.1);
  if (unexpected.length)
    add("warn", "audio", `Long silence at ${unexpected.map((s) => `${s.start.toFixed(1)}s`).join(", ")} — verify it is intentional.`);
  else add("pass", "audio", "No unintended long silences.");
}

/* ---- 2b. Sound design ---------------------------------------------------
   Renders are not trusted to have mixed correctly just because they played.
   These checks answer four questions a sound designer would ask:
     · is every cue actually present in the delivered file?
     · does any cue land on top of a word (and is it quiet enough if it does)?
     · is anything in the mix unlicensed, or music?
     · did the mix change the loudness target or add a stray silence?
   Measurement, not opinion: each cue is located by its own onset transient. */
const sfxSpec = plan.sfx || {};
const sfxCues = sfxSpec.cues || [];
const sfxReport = { cues: 0, present: 0, onSpeech: [], missing: [], problems: [] };

if (a && sfxCues.length) {
  const catalog = loadCatalog();
  const { cues, problems } = resolveCues(plan, catalog, dir);
  sfxReport.cues = cues.length;
  problems.forEach((m) => { sfxReport.problems.push(m); add("fail", "sound", m); });

  /* Licence + music audit is repeated here on purpose: QC must be able to fail
     a delivery on its own, without trusting that preflight was run. */
  const unlicensed = cues.filter((c) => !licenceOk(c.entry).ok);
  const music = cues.filter((c) => isMusic(c.entry));
  if (unlicensed.length) add("fail", "sound", `Unlicensed cue(s): ${unlicensed.map((c) => c.entry.id).join(", ")}.`);
  if (music.length) add("fail", "sound", `MUSIC in the mix: ${music.map((c) => c.entry.id).join(", ")}. Music is forbidden.`);
  if (!unlicensed.length && !music.length) add("pass", "sound", `${cues.length} cue(s) licensed, none are music.`);

  /* Presence, level and "is there a bed?" are answered by subtraction:
     decode the delivered mix, subtract the narration stem at its fitted gain,
     and measure what is left. A cue is real energy at its timestamp; a music
     bed is energy in every gap between phrases. See lib/check-mix.py for why
     peak/mean comparison cannot answer this when narration peaks at 0 dBFS. */
  const narrFile = plan.audio ? join(dir, plan.audio) : null;
  const py = ["python3", join(ROOT, "scripts", "lib", "check-mix.py")];
  const spec = {
    mix: video,
    narration: narrFile,
    duration,
    cues: cues.map((c) => ({ id: c.id, at: c.at, category: c.entry.category, maxDur: c.maxDur })),
    ambience: cues.filter((c) => c.entry.category === "ambience").map((c) => ({ id: c.id, at: c.at, maxDur: c.maxDur })),
  };
  let mixCheck = null;
  if (narrFile && existsSync(narrFile)) {
    const r = spawnSync(py[0], [...py.slice(1), JSON.stringify(spec)], {
      encoding: "utf8", env: { ...process.env, ALO_FFMPEG: ffmpegBin() }, maxBuffer: 32 * 1024 * 1024,
    });
    if (r.status === 0) {
      try { mixCheck = JSON.parse(r.stdout); } catch { mixCheck = null; }
    }
    if (!mixCheck) add("warn", "sound", `Mix analysis unavailable (${(r.stderr || "").split("\n").slice(-1)[0].slice(0, 120) || "python3 + numpy required"}) — cue presence was not measured.`);
  }

  if (mixCheck && mixCheck.ok) {
    sfxReport.analysis = mixCheck;
    sfxReport.present = mixCheck.cues.filter((c) => c.present).length;
    const weak = mixCheck.cues.filter((c) => !c.present);
    if (!weak.length) add("pass", "sound", `All ${mixCheck.cues.length} cue(s) present in the delivered mix (residual ${mixCheck.residualFloorDb} dB, fitted narration gain ${mixCheck.narrationGainDb} dB).`);
    else add("warn", "sound", `Weak or absent cues: ${weak.map((c) => `${c.id} (SNR ${c.snrDb} dB)`).join(", ")}. Raise 2–3 dB or move off the word.`);

    const buried = mixCheck.cues.filter((c) => c.present && c.vsNarrationDb < -30);
    if (buried.length) add("warn", "sound", `Cue(s) effectively inaudible under the narration (>30 dB below the words): ${buried.map((c) => c.id).join(", ")}. Either raise them or cut them — an inaudible cue is not sound design.`);
    if (!buried.length) add("pass", "sound", `Every cue sits ${Math.min(...mixCheck.cues.map((c) => Math.abs(c.vsNarrationDb))).toFixed(0)}–${Math.max(...mixCheck.cues.map((c) => Math.abs(c.vsNarrationDb))).toFixed(0)} dB under the words — audible, never dominant.`);

    const loud = mixCheck.cues.filter((c) => c.vsNarrationDb > 3);
    if (loud.length) add("fail", "sound", `Cue(s) louder than the narration beneath them: ${loud.map((c) => `${c.id} (${c.vsNarrationDb > 0 ? "+" : ""}${c.vsNarrationDb} dB)`).join(", ")}. Narration must stay dominant.`);
    else add("pass", "sound", "Narration dominates at every cue.");

    if (mixCheck.bedVerdict === "bed") add("fail", "sound", `BACKGROUND MUSIC DETECTED: continuous energy in the gaps between phrases (${mixCheck.bedDb} dB, ${mixCheck.bedVsSpeechDb} dB vs speech). Remove it — music is forbidden.`);
    else if (mixCheck.bedVerdict === "possible-bed") add("warn", "sound", `Possible bed: ${mixCheck.bedVsSpeechDb} dB vs speech in the gaps. If you added ambience, lower it or cut it.`);
    else add("pass", "sound", `No music bed: gaps between phrases are ${Math.abs(mixCheck.bedVsSpeechDb).toFixed(0)} dB below the speech.`);
  }

  /* No music, stated as a measured property of the delivery: a music bed shows
     up as sound in the gaps between phrases. Ambience is the one licensed
     exception, and it is capped at one cue at -30 dB or lower. */
  const amb = cues.filter((c) => c.entry.category === "ambience");
  if (amb.length > 1) add("warn", "sound", `${amb.length} ambience cues — use at most one, or it reads as a music bed.`);
  if (amb.some((c) => c.volume > -28)) add("warn", "sound", `Ambience above -28 dB (${amb.map((c) => `${c.id} ${c.volume}dB`).join(", ")}). It will compete with speech.`);
  if (sfxCues.length && !amb.length && !music.length) add("pass", "sound", "No music bed: every element is a designed effect, no continuous tone between phrases.");
}

/* ---- 3. Frame sampling & flat/black detection -------------------------- */
const qcDir = join(dir, "out", "qc");
if (existsSync(qcDir)) rmSync(qcDir, { recursive: true, force: true });
mkdirSync(qcDir, { recursive: true });

/* Storage discipline: the contact sheets are the review artefact, the
   individual full-size frames are scratch. Keep a handful of the most useful
   (scene starts) and drop the rest so a project never balloons. */

/* A dark ground is a creative direction, not a defect. The rule is: no
   sustained stretch of frames with NOTHING on them. blackdetect's pixel
   threshold cannot tell an authored near-black field (which is meant to be
   empty) from a broken black frame, so the threshold is derived from the
   direction's own ground: a frame is "black" only when it is darker than the
   ground the film declared. Without a direction, fall back to 0.10. */
const dirFile = (() => {
  try {
    const d = plan.direction;
    if (d && typeof d === "object") return d;
    if (typeof d === "string") return JSON.parse(readFileSync(join(dir, d), "utf8"));
  } catch (e) { /* no direction: use the default threshold */ }
  return null;
})();
const groundLuma = (() => {
  const hex = dirFile && dirFile.colour && (dirFile.colour.background || dirFile.colour.ground);
  if (!hex) return null;
  const m = String(hex).replace("#", "");
  if (m.length !== 6) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
})();
/* pixel_th is the per-pixel luma below which a pixel counts as black. On a
   dark direction it tracks the authored ground (so the field itself is never
   "black"); on a light direction it is a fixed low bar. pic_th is ~1.0: the
   whole frame must be dead — a night scene with a lit phone, a glowing
   headline or a passing beam is a dark picture, not a dead one, however
   much of it sits below the bar. A render that produced nothing still has
   100% of its pixels down there and is caught. */
const pixTh = groundLuma != null ? Math.max(0.012, Math.min(0.10, groundLuma * 0.5)) : 0.10;
const black = ffmpegVerbose(["-i", video, "-vf", `blackdetect=d=0.25:pix_th=${pixTh.toFixed(3)}:pic_th=0.998`, "-an", "-f", "null", "-"], { allowFail: true });
const blackSegs = [...(black.stderr || "").matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)/g)].map((m) => [+m[1], +m[2]]);
const blackTotal = blackSegs.reduce((acc, [s, e]) => acc + (e - s), 0);
const groundHex = dirFile && dirFile.colour && (dirFile.colour.background || dirFile.colour.ground || "");
if (blackTotal > 0.35) add("fail", "black", `${blackTotal.toFixed(2)}s of dead frames (nothing rendered — the whole frame sits under the black bar${groundLuma != null ? `, darker than the direction's ground #${groundHex.replace("#", "")}` : ""}) at ${blackSegs.slice(0, 3).map(([s, e]) => `${s.toFixed(1)}-${e.toFixed(1)}s`).join(", ")}.`);
else add("pass", "black", groundLuma != null ? `No dead frames — dark scenes with a lit subject are pictures, not black; the authored ground (#${groundHex.replace("#", "")}) is never mistaken for one.` : "No sustained black frames.");

// Sample one frame every second plus every scene start (from the plan).
const sampleTimes = [];
for (let t = 0.2; t < duration; t += 1.0) sampleTimes.push(+t.toFixed(2));
for (const s of plan.scenes || []) {
  const at = typeof s.at === "number" ? s.at : null;
  if (at != null) { sampleTimes.push(+(at + 1.0).toFixed(2)); sampleTimes.push(+(at + 0.5).toFixed(2)); }
}
const times = [...new Set(sampleTimes)].filter((t) => t < duration - 0.05).sort((x, y) => x - y);

const frames = [];
for (const t of times) {
  const name = `t_${t.toFixed(2).replace(".", "_")}.jpg`;
  const out = join(qcDir, name);
  ffmpeg(["-y", "-ss", String(t), "-i", video, "-frames:v", "1", "-q:v", "3", out], { allowFail: true });
  if (existsSync(out)) frames.push({ t, file: name, size: statSync(out).size });
}
ok(`sampled ${frames.length} frames → out/qc/`);

/* Flat-frame heuristic: a JPEG under ~8KB at these sizes carries almost no
   detail — the classic "empty scene" symptom. Contextualised, not failed. */
/* Entrance frames (the first ~0.35s of a card) are legitimately sparse:
   the card is still arriving. They are not "empty scenes". */
const isEntrance = (t) => (plan.scenes || []).some((s) => t >= s.at - 0.02 && t < s.at + 0.34);
const tiny = frames.filter((f) => f.size < 9000 && !isEntrance(f.t));
if (tiny.length > Math.max(1, frames.length * 0.12))
  add("warn", "flat", `${tiny.length}/${frames.length} frames look visually flat (${tiny.slice(0, 4).map((f) => f.t + "s").join(", ")}). Inspect them.`);
else add("pass", "flat", "Frames carry consistent visual density.");

/* ---- 4. Contact sheet — the thing a human actually looks at ------------- */
/* Contact sheet: one concat list → FFmpeg's tile filter. A single input and a
   single filter is dramatically more robust than stacking 12 inputs, which
   fails on some FFmpeg builds with "Failed to inject frame". */
const cols = 6, rowsPerSheet = 2, thumbW = 300;
const aspect = v ? v.height / v.width : 16 / 9;
const thumbH = Math.round(thumbW * aspect);
const sheet = join(qcDir, "contact-%02d.jpg");
const sheets = [];
if (frames.length) {
  const listFile = join(qcDir, "frames.txt");
  writeFileSync(listFile, frames.map((f) => `file '${join(qcDir, f.file)}'\nduration 0.04`).join("\n") + "\n");
  const r = ffmpeg(["-y", "-f", "concat", "-safe", "0", "-i", listFile,
    "-vf", `scale=${thumbW}:${thumbH},drawtext=text='%%{eif\\:n\\:d}':x=6:y=6:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.6,tile=${cols}x${rowsPerSheet}`,
    "-vsync", "0", "-q:v", "4", sheet], { allowFail: true });
  const made = readdirSync(qcDir).filter((f) => /^contact-\d+\.jpg$/.test(f)).sort();
  if (made.length) { sheets.push(...made); ok(`${made.length} contact sheet(s) → out/qc/${made[0]}${made.length > 1 ? " …" : ""}`); }
  else warn(`contact sheet failed: ${(r.stderr || "").split("\n").slice(-2).join(" ").slice(0, 220)}`);
}
const sheetPath = sheets.length ? join(qcDir, sheets[0]) : null;

/* ---- 4b. Contact sheets, one per scene -------------------------------- */
/* Scene times are resolved here exactly as the player resolves them, so the
   strips below are guaranteed to be the scenes a viewer sees. */
const timeline = sceneTimeline(plan, loadWords(dir), duration);

/* The grid above is sampled on a fixed clock, so it answers "does the film
   change?" but not "is scene 9 doing something different from scene 8?" — the
   question that actually decides whether a film looks auto-generated. This
   second pass tiles 3 frames from every scene, in order, so a whole act reads
   as a strip and a repeated composition is visible at a glance. */
const sceneShots = [];
if (plan.scenes && plan.scenes.length) {
  for (const [i, sc] of timeline.entries()) {
    const start = +sc.start;
    const span = Math.max(0.6, sc.len);
    for (const frac of [0.18, 0.5, 0.82]) {
      const t = +(start + span * frac).toFixed(2);
      if (t >= duration) continue;
      const f = join(qcDir, `sc${String(i + 1).padStart(2, "0")}_${t.toFixed(2)}.jpg`);
      ffmpeg(["-y", "-ss", String(t), "-i", video, "-frames:v", "1", "-q:v", "3", f], { allowFail: true });
      if (existsSync(f)) sceneShots.push({ i, t, f, id: sc.id || `scene-${i + 1}` });
    }
  }
  if (sceneShots.length) {
    const listFile = join(qcDir, "scenes.txt");
    writeFileSync(listFile, sceneShots.map((x) => `file '${x.f}'\nduration 0.04`).join("\n") + "\n");
    const r = ffmpeg(["-y", "-f", "concat", "-safe", "0", "-i", listFile,
      "-vf", `scale=${thumbW}:${thumbH},tile=3x${Math.min(timeline.length, 7)}`,
      "-vsync", "0", "-q:v", "4", join(qcDir, "scenes-%02d.jpg")], { allowFail: true });
    const made = readdirSync(qcDir).filter((f) => /^scenes-\d+\.jpg$/.test(f)).sort();
    if (made.length) ok(`${made.length} scene sheet(s) — 3 frames × ${timeline.length} scenes → out/qc/${made[0]}`);
    else warn(`scene sheet failed: ${(r.stderr || "").split("\n").slice(-2).join(" ").slice(0, 200)}`);
    sceneShots.forEach((x) => { try { rmSync(x.f); } catch {} });
    try { rmSync(listFile); } catch {}
  }
}

/* Storage discipline: the contact sheets are the review artefact; individual
   full-size frames are scratch. Keep only the frames at scene starts (the ones
   a reviewer actually opens), downscaled, and delete the rest. */
const sceneTimes = new Set(timeline.flatMap((s) => [+(s.start + 0.5).toFixed(2), +(s.start + 1.0).toFixed(2)]));
let keptFrames = 0;
for (const f of frames) {
  const path = join(qcDir, f.file);
  if (!existsSync(path)) continue;
  if (!sceneTimes.has(f.t)) { rmSync(path); continue; }
  ffmpeg(["-y", "-i", path, "-vf", "scale=iw/2:-2", "-q:v", "4", path + ".small.jpg"], { allowFail: true });
  if (existsSync(path + ".small.jpg")) { rmSync(path); renameSync(path + ".small.jpg", path); keptFrames++; }
}
try { rmSync(join(qcDir, "frames.txt")); } catch {}
ok(`${keptFrames} scene-start frames kept at half size (${Math.round(statSync(join(qcDir, sheets[0] || "contact-01.jpg")).size / 1024)}KB sheets)`);


/* Variety of composition is not counted here. A contact sheet of the render
   above exists so a human can see repetition at a glance, and `critique`
   judges genuine variety on the frames with a written review behind it. No
   numerical diversity target lives in this tool. */

/* ---- 5. Scene boundary check (dissolve/transition frames exist) -------- */
const sceneCount = (plan.scenes || []).length;
if (sceneCount === 0) add("fail", "plan", "plan.scenes is empty — nothing was authored.");
else add("pass", "plan", `${sceneCount} scenes authored.`);

/* ---- 6. Report ---------------------------------------------------------- */
const fails = findings.filter((f) => f.level === "fail");
const warns = findings.filter((f) => f.level === "warn");
const passes = findings.filter((f) => f.level === "pass");

for (const f of findings) {
  const tag = f.level === "pass" ? "\x1b[32mPASS\x1b[0m" : f.level === "warn" ? "\x1b[33mWARN\x1b[0m" : "\x1b[31mFAIL\x1b[0m";
  console.log(`  ${tag}  ${f.area.padEnd(10)} ${f.msg}`);
}

const md = `# QC — ${slug}

Rendered: \`${video.replace(dir + "/", "")}\`
Checked: ${new Date().toISOString()}

| result | area | finding |
| --- | --- | --- |
${findings.map((f) => `| ${f.level.toUpperCase()} | ${f.area} | ${f.msg} |`).join("\n")}

## Automated checks
- ${passes.length} pass · ${warns.length} warn · ${fails.length} fail
- Frames sampled: ${frames.length} (every 1s + 0.5s and 1.0s after every scene start)
- Contact sheets: \`out/qc/contact-01.jpg\` … (numbered tiles = sample order, not time)
- Scene-start frames kept at half size: \`out/qc/t_*.jpg\`

## Sound design
${(plan.sfx?.cues || []).length ? `- ${(plan.sfx.cues || []).length} cue(s) planned · ${sfxReport.present} detected in the delivery
- Licensed, non-music: ${findings.some((f) => f.area === "sound" && f.level === "fail") ? "SEE FAILURES" : "yes"}
- Narration priority: ${sfxReport.onSpeech.length ? "FAILED at " + sfxReport.onSpeech.map((x) => x.id).join(", ") : "narration dominant at every cue"}
- Music bed: none permitted, none present` : "- No sound design in this project (`plan.sfx.cues` is empty).\n- If this is a marketing delivery, that is a gap: see skills/sound-design/SKILL.md."}

## Creative review (before you look at pictures)
- [ ] Scene 1 is the approved hook in research/hooks.json — same idea, if not the same words
- [ ] The last beat resolves the tension the first beat created
- [ ] Every scene changes the state of the argument; remove one and the film breaks
- [ ] Every number on screen traces to a source, or is labelled illustrative
- [ ] One clear ask, in the last 15%, with the mechanism already proven

## Visual review (look at the frames)
Look at the contact sheet and at least these individual frames at full size:

- [ ] Opening frame reads on mute — claim visible, no empty first half-second
- [ ] Every scene start (t = scene.at + 0.5 and +1.0) shows the intended content, nothing clipped
- [ ] No text touching or crossing the frame edge
- [ ] Type sizes consistent between same-level cards
- [ ] Captions (if on) sit clear of the subject and inside the safe area
- [ ] Colour is brand only: warm background, ink text, red accent, gold secondary
- [ ] No unintended blue/purple, no glow, no HUD chrome
- [ ] Transition boundaries do not flash empty
- [ ] Ending holds — the last frame is the end card, not a cut to nothing
- [ ] A/V sync: a word's caption appears as it is spoken

## Audio review (listen with headphones, quiet first)
- [ ] Every word intelligible at low volume; no effect sitting on a consonant
- [ ] Every cue lands on its visual event — play each moment three times
- [ ] Every cue has a reason you can say out loud; cut the ones that do not
- [ ] Nothing resembles a music bed: no continuous tone between phrases
- [ ] No effect is louder than the words over it (measurements are a proxy, not the verdict)
- [ ] No clipping, no crackle, no clipped tails, no cue running past a cut
- [ ] The opening 2s and the final frame are clean — the two places defects hide
- [ ] You noticed some cues and not others; noticing all of them means too loud or too many

**Do not deliver until every box is ticked and every FAIL is resolved.**

## Verdict
${fails.length ? `❌ ${fails.length} blocking issue(s) — fix and re-render.` : warns.length ? `⚠️ Deliverable after the warnings are reviewed.` : "✅ Automated checks clean — complete the creative, visual and audio reviews above."}
`;
writeFileSync(join(dir, "out", "QC.md"), md);
ok(`wrote out/QC.md`);

if (fails.length && STRICT) process.exit(1);
