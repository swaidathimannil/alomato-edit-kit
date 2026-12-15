/* mix — narration + synchronised sound effects → one delivery-ready audio file.
 *
 * Design decisions that matter:
 *   · Narration is the reference. It is never faded, ducked by itself, trimmed
 *     or resampled beyond a single deterministic conversion to the mix format.
 *   · Effects are placed at absolute times on the final timeline. A cue's `at`
 *     is a promise: it is the same clock the scenes use.
 *   · Every effect gets a short fade in/out so a cut cannot click.
 *   · A gentle sidechain ducker follows the narration envelope, so an effect
 *     that lands under a spoken phrase steps back automatically without the
 *     agent hand-tuning every cue into inaudibility.
 *   · There is no music path. `assertNoMusic` runs before anything is built.
 *
 * Signal chain:
 *   narration ──┬──────────────────────────────────────────────┐
 *               └─ highpass 2.5k ─ key ─┐                      │
 *   cues ─ fades ─ delay ─ SFX bus ─────┴─ sidechaincompress ──┴─ amix ─ loudnorm ─ WAV
 */
import { join } from "node:path";
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { ffmpeg, ffmpegVerbose, ffprobeBin, run, ok, warn, bad, human, DIM } from "./sh.mjs";
import { resolveCues, assertNoMusic, loadCatalog } from "./sfx.mjs";
import { hasEdits, validateEdits, buildEditFilter, describeEdit } from "./edl.mjs";

const SR = 48000;

/* Per-cue filter. Kept explicit rather than clever: an agent debugging a cue
   should be able to read its own chain in the log. */
function cueChain(inputIdx, label, cue, dur) {
  const fadeIn = Math.max(0.005, Math.min(cue.fadeIn ?? 0.01, dur / 3));
  const fadeOut = Math.max(0.01, Math.min(cue.fadeOut ?? 0.08, dur / 2));
  const delayMs = Math.round(cue.at * 1000);
  const v = cue.volume;
  const chain = [
    `aresample=${SR}`,
    "aformat=sample_fmts=fltp:channel_layouts=mono",
    `atrim=start=${cue.trimStart || 0}:duration=${dur.toFixed(3)}`,
    "asetpts=N/SR/TB",
    `volume=${v}dB`,
    `afade=t=in:st=0:d=${fadeIn.toFixed(3)}`,
    `afade=t=out:st=${Math.max(0, dur - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(3)}`,
    `adelay=${delayMs}:all=1`,
  ];
  return `[${inputIdx}:a]${chain.join(",")}[${label}]`;
}

/**
 * Mix narration + cues into `outFile`.
 * Returns a report the renderer prints and QC later verifies against.
 */
export function buildMix({ dir, plan, duration, outFile, narrationRel, ducking = true }) {
  const narrationAbs = join(dir, narrationRel);
  if (!existsSync(narrationAbs)) throw new Error(`Narration not found: ${narrationRel}`);

  const catalog = loadCatalog();
  const { cues, problems, spec } = resolveCues(plan, catalog, dir);
  if (problems.length) {
    const err = new Error(`Sound-design problems:\n  · ${problems.join("\n  · ")}`);
    err.problems = problems;
    throw err;
  }
  /* The creative ban is enforced here, not just in docs. */
  assertNoMusic(cues.map((c) => c.entry));

  const ambience = cues.filter((c) => c.entry.category === "ambience");
  if (ambience.length > 1) warn(`${ambience.length} ambience cues — use at most one. Multiple atmospheres fight the narration.`);

  const sfxOnly = spec.sfxOnly === true;
  const args = ["-y"];
  /* Input 0 is the narration unless this is an effects-only pass (tests). */
  if (!sfxOnly) args.push("-i", narrationAbs);
  const inputs = cues.length;
  for (const c of cues) args.push("-i", c.file);

  const filters = [];
  const labels = [];
  let idx = sfxOnly ? 0 : 1;

  /* ---- The narration edit -----------------------------------------------
     When the plan carries `narrationEdits`, the narration is EDITED before it is
     mixed: cut into segments, silences inserted, segments possibly reordered.
     The rest of the mixer is unchanged — it still receives one continuous
     [narr] stream, which is why the edit is a pre-pass rather than a rewrite of
     the whole mix.

     Without an edit the file is used as delivered, which remains the default so
     no existing project changes behaviour. */
  const editSpec = hasEdits(plan) ? plan.narrationEdits : null;
  let editedSrc = "[0:a]";
  if (!sfxOnly && editSpec) {
    const srcDur = plan.narrationDuration || plan.duration || duration;
    const v = validateEdits(editSpec, { sourceDuration: srcDur, format: plan.format });
    if (!v.ok) {
      const err = new Error(`narrationEdits is not valid:\n  · ${v.errors.join("\n  · ")}`);
      err.problems = v.errors;
      throw err;
    }
    for (const w of v.warnings) warn(w);
    const e = buildEditFilter(editSpec, narrationAbs);
    filters.push(e.filter);
    editedSrc = "[edl]";
    /* The edit may be longer or shorter than the source. The picture follows the
       edit, so report the real length rather than assuming the input's. */
    /* Recorded on the plan so the caller can report it; the mixer stays pure. */
    plan.__editReport = { segments: editSpec.segments.length, seconds: v.total,
      describe: describeEdit(editSpec) };
  }

  if (!sfxOnly) {
    /* Narration: one deterministic conversion, nothing else. */
    filters.push(`${editedSrc}aresample=${SR},aformat=sample_fmts=fltp:channel_layouts=mono,apad=whole_dur=${duration.toFixed(3)},atrim=0:${duration.toFixed(3)}[narr]`);
  }

  cues.forEach((c, i) => {
    const dur = Math.min(c.maxDur != null ? c.maxDur : 1e6, Math.max(0.02, (c.entry.duration - c.trimStart)));
    filters.push(cueChain(idx + i, `c${i}`, c, dur));
    labels.push(`[c${i}]`);
  });

  let sfxBus = null;
  if (cues.length) {
    if (cues.length === 1) sfxBus = labels[0].slice(1, -1);
    else {
      filters.push(`${labels.join("")}amix=inputs=${cues.length}:normalize=0:dropout_transition=0[sfxbus]`);
      sfxBus = "sfxbus";
    }
  }

  let mixed;
  if (sfxOnly) {
    mixed = sfxBus;
    if (!mixed) throw new Error("nothing to mix");
    filters.push(`[${mixed}]apad=whole_dur=${duration.toFixed(3)},atrim=0:${duration.toFixed(3)},loudnorm=I=-16:TP=-1.5:LRA=11[mix]`);
  } else if (!sfxBus) {
    filters.push(`[narr]loudnorm=I=-16:TP=-1.5:LRA=11[mix]`);
  } else if (ducking) {
    /* Key the ducker from the narration's upper band — that is where speech
       intelligibility lives, so a whoosh under a consonant gets out of the way. */
    const duckAmount = spec.duckAmount != null ? spec.duckAmount : 0.32;
    filters.push(`[narr]asplit=2[narrA][narrKeySrc]`);
    /* Key from the *envelope* of the speech band, not a filtered copy: a raw
       kop filter can dip momentarily and hand the sidechain a false "quiet",
       which lets an effect jump forward mid-word. `agate` flattens the key into
       a steady "someone is talking" signal. */
    const ratio = duckAmount >= 0.5 ? 4 : 3;
    filters.push(`[narrKeySrc]highpass=f=1500,highpass=f=1500,agate=threshold=0.012:ratio=6:attack=5:release=180,volume=2.2[key]`);
    filters.push(`[${sfxBus}][key]sidechaincompress=threshold=0.02:ratio=${ratio}:attack=6:release=240:makeup=1[sfxDucked]`);
    filters.push(`[narrA][sfxDucked]amix=inputs=2:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11[mix]`);
  } else {
    filters.push(`[narr][${sfxBus}]amix=inputs=2:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11[mix]`);
  }

  mkdirSync(join(outFile, ".."), { recursive: true });
  args.push("-filter_complex", filters.join(";"), "-map", "[mix]",
    "-t", duration.toFixed(3), "-ar", String(SR), "-ac", "2", "-c:a", "pcm_s16le", outFile);

  const r = ffmpeg(args, { allowFail: true });
  if (r.status !== 0) {
    const tail = (r.stderr || "").split("\n").filter(Boolean).slice(-6).join("\n  ");
    throw new Error(`Audio mix failed.\n  ${tail}\n  Cues: ${cues.map((c) => c.id).join(", ") || "none"}`);
  }
  return {
    file: outFile,
    duration,
    cues: cues.length,
    byCategory: cues.reduce((a, c) => ({ ...a, [c.entry.category]: (a[c.entry.category] || 0) + 1 }), {}),
    ducking: ducking && !!sfxBus,
    sfxOnly,
    list: cues.map((c) => ({ id: c.id, sfx: c.entry.id, at: c.at, volume: c.volume, purpose: c.purpose })),
    size: statSync(outFile).size,
  };
}

/* ---- measurement used by QC and by the render report -------------------- */
export function measureAudio(file) {
  const r = ffmpegVerbose(["-i", file, "-af", "volumedetect,astats=metadata=0:reset=0", "-f", "null", "-"], { allowFail: true });
  const txt = r.stderr || "";
  const mean = +(txt.match(/mean_volume:\s*(-?[\d.]+)/)?.[1] ?? NaN);
  const max = +(txt.match(/max_volume:\s*(-?[\d.]+)/)?.[1] ?? NaN);
  const peakLevel = +(txt.match(/Peak level dB:\s*(-?[\d.]+)/)?.[1] ?? NaN);
  const rms = +(txt.match(/RMS level dB:\s*(-?[\d.]+)/)?.[1] ?? NaN);
  return { mean, max, peak: Number.isFinite(peakLevel) ? peakLevel : max, rms };
}

/* Silence map — used to prove an effect did not smear the tail, and that
   nothing silent got filled with unwanted audio. */
export function silenceMap(file, noiseDb = -45, minDur = 0.25) {
  const r = ffmpegVerbose(["-i", file, "-af", `silencedetect=noise=${noiseDb}dB:d=${minDur}`, "-f", "null", "-"], { allowFail: true });
  const txt = r.stderr || "";
  const starts = [...txt.matchAll(/silence_start:\s*(-?[\d.]+)/g)].map((m) => +m[1]);
  const ends = [...txt.matchAll(/silence_end:\s*([\d.]+)/g)].map((m) => +m[1]);
  return starts.map((s, i) => ({ start: Math.max(0, s), end: ends[i] ?? null }));
}

/* Where does the narration actually speak? Needed to answer the only question
   that matters during QC: "did an effect land on a word?" */
export function speechRegions(file, noiseDb = -38, minDur = 0.3) {
  const fp = ffprobeBin();
  const sil = (() => {
    const r = ffmpegVerbose(["-i", file, "-af", `silencedetect=noise=${noiseDb}dB:d=${minDur}`, "-f", "null", "-"], { allowFail: true });
    return (r.stderr || "");
  })();
  const starts = [...sil.matchAll(/silence_start:\s*(-?[\d.]+)/g)].map((m) => +m[1]);
  const ends = [...sil.matchAll(/silence_end:\s*([\d.]+)/g)].map((m) => +m[1]);
  let dur = 0;
  if (fp) {
    const r = run(fp, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { allowFail: true });
    dur = +(r.stdout || 0);
  }
  const regions = [];
  let cursor = 0;
  for (let i = 0; i < starts.length; i++) {
    const s = Math.max(0, starts[i]), e = ends[i] ?? dur;
    if (s - cursor > 0.12) regions.push([cursor, s]);
    cursor = e;
  }
  if (dur - cursor > 0.12) regions.push([cursor, dur]);
  return regions;
}
