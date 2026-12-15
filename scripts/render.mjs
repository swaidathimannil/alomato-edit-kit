#!/usr/bin/env node
/* render — build the real frames, then encode a real video.
   Pipeline: static server → headless Chromium → per-frame seek + capture
             → FFmpeg encode → audio mux → FFprobe verification.

   Usage: node scripts/render.mjs <project> [--draft] [--from-frame N] [--to-frame N]
                                   [--scale 1] [--keep-frames] [--no-audio] [--out name]
   --draft  : 720-tall, 24fps, crf 26 — fast structural check (never the delivery)
   --scale  : 0.5 halves the canvas for speed (draft geometry check)
*/
import { createServer } from "node:http";
import { join, extname, resolve, dirname } from "node:path";
import { existsSync, createReadStream, statSync, mkdirSync, rmSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ROOT, readJson, writeJson, projectDir, ffmpeg, ffprobeBin, run, ok, warn, bad, die,
  human, BOLD, DIM, dirSize } from "./lib/sh.mjs";
import { buildMix, measureAudio } from "./lib/mix.mjs";
import { resolveCues, loadCatalog } from "./lib/sfx.mjs";

const slug = process.argv[2];
const dir = projectDir(slug);
const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f, d) => { const i = argv.indexOf(f); return i > -1 ? argv[i + 1] : d; };

const DRAFT = has("--draft");
const SCALE = parseFloat(val("--scale", DRAFT ? "0.66" : "1"));
const KEEP = has("--keep-frames");
const NO_AUDIO = has("--no-audio");
const NO_SFX = has("--no-sfx");       // narration only, ignore plan.sfx (diagnostic)
const MIX_ONLY = has("--mix-only");   // rebuild the audio bed, skip frame capture

const planPath = join(dir, "plan.json");
if (!existsSync(planPath)) die(`No plan.json in projects/${slug}. Run  npm run new -- ${slug}  or write the plan.`);
const plan = readJson(planPath);
const fps = DRAFT ? 24 : (plan.fps || 30);
/* The composition is ALWAYS laid out at its true logical size (1920x1080 etc).
   --scale only shrinks the encoded output, never the layout: scaling the
   viewport changes the relationship between the type scale and the frame and
   silently breaks every layout the cards were designed for. */
const LW = plan.width || 1080;
const LH = plan.height || 1920;
/* H.264 requires even dimensions on both axes. Rounding a scaled size can land
   on an odd number (1080 * 0.66 = 713), and refusing to render because of one
   pixel is a worse outcome than nudging it — so the encoder's requirement is
   met here rather than handed to the user as homework. The layout is unaffected:
   capture happens at logical size, only the encode is scaled. */
const even = (n) => { const r = Math.round(n); return r % 2 ? r + 1 : r; };
const W = even(LW * SCALE);
const H = even(LH * SCALE);

const audioRel = plan.audio;
const audioAbs = audioRel ? join(dir, audioRel) : null;
const audioExists = audioAbs && existsSync(audioAbs);

/* Duration: audio is the authority. */
let duration = plan.duration;
if (audioExists) {
  const fp = ffprobeBin();
  if (fp) {
    const r = run(fp, ["-v", "error", "-print_format", "json", "-show_format", audioAbs], { allowFail: true });
    if (r.status === 0) {
      const d = +(JSON.parse(r.stdout).format?.duration || 0);
      if (d > 0) {
        if (Math.abs(d - duration) > 0.25) warn(`plan.duration ${duration}s ≠ audio ${d.toFixed(2)}s — using audio.`);
        duration = d;
      }
    }
  }
}
duration = +duration.toFixed(3);
if (!(duration > 0)) die("plan.duration must be > 0 (or supply audio).");
const totalFrames = Math.ceil(duration * fps);
const fromFrame = Math.max(0, parseInt(val("--from-frame", "0"), 10));
const toFrame = Math.min(totalFrames, parseInt(val("--to-frame", String(totalFrames)), 10));

/* ---- The two-phase boundary ---------------------------------------------
   A marketing film timed to invented audio is the most expensive mistake this
   system can make: the whole timeline is wrong and every scene has to be
   rebuilt. So a delivery render refuses to start in Phase 1.

   Gallery stills and draft renders are explicitly exempt — they are how a card
   is inspected before a voice exists, and blocking them would make the kit
   unusable during creative development. The exemption must be requested:
   `--no-audio` or `--draft` says "I know there is no voice yet". */
const { requirePhase2 } = await import("./lib/phase.mjs");
const isDelivery = !NO_AUDIO && !has("--draft") && !has("--still") && !MIX_ONLY;
if (isDelivery) {
  const refusal = requirePhase2(dir, plan, { what: "the render" });
  if (refusal) {
    die(`${refusal}

  If you are deliberately inspecting a card before the voice exists, say so:
    node scripts/render.mjs ${slug} --no-audio     (silent, for inspection only)
`);
  }
}

if (!audioExists && !NO_AUDIO) {
  warn(`plan.audio is ${audioRel ? `missing (${audioRel})` : "not set"} — rendering silent. Fine for the gallery/tests; not for delivery.`);
}

/* ---- Sound design -------------------------------------------------------
   The mix is built BEFORE any frame is captured. Every cue is validated
   (known id, licence cleared, no music) up front, so a broken cue list costs
   two seconds instead of a two-minute render. */
const sfxSpec = plan.sfx || {};
const cueCount = (sfxSpec.cues || []).length;
let mixReport = null;
const mixFile = join(dir, "out", "mix.wav");
if (audioExists && cueCount && !NO_SFX) {
  const { problems } = resolveCues(plan, loadCatalog(), dir);
  if (problems.length) die(`Sound design is not ready:\n  · ${problems.join("\n  · ")}\n  Fix these, or render narration-only with --no-sfx.`);
}

if (audioExists && !NO_AUDIO) {
  if (cueCount && !NO_SFX) {
    try {
      mixReport = buildMix({ dir, plan, duration, outFile: mixFile, narrationRel: audioRel, ducking: sfxSpec.ducking !== false });
      const m = measureAudio(mixFile);
      console.log(`${BOLD("mix")}  ${DIM(`${mixReport.cues} cue(s): ${Object.entries(mixReport.byCategory).map(([k, v]) => `${k}×${v}`).join(" · ")}${mixReport.ducking ? " · ducked" : ""}`)}`);
      mixReport.measure = m;
    } catch (e) {
      die(e.message);
    }
  } else if (cueCount && NO_SFX) {
    warn(`--no-sfx: ignoring ${cueCount} cue(s). Narration only — not a delivery mix.`);
  }
}

/* --mix-only: rebuild and keep the audio bed, then stop. Used when only a cue
   moved — a 3-second fix instead of a 2-minute re-render. */
if (MIX_ONLY) {
  if (!mixReport) die("--mix-only needs narration and cues (plan.sfx.cues). Nothing to mix.");
  const keep = join(dir, "out", "mix.wav");
  if (!existsSync(keep)) die("mix.wav was not produced.");
  ok(`mix written → out/mix.wav (${human(statSync(keep).size)}) — mux it with: npm run render -- ${slug}`);
  process.exit(0);
}

const framesDir = join(dir, "out", "frames");
if (existsSync(framesDir) && !has("--resume")) rmSync(framesDir, { recursive: true, force: true });
mkdirSync(framesDir, { recursive: true });
mkdirSync(join(dir, "out"), { recursive: true });

console.log(`${BOLD(`Alomato · render ${slug}`)}  ${DIM(`${LW}x${LH} → ${W}x${H} · ${fps}fps · ${duration}s · ${toFrame - fromFrame} frames${DRAFT ? " · DRAFT" : ""}`)}`);

/* ---- 1. Static server --------------------------------------------------- */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".woff": "font/woff", ".mp4": "video/mp4", ".webm": "video/webm",
  ".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".txt": "text/plain; charset=utf-8" };

/* Optional files a project may legitimately not have. Their absence is not an
 * error, so it must not read like one in the render log. */
const OPTIONAL_404 = [/\/align\/words\.json$/, /\/align\/segments\.json$/];

const server = createServer((req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const p = decodeURIComponent(url.pathname);
    const file = resolve(ROOT, "." + p);
    if (!file.startsWith(ROOT) || !existsSync(file) || statSync(file).isDirectory()) {
      if (!OPTIONAL_404.some((re) => re.test(p))) console.error("404:", p);
      res.writeHead(404).end("not found"); return;
    }
    const size = statSync(file).size;
    const type = MIME[extname(file).toLowerCase()] || "application/octet-stream";
    const range = req.headers.range;
    if (range) {
      const m = range.match(/bytes=(\d*)-(\d*)/);
      const start = m[1] ? parseInt(m[1], 10) : 0;
      const end = m[2] ? parseInt(m[2], 10) : size - 1;
      res.writeHead(206, { "content-type": type, "accept-ranges": "bytes",
        "content-range": `bytes ${start}-${end}/${size}`, "content-length": end - start + 1 });
      createReadStream(file, { start, end }).pipe(res); return;
    }
    res.writeHead(200, { "content-type": type, "content-length": size, "accept-ranges": "bytes" });
    createReadStream(file).pipe(res);
  } catch (e) {
    res.writeHead(500).end(String(e.message));
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

/* ---- 2. Browser -------------------------------------------------------- */
let chromium;
try { ({ chromium } = await import("playwright")); }
catch { die("Playwright missing. Run: npm install"); }
let browser;
try {
  browser = await chromium.launch({
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none",
      "--disable-lcd-text", "--force-color-profile=srgb", "--hide-scrollbars"],
  });
} catch (e) {
  die(`Chromium failed to launch: ${e.message.split("\n")[0]}
  Fix: npx playwright install chromium`);
}

const page = await browser.newPage({ viewport: { width: LW, height: LH }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => {
  if (m.type() !== "error") return;
  // A 404 for an optional file (alignment, when a project has no audio) is
  // reported by the browser as a console error with no URL. The server already
  // decided whether the missing path mattered; do not double-report it.
  if (/Failed to load resource.*404/.test(m.text())) return;
  errors.push(`console: ${m.text()}`);
});

const url = `http://127.0.0.1:${port}/engine/player.html?project=${slug}&render=1`;
await page.goto(url, { waitUntil: "load", timeout: 60000 });
try {
  await page.waitForFunction(() => document.body.dataset.ready === "1" || document.body.dataset.error, { timeout: 180000 });
} catch (e) {
  const stage = await page.evaluate(() => window.__aloStage || "unknown").catch(() => "unknown");
  const scenes = await page.evaluate(() => document.querySelectorAll(".alo-scene").length).catch(() => -1);
  await browser.close(); server.close();
  die(`Composition did not finish mounting after 180s (stage: ${stage}, scenes built: ${scenes}).`);
}
const err = await page.evaluate(() => document.body.dataset.error || null);
if (err) { await browser.close(); server.close(); die(`Composition failed to mount: ${err}`); }

const meta = await page.evaluate(() => ({ duration: window.__alo.duration, scenes: window.__alo.scenes.length }));
ok(`composition mounted: ${meta.scenes} scenes · ${meta.duration}s runtime`);

/* Freeze the preview bar out of captures (it is never in the render page anyway). */
await page.evaluate(() => {
  const s = document.createElement("style");
  s.textContent = ".alo-preview-bar{display:none!important}";
  document.head.appendChild(s);
});

/* ---- 3. Type geometry ----------------------------------------------------
   Whether the words sit inside the safe area is a DOM question with an exact
   answer, and asking it here — before capture, once per scene at its settled
   time — costs a few milliseconds. Inferring it later from pixel contrast in a
   photograph cannot work: a window frame and a headline are both high-contrast
   edges in the image, and a gate that confuses them either cries wolf or lets
   real clipping through.

   The result is written next to the frames so the reviewer reads measurements,
   not guesses. */
const textGeometry = await (async () => {
  const scenes = await page.evaluate(() => (window.__alo.scenes || []).map((s) => ({
    id: s.id, at: s.start != null ? s.start : (s.at || 0), duration: s.len || s.duration || 2,
  })));
  const out = [];
  for (const sc of scenes) {
    await page.evaluate((t) => window.__alo.seek(t), Math.min(sc.at + sc.duration * 0.7, duration - 0.05));
    const m = await page.evaluate(() => {
      const vw = window.innerWidth, vh = window.innerHeight;
      const sx = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--alo-safe-x")) || 0;
      const sy = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--alo-safe-y")) || 0;
      const boxes = [];
      document.querySelectorAll(".alo-scene[data-active], .alo-scene:not([style*='display: none'])").forEach(() => {});
      const live = [...document.querySelectorAll("*")].filter((el) => {
        if (!el.textContent || !el.textContent.trim()) return false;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.05) return false;
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) return false;
        if (r.bottom < -10 || r.top > vh + 10) return false;
        /* Only elements that OWN text — a direct child text node. A container
           like body or .alo-scene has textContent too, and its box is the whole
           frame; counting it reports 136px of "clipping" on every scene and
           makes the measurement worthless. */
        return [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
      });
      for (const el of live) {
        /* Blur is a *rendering* effect, not geometry. Measuring the rect with a
           blur filter applied reports a box tens of pixels larger than the
           layout the card authored, and every mid-entrance element then reads
           as clipping the safe margin. Measure the layout box, then restore. */
        const f = el.style.filter;
        if (f) el.style.filter = "none";
        const r = el.getBoundingClientRect();
        if (f) el.style.filter = f;
        boxes.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      }
      if (!boxes.length) return null;
      const worst = {
        left: Math.max(0, ...boxes.map((b) => sx - b.left)),
        right: Math.max(0, ...boxes.map((b) => b.right - (vw - sx))),
        top: Math.max(0, ...boxes.map((b) => sy - b.top)),
        bottom: Math.max(0, ...boxes.map((b) => b.bottom - (vh - sy))),
      };
      return {
        past: Math.round(Math.max(0, worst.left, worst.right, worst.top, worst.bottom)),
        sides: Object.fromEntries(Object.entries(worst).map(([k, v]) => [k, Math.round(v)])),
        blocks: boxes.length,
      };
    });
    if (m) out.push({ scene: sc.id, t: Number((sc.at + sc.duration * 0.7).toFixed(2)), ...m });
  }
  return out;
})();
writeFileSync(join(dir, "out", "type-geometry.json"), JSON.stringify({ project: slug, scenes: textGeometry }, null, 2));
const worstType = textGeometry.reduce((a, g) => Math.max(a, g.past), 0);
if (worstType > 0) warn(`type geometry: worst block sits ${worstType}px past the safe line — see out/type-geometry.json`);
else ok(`type geometry: every text block sits inside the safe area`);

/* ---- 4. Capture frames -------------------------------------------------- */
const t0 = Date.now();
let written = 0;
for (let f = fromFrame; f < toFrame; f++) {
  const t = f / fps;
  await page.evaluate((tt) => window.__alo.seek(tt), Math.min(t, duration - 1e-3));
  const buf = await page.screenshot({ type: "jpeg", quality: DRAFT ? 90 : 96, animations: "disabled" });
  writeFileSync(join(framesDir, `f_${String(f).padStart(6, "0")}.jpg`), buf);
  written++;
  if (f % fps === 0 || f === toFrame - 1) {
    const pct = Math.round((written / (toFrame - fromFrame)) * 100);
    const rate = written / ((Date.now() - t0) / 1000);
    process.stdout.write(`\r  capture ${String(pct).padStart(3)}%  ${written}/${toFrame - fromFrame} frames  ${rate.toFixed(1)} fps   `);
  }
}
process.stdout.write("\n");
const capSecs = (Date.now() - t0) / 1000;
ok(`captured ${written} frames in ${capSecs.toFixed(1)}s (${(written / capSecs).toFixed(1)} fps)`);

await browser.close();
server.close();

if (errors.length) {
  warn(`${errors.length} page error(s) during capture:`);
  errors.slice(0, 6).forEach((e) => console.log(`    ${e}`));
}

/* ---- 4. Encode ----------------------------------------------------------- */
const outName = val("--out", DRAFT ? `${slug}-draft.mp4` : `${slug}.mp4`);
const outFile = join(dir, "out", outName);
const crf = DRAFT ? "26" : "19";
const preset = DRAFT ? "veryfast" : "medium";

/* No -vf here on purpose: frames are captured at the composition's logical
   size, so the encoder only needs to make them even-sized. (Scaling here too
   silently doubled the downscale and halved the effective resolution.) */
const ffArgs = ["-y", "-framerate", String(fps), "-start_number", String(fromFrame),
  "-i", join(framesDir, "f_%06d.jpg")];
/* The mix already carries loudnorm; muxing the raw narration when cues exist
   would silently drop every effect. */
const audioIn = mixReport ? mixFile : audioAbs;
if (audioExists) {
  // Second input must be declared BEFORE the -map arguments reference it.
  ffArgs.push("-i", audioIn);
}
ffArgs.push(
  "-vf", `scale=${W}:${H}:flags=lanczos,format=yuv420p`,
  "-c:v", "libx264", "-preset", preset, "-crf", crf,
  "-pix_fmt", "yuv420p", "-profile:v", "high", "-level", "4.1",
  "-g", String(fps * 2), "-movflags", "+faststart",
  "-r", String(fps), "-t", String(duration));
if (audioExists) {
  const alreadyNormalised = !!mixReport;
  ffArgs.push(
    ...(alreadyNormalised ? [] : ["-filter:a", "loudnorm=I=-16:TP=-1.5:LRA=11"]),
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-map", "0:v:0", "-map", "1:a:0", "-shortest");
}
ffArgs.push(outFile);
ffmpeg(ffArgs);
ok(`encoded → out/${outName} (${human(statSync(outFile).size)})`);

/* ---- 5. Verify ---------------------------------------------------------- */
const fp = ffprobeBin();
if (fp) {
  const r = run(fp, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", outFile]);
  const j = JSON.parse(r.stdout);
  const v = (j.streams || []).find((s) => s.codec_type === "video");
  const a = (j.streams || []).find((s) => s.codec_type === "audio");
  const d = +(j.format?.duration || 0);
  console.log(`  ${DIM("video")}  ${v?.codec_name} ${v?.width}x${v?.height} @ ${v?.r_frame_rate} · ${d.toFixed(2)}s`);
  console.log(`  ${DIM("audio")}  ${a ? `${a.codec_name} ${a.sample_rate}Hz ${a.channels}ch` : "none"}`);
  if (Math.abs(d - duration) > 0.5) warn(`Encode duration ${d.toFixed(2)}s differs from plan ${duration}s by >0.5s.`);
  if (audioExists && !a) bad("Audio was expected but is missing from the output!");
}

if (mixReport) {
  console.log(`  ${DIM("cues")}   ${mixReport.list.map((c) => `${c.at.toFixed(2)}s ${c.sfx}`).join(" · ")}`);
  const m = mixReport.measure || {};
  console.log(`  ${DIM("mix")}    mean ${m.mean?.toFixed(1)} dB · peak ${m.peak?.toFixed(1)} dB · ${human(mixReport.size)}`);
  /* The intermediate WAV is a working file; the MP4 carries the result. */
  rmSync(mixFile, { force: true });
}

if (!KEEP) {
  rmSync(framesDir, { recursive: true, force: true });
  ok("cleaned intermediate frames");
} else {
  ok(`kept frames in out/frames (${human(dirSize(framesDir))})`);
}

console.log(`
  Next:  npm run inspect -- ${slug} ${DRAFT ? "" : ""}
         (frame inspection + QC report — do not call a render finished without it)`);
