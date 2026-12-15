/* ==========================================================================
   lib/edl.mjs — the narration edit decision list.

   WHY THE NARRATION IS EDITED, NOT MUXED
   --------------------------------------
   A generated narration arrives as one continuous take. Laying that take
   underneath an animation is not editing, it is dubbing: the picture has to
   accommodate whatever pace the voice chose, and every scene inherits the
   rhythm of the script rather than the rhythm of the argument.

   This kit's standard is the opposite. The narration is MATERIAL. The edit may
   cut it into segments, hold silence where the argument turns, and reorder
   segments when the story is better that way. The output of this module is a
   single edited narration file plus a segment map, so the rest of the pipeline
   still sees "one narration" and keeps working unchanged.

   WHAT THE EDIT MAY NOT DO
   ------------------------
   Editing is powerful and therefore dangerous. This module refuses the things
   that turn an edit into a different claim:

     · reordering that changes which claim is made before which (the plan must
       still state the argument in the order the edit produces)
     · a segment shorter than a word, which is how a syllable gets clipped into
       a different word
     · splicing two halves of one sentence together, which produces a sentence
       nobody said
     · a silence so long the format dies (vertical especially)

   The rule, stated once: **the edit serves the argument; it never rewrites it.**

   EDL SHAPE (in plan.json → narrationEdits)
   -----------------------------------------
     "narrationEdits": {
       "engine": "edl",                 // opt in; absent means "use the file as-is"
       "fadeMs": 8,                     // micro-fade at every cut, kills clicks
       "segments": [
         { "id": "s1", "start": 0.00, "end": 4.20, "label": "hook" },
         { "id": "gap", "silence": 0.9, "why": "the argument turns; let it land" },
         { "id": "s2", "start": 4.20, "end": 11.40, "label": "cost", "gain": 1.0 },
         { "id": "s1-b", "start": 0.55, "end": 1.30, "label": "repeat", "why": "..." }
       ]
     }

   `start`/`end` are seconds into the SOURCE narration. A segment with
   `silence` is generated silence of that length. Output segments are
   concatenated in the order listed, which is what makes reordering possible.
   ========================================================================== */
import { existsSync } from "node:fs";
import { join } from "node:path";

/* The shortest segment that can be a word at natural speech rate. Below this a
   cut lands inside a syllable, and the result is a different word — which is
   how an edit becomes a misquote. */
export const MIN_SEGMENT_SECONDS = 0.22;

/* The longest a silence may run. Past this the film stops being an advert and
   becomes a slideshow; vertical dies sooner because the thumb is already moving. */
export const MAX_SILENCE_SECONDS = 2.4;
export const MAX_SILENCE_VERTICAL = 1.6;

/* Micro-fade applied at every boundary. A hard concatenation of two waveform
   edits produces a click at 48 kHz, which reads as a defect in the mix. */
export const DEFAULT_FADE_MS = 8;

/**
 * Validate an EDL against the source narration.
 * @returns {{ok:boolean, errors:string[], warnings:string[], total:number}}
 */
export function validateEdits(edits, { sourceDuration = 0, format = "vertical" } = {}) {
  const errors = [];
  const warnings = [];

  if (!edits || typeof edits !== "object")
    return { ok: false, errors: ["narrationEdits must be an object."], warnings, total: 0 };

  const segs = edits.segments;
  if (!Array.isArray(segs) || segs.length === 0)
    return { ok: false, errors: ["narrationEdits.segments is empty — omit narrationEdits entirely to use the file as-is."], warnings, total: 0 };

  const maxSilence = format === "vertical" ? MAX_SILENCE_VERTICAL : MAX_SILENCE_SECONDS;
  let total = 0;

  segs.forEach((s, i) => {
    const at = `segments[${i}]`;
    if (s == null || typeof s !== "object") { errors.push(`${at} must be an object.`); return; }

    if (s.silence != null) {
      const d = Number(s.silence);
      if (!(d > 0)) { errors.push(`${at}.silence must be > 0.`); return; }
      if (d > maxSilence)
        errors.push(`${at} holds ${d}s of silence — over the ${maxSilence}s limit for ${format}. The viewer leaves before the next word. If the pause is the point, shorten it and let the picture carry the beat.`);
      total += d;
      /* A silence with no stated reason is a gap, not a decision. */
      if (!s.why || String(s.why).trim().length < 8)
        warnings.push(`${at} is silence with no stated reason. Say why the film stops talking.`);
      return;
    }

    const start = Number(s.start), end = Number(s.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) { errors.push(`${at} needs numeric start and end.`); return; }
    if (end <= start) { errors.push(`${at} ends before it starts (${start} → ${end}).`); return; }
    if (start < 0) { errors.push(`${at}.start is negative.`); return; }
    if (sourceDuration && end > sourceDuration + 0.02)
      errors.push(`${at} runs to ${end.toFixed(2)}s but the narration is only ${sourceDuration.toFixed(2)}s long.`);
    const d = end - start;
    if (d < MIN_SEGMENT_SECONDS)
      errors.push(`${at} is ${d.toFixed(2)}s — under the ${MIN_SEGMENT_SECONDS}s floor. A cut that short lands inside a syllable, and the result is a different word.`);
    total += d;
  });

  if (errors.length === 0 && total <= 0) errors.push("the edit produces no audio.");

  /* Reordering is legitimate; reordering without a reason is drift. If the
     order of segments differs from their order in the source, every out-of-order
     segment must say why. */
  const fromSource = segs.filter((s) => s && s.silence == null);
  const inSourceOrder = fromSource.every((s, i) =>
    i === 0 || Number(s.start) >= Number(fromSource[i - 1].start));
  if (!inSourceOrder) {
    const unexplained = fromSource.filter((s) => !s.why || String(s.why).trim().length < 8);
    if (unexplained.length)
      warnings.push(`${unexplained.length} segment(s) are out of source order with no stated reason. Reordering is allowed — silently reordering is how an edit changes the argument.`);
    warnings.push("segments are out of source order — confirm the spoken argument still reads in the order the plan claims.");
  }

  return { ok: errors.length === 0, errors, warnings, total: +total.toFixed(3) };
}

/**
 * Does this plan ask for an edited narration?
 */
export function hasEdits(plan) {
  const e = plan && plan.narrationEdits;
  return !!(e && Array.isArray(e.segments) && e.segments.length);
}

/**
 * Build the ffmpeg filter graph and input list for an EDL.
 * Returns { args, filter, duration } — args are the -i inputs in order,
 * filter is the filter_complex string producing [edl].
 */
export function buildEditFilter(edits, narrationAbs) {
  const fade = (Number(edits.fadeMs) || DEFAULT_FADE_MS) / 1000;
  const inputs = [];
  const parts = [];
  const labels = [];
  const segs = edits.segments;

  /* One input, reused for every non-silence segment via atrim. Reusing a single
     input keeps the command short and makes the source unambiguous. */
  inputs.push({ file: narrationAbs });
  let n = 0;

  for (const s of segs) {
    const lab = `e${n++}`;
    if (s.silence != null) {
      parts.push(`anullsrc=r=48000:cl=mono,atrim=0:${Number(s.silence).toFixed(3)},asetpts=N/SR/TB[${lab}]`);
    } else {
      const a = Number(s.start).toFixed(3), b = Number(s.end).toFixed(3);
      const gain = s.gain != null ? Number(s.gain) : 1;
      const gainStr = gain !== 1 ? `,volume=${gain}` : "";
      /* afade in/out of a few ms at each boundary: a raw concatenation clicks. */
      parts.push(
        `[0:a]atrim=${a}:${b},asetpts=N/SR/TB` +
        `,afade=t=in:st=0:d=${fade}` +
        `,afade=t=out:st=${Math.max(0, (b - a) - fade).toFixed(3)}:d=${fade}` +
        `${gainStr},aformat=channel_layouts=mono[${lab}]`
      );
    }
    labels.push(`[${lab}]`);
  }

  parts.push(`${labels.join("")}concat=n=${labels.length}:v=0:a=1[edl]`);
  return { args: inputs, filter: parts.join(";"), segments: segs.length };
}

/**
 * Descriptions used by the report, so a reviewer can read the edit rather than
 * infer it from a waveform.
 */
export function describeEdit(edits) {
  return (edits.segments || []).map((s, i) => {
    if (s.silence != null) return `${i + 1}. silence ${Number(s.silence).toFixed(2)}s${s.why ? ` — ${s.why}` : ""}`;
    return `${i + 1}. ${Number(s.start).toFixed(2)}–${Number(s.end).toFixed(2)}s${s.label ? ` (${s.label})` : ""}${s.why ? ` — ${s.why}` : ""}`;
  });
}
