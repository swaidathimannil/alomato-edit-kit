/* ==========================================================================
   lib/phase.mjs — the two-phase production contract.

   WHY THIS FILE EXISTS
   --------------------
   This kit is a marketing-video system, and it is normally driven by a language
   model. The single most expensive failure is not a bad frame: it is the agent
   that writes a script, immediately invents a placeholder voice, builds scenes
   against it, and delivers a film timed to audio that the customer never asked
   for and cannot replace.

   That failure is not a judgement problem, it is a STATE problem. Nothing in the
   system recorded that the production was waiting on a human. So the rule lived
   in a document, and a document cannot refuse to render.

   This file puts the boundary in code:

     PHASE 1  creative development, hook, script, speech hand-off.
              Ends at "script delivered, no audio exists".
              Production is BLOCKED. This is a legitimate, complete state.

     PHASE 2  audio-led production. Begins only when a real narration file
              exists on disk. Nothing in Phase 2 may invent timing.

   The phase is derived from the filesystem, never declared, because a declared
   phase is a claim and the files are evidence. If `audio/narration.*` is a real
   file with a real duration, the project is in Phase 2. Otherwise it is in
   Phase 1, and Phase 1 does not render.
   ========================================================================== */
import { existsSync, statSync, readFileSync } from "node:fs";
import { join } from "node:path";

/* Audio formats the pipeline can actually analyse and mux. */
const AUDIO_EXT = [".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg", ".opus"];

/* A narration file must be plausibly real before it counts.
   This is deliberately conservative: a 2 KB file, or a file shorter than the
   shortest useful film, is a placeholder or a failed download, not a voice. */
export const MIN_NARRATION_BYTES = 40 * 1024;   // ~40 KB
export const MIN_NARRATION_SECONDS = 8;

/* Where a project records that Phase 1 handed over and is now waiting.
   This is written by the speech hand-off, so that "waiting for audio" is a
   state a human can see rather than a sentence in a chat log. */
export const HANDOFF_FILE = "SPEECH-HANDOFF.json";

export function narrationPath(dir, plan) {
  const rel = (plan && plan.audio) || null;
  if (rel) {
    const abs = join(dir, rel);
    if (existsSync(abs)) return abs;
  }
  /* Fall back to any conventional name, so a project that put the file in the
     obvious place does not need to be edited before it can proceed. */
  for (const ext of AUDIO_EXT) {
    for (const base of ["narration", "voice", "vo"]) {
      const abs = join(dir, "audio", base + ext);
      if (existsSync(abs)) return abs;
    }
  }
  return null;
}

export function narrationDuration(abs) {
  if (!abs) return 0;
  try {
    /* prefer the analysis artefact — it is what the planner uses, so the phase
       test agrees with the timeline rather than with ffprobe's rounding */
    const dir = abs.replace(/[\\/]audio[\\/][^\\/]+$/, "");
    const a = join(dir, "analysis", "audio.json");
    if (existsSync(a)) {
      const j = JSON.parse(readFileSync(a, "utf8"));
      const d = j.duration || j.totalDuration || (j.summary && j.summary.duration);
      if (d > 0) return d;
    }
  } catch { /* fall through to size-based estimate */ }
  return 0;
}

/**
 * Work out which phase a project is in, from evidence only.
 * @returns {{phase:1|2, reason:string, audio:string|null, hasHandoff:boolean, blocking:string[]}}
 */
export function phaseOf(dir, plan) {
  const audio = narrationPath(dir, plan);
  const hasHandoff = existsSync(join(dir, HANDOFF_FILE));
  const blocking = [];

  if (!audio) {
    blocking.push("no narration audio on disk — Phase 1 ends at the speech hand-off; do not synthesise a placeholder voice.");
    return {
      phase: 1,
      reason: hasHandoff
        ? "script delivered, waiting for the customer's generated narration"
        : "creative development — no script hand-off recorded yet",
      audio: null, hasHandoff, blocking,
    };
  }

  /* The file exists. Is it real? */
  let bytes = 0;
  try { bytes = statSync(audio).size; } catch { /* ignore */ }
  if (bytes < MIN_NARRATION_BYTES) {
    blocking.push(`narration file is ${bytes} bytes, under the ${MIN_NARRATION_BYTES}-byte floor — that is a placeholder, not a voice.`);
    return { phase: 1, reason: "narration file looks like a placeholder", audio, hasHandoff, blocking };
  }

  const dur = narrationDuration(audio);
  if (dur && dur < MIN_NARRATION_SECONDS) {
    blocking.push(`narration measures ${dur.toFixed(1)}s, under the ${MIN_NARRATION_SECONDS}s floor — almost certainly a test tone.`);
    return { phase: 1, reason: "narration is too short to be the film", audio, hasHandoff, blocking };
  }

  return {
    phase: 2,
    reason: "real narration on disk — audio-led production may proceed",
    audio, hasHandoff, blocking: [],
  };
}

/**
 * The guard production scripts call. Returns null when Phase 2 is legal,
 * or a human-readable refusal.
 */
export function requirePhase2(dir, plan, { what = "production" } = {}) {
  const p = phaseOf(dir, plan);
  if (p.phase === 2) return null;
  return [
    `Refusing ${what}: this project is in PHASE 1 (${p.reason}).`,
    ...p.blocking.map((b) => `  · ${b}`),
    "",
    "  Phase 1 is a complete state. The correct next action is to deliver the",
    "  script and the Google AI Studio speech instructions, and stop.",
    "  Run:  npm run check-speech -- <slug>   and   npm run handoff -- <slug>",
    "  Then wait for the customer's generated audio. Do not proceed.",
  ].join("\n");
}
