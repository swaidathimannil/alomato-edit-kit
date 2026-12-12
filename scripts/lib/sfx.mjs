/* Sound design core — shared by the sfx scripts, preflight, render and QC.
 *
 * THE RULE THIS FILE ENFORCES
 *   An advertisement may contain exactly three kinds of audio:
 *     1. narration        (the voice — never altered)
 *     2. sound effects    (purposeful, synchronised, licensed)
 *     3. ambience         (quiet, optional, only where a scene would otherwise be silent)
 *   Music is forbidden — not "discouraged". `assertNoMusic()` refuses to mix it,
 *   `checkLicence()` refuses an unverified asset, and both are wired into
 *   preflight so the failure happens before a render, not after a delivery.
 */
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from "node:fs";
import { join, basename, extname } from "node:path";
import { ROOT, ffmpegBin, ffprobeBin, run, readJson, writeJson } from "./sh.mjs";
import { loadWords, resolveSceneTime } from "./beats.mjs";

/* ---- 1. Categories ------------------------------------------------------ */
export const CATEGORIES = {
  notification: { label: "Notification", gain: -16, what: "incoming message, subtle alert, delivery" },
  ui:           { label: "UI",           gain: -16, what: "click, typing, selection" },
  transition:   { label: "Transition",   gain: -21, what: "whoosh, swish, movement" },
  feedback:     { label: "Feedback",     gain: -17, what: "success, processing, completion, error" },
  ambience:     { label: "Ambience",     gain: -34, what: "quiet room tone / atmosphere" },
};
export const CATEGORY_NAMES = Object.keys(CATEGORIES);

/* ---- 2. Licence policy --------------------------------------------------
   A licence is usable only if we can name it AND it permits commercial use in
   a distributed video. Anything CC-BY obliges credit, which is allowed but must
   be recorded (and, if `attribution_required`, surfaced for on-screen credit).
   Anything that only allows personal/non-commercial use is refused outright. */
export const LICENCE_POLICY = {
  "CC0":          { commercial: true,  attribution: false, redistribute_ok: true },
  "CC0 1.0":      { commercial: true,  attribution: false, redistribute_ok: true },
  "Public domain":{ commercial: true,  attribution: false, redistribute_ok: true },
  "CC BY 3.0":    { commercial: true,  attribution: true,  redistribute_ok: true },
  "CC BY 4.0":    { commercial: true,  attribution: true,  redistribute_ok: true },
  "OGA-BY 3.0":   { commercial: true,  attribution: true,  redistribute_ok: true },
  "Mixkit":       { commercial: true,  attribution: false, redistribute_ok: false },
  "Mixkit Free License": { commercial: true, attribution: false, redistribute_ok: false },
  "Alomato original": { commercial: true, attribution: false, redistribute_ok: true },
};
/* Names that are always a hard stop. This list is deliberately explicit: an
   agent that invents a licence string must not slip through. */
/* Words that mark an asset as music (or as a music bed under another name).
   Deliberately broad: a false positive costs one renamed cue, a false negative
   ships a forbidden bed inside a client's advertisement. */
const MUSIC_WORDS = /\b(music|musical|song|tune|track|melody|soundtrack|jingle|beat|beats|bpm|instrumental|orchestral|orchestra|piano|guitar|drums?|bassline|riff|score|underscore|ambient\s+music|bgm|loop|loops|bed|corporate|uplifting|inspiring|cinematic|epic|emotional|chill|lofi|hip.?hop|edm|techno|dubstep|remix|theme)\b/i;
const UNUSABLE_LICENCE = /(non[- ]?commercial|\bNC\b|by-nc|personal use only|editorial only|all rights reserved|no redistribution)/i;

/* Sites spell the same licence several ways ("CC-BY 3.0", "CC BY 4.0",
   "cc0 1.0"). Normalise BEFORE policy lookup — but never normalise something
   into a licence it is not: only known variants are mapped. */
const LICENCE_ALIASES = [
  [/^cc[- ]?by[- ]?3\.0(\s+unported)?$/i, "CC BY 3.0"],
  [/^cc[- ]?by[- ]?4\.0$/i, "CC BY 4.0"],
  [/^cc[- ]?by$/i, "CC BY 4.0"],
  [/^cc[- ]?0(\s+1\.0)?$/i, "CC0"],
  [/^public\s*domain(\s+dedication)?$/i, "Public domain"],
  [/^oga[- ]?by(\s+3\.0)?$/i, "OGA-BY 3.0"],
  [/^mixkit(\s+free\s+licen[cs]e)?$/i, "Mixkit Free License"],
];
export function normaliseLicence(L) {
  const s = String(L || "").trim();
  for (const [re, canon] of LICENCE_ALIASES) if (re.test(s)) return canon;
  return s;
}

export function licenceOk(entry) {
  const raw = entry.licence || entry.license || "";
  const L = normaliseLicence(raw);
  if (!L) return { ok: false, why: "no licence recorded" };
  if (UNUSABLE_LICENCE.test(L)) return { ok: false, why: `licence "${L}" does not permit commercial use in a video` };
  if (L !== raw) entry._licenceRaw = raw;
  const p = LICENCE_POLICY[L];
  if (!p) return { ok: false, why: `licence "${L}" is not in the policy table — verify it and add it to scripts/lib/sfx.mjs, do not guess` };
  if (!p.commercial) return { ok: false, why: `licence "${L}" is not cleared for commercial use` };
  return { ok: true, attribution: p.attribution };
}

/* Music is a creative ban, not a licensing question. This catches an "SFX" that
   is really a music sting by name, tag or description — and it catches the
   common euphemisms agents reach for. */
export function isMusic(entry) {
  const blob = [entry.name, entry.file, entry.tags?.join(" "), entry.description, entry.category].filter(Boolean).join(" ");
  if (entry.category === "music" || entry.kind === "music") return true;
  if (MUSIC_WORDS.test(blob)) return true;
  return false;
}

export function assertNoMusic(entries) {
  const offenders = entries.filter(isMusic);
  if (offenders.length) {
    throw new Error(
      `BACKGROUND MUSIC IS FORBIDDEN. ${offenders.map((e) => `${e.name || e.file} (${e.category || "?"})`).join(", ")}\n` +
      `  Allowed audio: narration, purposeful sound effects, optional quiet ambience.\n` +
      `  If this is genuinely a short designed effect, rename it so it cannot be mistaken for music\n` +
      `  and put it in one of: ${CATEGORY_NAMES.join(", ")}.`
    );
  }
}

/* ---- 3. Catalog --------------------------------------------------------- */
export const SFX_DIR = join(ROOT, "library", "sfx");
export const FILES_DIR = join(SFX_DIR, "files");
export const CATALOG_FILE = join(SFX_DIR, "catalog.json");

export function loadCatalog() {
  const c = readJson(CATALOG_FILE, { entries: [] });
  c.entries = c.entries || [];
  // The catalogue must declare the music policy, not merely happen to contain no
  // music. Silence by accident is one acquisition away from silence by design.
  if (!c.policy || c.policy.music !== "forbidden") {
    throw new Error(
      "library/sfx/catalog.json must carry policy.music = \"forbidden\". " +
      "Music is banned in this brand; the catalogue has to say so.");
  }
  return c;
}
export function saveCatalog(c) {
  c.updated = new Date().toISOString().slice(0, 10);
  writeJson(CATALOG_FILE, c);
}
export function findEntry(catalog, query) {
  if (!query) return null;
  const exact = catalog.entries.find((e) => e.id === query);
  if (exact) return exact;
  return catalog.entries.find((e) => (e.aliases || []).includes(query)) || null;
}

/* ---- 4. Cue resolution -------------------------------------------------
   A project's plan.sfx.cues[] refers to catalog ids. Resolution is deliberately
   strict: an unknown id, an unlicensed entry or a missing file is an ERROR, not
   a silent skip. A delivered video with a missing swoosh is a smaller problem
   than one whose mix silently lost a beat. */
let wordsCache = null;
export function resolveCues(plan, catalog, dir) {
  const spec = plan.sfx || {};
  const master = spec.master != null ? spec.master : 1;
  const resolved = [];
  const problems = [];
  for (const [i, cue] of (spec.cues || []).entries()) {
    const label = cue.id || cue.sfx || `cue-${i + 1}`;
    const entry = findEntry(catalog, cue.sfx || cue.id);
    if (!entry) { problems.push(`cue '${label}': no catalog entry '${cue.sfx || cue.id}' — run npm run sfx -- search`); continue; }
    if (isMusic(entry)) { problems.push(`cue '${label}': '${entry.name}' is music. Music is forbidden.`); continue; }
    const lic = licenceOk(entry);
    if (!lic.ok) { problems.push(`cue '${label}': ${entry.name} — ${lic.why}`); continue; }
    const rel = join(entry.file);
    const abs = join(SFX_DIR, entry.file);
    if (!existsSync(abs)) { problems.push(`cue '${label}': file missing (${rel}) — re-run npm run sfx -- fetch ${entry.id}`); continue; }
    /* A cue's `at` may be a spoken word, exactly like a scene's. An SFX that
       lands on "the gap" is tied to the voice; one that lands on 14.46 is tied
       to a mix that no longer exists after the next re-record. */
    let at = NaN;
    if (typeof cue.at === "number") at = cue.at;
    else if (cue.at && typeof cue.at === "object") {
      if (!wordsCache) wordsCache = loadWords(dir);
      const r = resolveSceneTime(cue.at, plan, wordsCache);
      if (!Number.isFinite(r.at)) { problems.push(`cue '${label}': ${r.why}`); continue; }
      at = r.at;
    }
    if (!(at >= 0)) { problems.push(`cue '${label}': 'at' must be seconds, or a spoken-word anchor ({word|match|phrase, offset})`); continue; }
    const volume = cue.volume != null ? cue.volume : (entry.gain != null ? entry.gain : CATEGORIES[entry.category]?.gain ?? -18);
    resolved.push({
      id: label,
      entry,
      file: abs,
      rel,
      at,
      volume,
      fadeIn: cue.fadeIn != null ? cue.fadeIn : 0.01,
      fadeOut: cue.fadeOut != null ? cue.fadeOut : 0.08,
      trimStart: cue.trimStart || 0,
      maxDur: cue.maxDur != null ? cue.maxDur : null,
      purpose: cue.purpose || entry.purpose || "",
      gain: dbToGain(volume) * master,
    });
  }
  resolved.sort((a, b) => a.at - b.at);
  return { cues: resolved, problems, spec };
}

export function dbToGain(db) { return Math.pow(10, db / 20); }

/* ---- 5. Cue list for a project ----------------------------------------- */
export function cuesFile(dir) { return join(dir, "sfx", "cues.json"); }

/* ---- 6. Timeline helpers ------------------------------------------------
   Visual events are what a cue must land on. We derive candidate event times
   from the plan itself so an agent synchronises to the actual composition
   rather than to a guess. */
export function sceneTimeline(plan) {
  const anchors = plan.anchors || {};
  const at = (v) => {
    if (typeof v === "number") return v;
    if (typeof v === "string") return anchors[v] != null ? Number(anchors[v]) : NaN;
    if (v && typeof v === "object" && v.anchor) return (anchors[v.anchor] || 0) + (v.offset || 0);
    return NaN;
  };
  const scenes = (plan.scenes || [])
    .map((s) => ({ id: s.id, card: s.card, at: at(s.at), data: s.data || {} }))
    .filter((s) => !isNaN(s.at))
    .sort((a, b) => a.at - b.at);
  scenes.forEach((s, i) => { s.end = i + 1 < scenes.length ? scenes[i + 1].at : plan.duration; });
  return scenes;
}

/* ---- 7. Probing a candidate asset -------------------------------------- */
export function probeAudio(file) {
  const fp = ffprobeBin();
  const args = ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file];
  if (!fp) return null;
  const r = run(fp, args, { allowFail: true });
  if (r.status !== 0) return null;
  const j = JSON.parse(r.stdout);
  const a = (j.streams || []).find((s) => s.codec_type === "audio");
  if (!a) return null;
  return {
    codec: a.codec_name,
    sampleRate: +a.sample_rate,
    channels: a.channels,
    duration: +j.format.duration,
    bitrate: +(j.format.bit_rate || 0),
  };
}

/* ---- 8. Storage -------------------------------------------------------- */
export function sfxBudget() {
  const walk = (d) => {
    if (!existsSync(d)) return 0;
    let n = 0;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      n += e.isDirectory() ? walk(p) : statSync(p).size;
    }
    return n;
  };
  return walk(FILES_DIR);
}
