/* ==========================================================================
   lib/beats.mjs — word-level narration anchors.
   Turns align/words.json into "the moment this word is spoken", so a scene can
   say `"at": {"word":"midnight"}` instead of guessing a second. That is the
   difference between motion that accompanies narration and motion that lands
   with it.

   Resolution order for any scene time (see resolveAnchor):
     number            → seconds, unchanged
     "10.4"            → an anchor name declared in plan.anchors
     {anchor, offset}  → named anchor + offset, unchanged
     {word, from?}     → the spoken word, optionally searched from `from`
     {match, ...}      → the first spoken word containing the substring
     {"phrase": "..."} → the first word of the first phrase containing it
   ========================================================================== */
import { join } from "node:path";
import { existsSync } from "node:fs";
import { readJson } from "./sh.mjs";

const norm = (s) => String(s || "")
  .toLowerCase()
  .replace(/[’']/g, "")
  .replace(/[^\p{L}\p{N}\s]/gu, "")
  .trim();

/* words.json shape: { words: [{ text, start, end, ... }] }
   segments.json:    { segments: [{ text, start, end }] } */
export function loadWords(dir) {
  const w = join(dir, "align", "words.json");
  if (existsSync(w)) {
    const doc = readJson(w, null);
    const words = (doc && (doc.words || doc)) || [];
    if (Array.isArray(words) && words.length) {
      return words.map((x, i) => ({
        i, text: x.text || x.word || "", start: +x.start, end: +x.end != null ? +x.end : +x.start + 0.2,
        norm: norm(x.text || x.word),
      })).filter((x) => x.text && Number.isFinite(x.start));
    }
  }
  const s = join(dir, "align", "segments.json");
  if (existsSync(s)) {
    const doc = readJson(s, null);
    const segs = (doc && (doc.segments || doc)) || [];
    const out = [];
    for (const seg of segs) {
      const parts = String(seg.text || "").split(/\s+/).filter(Boolean);
      const dur = Math.max(0.1, +seg.end - +seg.start);
      parts.forEach((t, k) => {
        const start = +seg.start + (dur * k) / parts.length;
        out.push({ i: out.length, text: t, start, end: start + dur / parts.length, norm: norm(t), estimated: true });
      });
    }
    return out;
  }
  return [];
}

/* Find one word. Returns null when it is not there — never a silent 0, because
   a scene at 0 is a scene that overwrites the hook. */
export function findWord(words, query, opts = {}) {
  if (!words.length || query == null) return null;
  const target = norm(query);
  if (!target) return null;
  const from = opts.from != null ? +opts.from : -Infinity;
  const startAt = opts.nth != null ? Math.max(0, opts.nth) : 0;
  let hits = 0;
  for (const w of words) {
    if (w.start < from) continue;
    if (w.norm === target) { if (hits++ >= startAt) return w; }
  }
  /* Fall back to a containment match — but only in one direction, and never to
     a fragment. The first version of this function also accepted `w.norm`
     being a substring of the query, which meant `"same"` matched the word "as"
     and `"asks"` matched "a": every scene resolved to an early timestamp and
     the film played in the wrong order. A query may hit a word that *contains*
     it ("booking" → "booking,"), never one that is merely a sliver of it. */
  const MIN_FRAGMENT = 4;
  if (target.length < MIN_FRAGMENT) return null;
  hits = 0;
  for (const w of words) {
    if (w.start < from) continue;
    if (w.norm.includes(target)) { if (hits++ >= startAt) return w; }
  }
  if (target.length >= MIN_FRAGMENT) {
    hits = 0;
    for (const w of words) {
      if (w.start < from) continue;
      if (w.norm.length >= 3 && target.includes(w.norm)) { if (hits++ >= startAt) return w; }
    }
  }
  return null;
}

export function findPhrase(words, phrase, opts = {}) {
  const parts = norm(phrase).split(/\s+/).filter(Boolean);
  if (!parts.length || !words.length) return null;
  const from = opts.from != null ? +opts.from : -Infinity;
  for (let i = 0; i < words.length; i++) {
    if (words[i].start < from) continue;
    let ok = true;
    for (let k = 0; k < parts.length; k++) {
      const w = words[i + k];
      if (!w || !w.norm.includes(parts[k])) { ok = false; break; }
    }
    if (ok) return words[i];
  }
  return null;
}

/* Resolve one scene `at` against the plan. Returns { at, why } so preflight can
   explain where a number came from. */
export function resolveSceneTime(at, plan, words) {
  if (typeof at === "number") return { at, why: "number" };
  if (typeof at === "string") {
    const a = (plan.anchors || {})[at];
    return a != null ? { at: Number(a), why: `anchor "${at}"` } : { at: NaN, why: `unknown anchor "${at}"` };
  }
  if (at && typeof at === "object") {
    if (at.anchor) {
      const base = (plan.anchors || {})[at.anchor];
      if (base == null) return { at: NaN, why: `unknown anchor "${at.anchor}"` };
      return { at: Number(base) + (at.offset || 0), why: `anchor "${at.anchor}"${at.offset ? " +" + at.offset : ""}` };
    }
    if (at.word || at.match) {
      const w = findWord(words, at.word || at.match, { from: at.from, nth: at.nth });
      if (!w) return { at: NaN, why: `word "${at.word || at.match}" is not in the narration` };
      const offset = at.offset || 0;
      return { at: +(w.start + offset).toFixed(3), why: `word "${w.text}" @ ${w.start.toFixed(2)}s${offset ? " +" + offset : ""}` };
    }
    if (at.phrase) {
      const w = findPhrase(words, at.phrase, { from: at.from });
      if (!w) return { at: NaN, why: `phrase "${at.phrase}" is not in the narration` };
      return { at: +(w.start + (at.offset || 0)).toFixed(3), why: `phrase begins "${w.text}" @ ${w.start.toFixed(2)}s` };
    }
  }
  return { at: NaN, why: "unreadable `at`" };
}

/* The words inside a scene's window — used by the planner to suggest motion
   beats and by preflight to check that emphasis lands on a stressed word. */
export function wordsIn(words, start, end) {
  return words.filter((w) => w.start >= start - 0.05 && w.start < end);
}

/* Suggest 1–3 emphasis moments in a scene: the longest word, the first word
   after a pause, and any number. A suggestion, never an automatic decision. */
export function suggestBeats(words, start, end, limit = 3) {
  const inWin = wordsIn(words, start, end);
  if (!inWin.length) return [];
  const scored = inWin.map((w, i) => {
    const prev = inWin[i - 1];
    const gap = prev ? w.start - prev.end : 0;
    let score = w.norm.length * 0.4;
    if (gap > 0.35) score += 2.5;            // after a beat of silence
    if (/\d/.test(w.text)) score += 3;        // a number is a claim
    if (i === 0) score += 1.2;               // the sentence's opening
    return { ...w, score, gap, relAt: w.start - start };
  });
  return scored.sort((a, b) => b.score - a.score).slice(0, limit)
    .sort((a, b) => a.start - b.start)
    .map((w) => ({ word: w.text, at: +w.relAt.toFixed(2), start: w.start, why: w.gap > 0.35 ? "after a pause" : /\d/.test(w.text) ? "it is a number" : "carries the line" }));
}

/* ---- Scene timeline -----------------------------------------------------
   scripts/inspect.mjs, still.mjs and preflight must agree with engine/runtime.js
   about when a scene starts, or a reviewer is shown frames from the wrong scene.
   This is the one place that ordering happens on the Node side: resolve every
   `at`, sort by start (the runtime does too — anchors can legally reorder
   authored scenes), and hand back start/end/len. */
export function sceneTimeline(plan, words, total) {
  const anchors = plan.anchors || {};
  const list = (plan.scenes || []).map((s, i) => ({
    ...s, index: i, start: Math.max(0, resolveSceneTime(s.at, plan, words).at || 0),
  })).sort((a, b) => a.start - b.start || a.index - b.index);
  list.forEach((s, i) => {
    const next = list[i + 1];
    s.end = next ? next.start : (total || s.start + 2);
    s.len = Math.max(0.04, s.end - s.start);
  });
  return list;
}
