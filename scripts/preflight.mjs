#!/usr/bin/env node
/* preflight — validate a project BEFORE spending minutes building a timeline.
   Catches the mistakes that produce blank frames, silent gaps and dead scenes.

   It reads whichever plan the project has: `project.json` (the Resolve schema,
   authoritative) or the older `plan.json`. `project.json` is normalised into
   the flat shape the checks below expect, so one set of rules covers both.

   Usage: node scripts/preflight.mjs <project> [--strict]
*/
import { join } from "node:path";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { projectDir, readJson, ok, warn, bad, die, BOLD, DIM } from "./lib/sh.mjs";
import { loadCatalog, resolveCues, licenceOk, isMusic, CATEGORIES } from "./lib/sfx.mjs";
import { loadWords, resolveSceneTime, wordsIn } from "./lib/beats.mjs";
import { validateBrief, validateShot, artScore } from "./lib/creative.mjs";

const slug = process.argv[2];
const dir = projectDir(slug);
const STRICT = process.argv.includes("--strict");
/* ---- Normalise a Resolve project into the flat plan shape ----------------
   The Resolve schema is nested (narration, render, anchors as objects) and the
   checks below want flat numbers. One adapter here beats a second copy of every
   rule, and it keeps older plan.json projects working unchanged. */
const DIMS = { landscape: [1920, 1080], vertical: [1080, 1920], square: [1080, 1080], portrait: [1080, 1350] };
function normalise(p, projectDirAbs) {
  if (!p.slug) return p;                       // already flat: an old plan.json
  const [width, height] = DIMS[p.format] || DIMS.landscape;
  const words = (p.narration && p.narration.words) || [];
  const dur = (p.narration && p.narration.duration) || 0;
  const at = (s) => {
    if (s.at == null) return null;
    if (typeof s.at === "number") return s.at;
    if (s.at.seconds != null) return s.at.seconds;
    if (s.at.word) {
      const hit = words.find((w) => String(w.text).toLowerCase().replace(/[^a-z0-9]/g, "")
                                  === String(s.at.word).toLowerCase().replace(/[^a-z0-9]/g, ""));
      return hit ? hit.start : null;
    }
    return null;
  };
  return {
    ...p,
    project: p.slug,
    format: { landscape: "16:9", vertical: "9:16", square: "1:1", portrait: "4:5" }[p.format] || p.format,
    width, height,
    fps: p.fps || 30,
    duration: dur + (p.tail || 0),
    audio: p.narration && p.narration.file,
    captions: { enabled: false },
    marketing: true,
    // The planner resolves each cue to a real catalog entry and records it in
    // timeline.json. Validate that, not the unresolved preference.
    sfx: (() => {
      const tlPath = join(projectDirAbs, "timeline.json");
      const tl = readJson(tlPath, null);
      if (tl && tl.audio && Array.isArray(tl.audio.cues) && tl.audio.cues.length)
        return { ...(p.sfx || {}), cues: tl.audio.cues };
      return p.sfx;
    })(),
    scenes: (p.scenes || []).map((s) => ({
      ...s,
      at: at(s),
      data: s.data || { text: s.text, component: s.component },
    })),
  };
}

const raw = readJson(join(dir, "project.json"), null) || readJson(join(dir, "plan.json"), null);
if (!raw) die(`No project.json (or plan.json) in projects/${slug}.`);
const plan = normalise(raw, dir);

/* ---- Creative direction -------------------------------------------------
   A plan without a brief has no idea what it is for, and a plan whose media
   scenes have not been directed has no idea what it looks like. Neither is a
   warning: both are the difference between a film and a slideshow, so both
   stop the render here. */
const briefPath = join(dir, "creative-brief.json");
const brief = existsSync(briefPath) ? JSON.parse(readFileSync(briefPath, "utf8")) : null;

const errors = [], warns = [], notes = [];
const E = (m) => errors.push(m), W = (m) => warns.push(m), N = (m) => notes.push(m);

console.log(`${BOLD(`Alomato · preflight ${slug}`)}`);

const briefResult = validateBrief(brief);
for (const w of briefResult.warnings) warns.push(`creative: ${w}`);
for (const e of briefResult.errors) errors.push(`creative: ${e}`);

for (const scene of plan.scenes) {
  const d = scene.data || {};
  if (!d.media) continue;
  const v = validateShot({
    distance: d.distance, light: d.light, motion: d.motion,
    motionWhy: d.motionWhy, subject: d.subject,
  });
  for (const w of v.warnings) warns.push(`scene ${scene.id}: ${w}`);
  for (const e of v.errors) errors.push(`scene ${scene.id}: ${e}`);
}
if (plan.centralIdea === undefined && brief && brief.centralIdea) plan.centralIdea = brief.centralIdea;
for (const f of artScore(plan, null).findings) {
  (f.severity === "critical" ? errors : warns).push(`art: ${f.what} (${f.evidence})`);
}


/* ---- Format ------------------------------------------------------------ */
const W_ = plan.width, H_ = plan.height;
if (!W_ || !H_) E("width and height are required.");
if (!plan.duration || plan.duration <= 0) E("duration must be > 0.");
if (!plan.fps) W("fps missing — defaulting to 30.");
const known = { "9:16": [1080, 1920], "16:9": [1920, 1080], "1:1": [1080, 1080], "4:5": [1080, 1350] };
if (plan.format && known[plan.format]) {
  const [ew, eh] = known[plan.format];
  if (W_ !== ew || H_ !== eh) W(`format ${plan.format} expects ${ew}x${eh}, plan has ${W_}x${H_}.`); }
if (W_ % 2 || H_ % 2) E(`Canvas ${W_}x${H_} has odd dimensions — H.264 requires even.`);

/* ---- Audio ------------------------------------------------------------- */
if (plan.audio) {
  const a = join(dir, plan.audio);
  if (!existsSync(a)) E(`plan.audio points to ${plan.audio} but the file is missing.`);
  if (!existsSync(join(dir, "analysis", "audio.json"))) W("no analysis/audio.json — run `npm run analyze` so timing comes from the narration, not the script.");
} else N("No narration set. Faceless/silent render only.");

/* ---- Scene list -------------------------------------------------------- */
const scenes = plan.scenes || [];
if (!scenes.length) E("scenes is empty.");
/* Which component library applies is an ENGINE question, not a kit question.
 * Engine A draws cards from library/cards/; Engine B draws Fusion components
 * from resolve/fusion/components/. Validating one against the other rejects
 * every scene in the film — which is exactly what a naive shared preflight does. */
const isResolvePlan = Object.hasOwn(plan, "narration") || Object.hasOwn(plan, "slug");
const compDir = isResolvePlan
  ? join(dir, "../../resolve/fusion/components")
  : join(dir, "../../library/cards");
const compExt = isResolvePlan ? ".setting" : null;   // cards are directories

let knownComponents = new Set();
if (existsSync(compDir)) {
  if (compExt) {
    knownComponents = new Set(readdirSync(compDir)
      .filter((f) => f.endsWith(compExt)).map((f) => f.replace(/\.setting$/, "")));
  } else {
    knownComponents = new Set(readdirSync(compDir, { withFileTypes: true })
      .filter((e) => e.isDirectory()).map((e) => e.name));
  }
}
const libraryName = isResolvePlan ? "resolve/fusion/components/" : "library/cards/";

for (const s of scenes) {
  const name = s.component || s.card;
  if (name && knownComponents.size && !knownComponents.has(name))
    E(`scene '${s.id || "?"}' uses unknown component '${name}'. See ${libraryName}.`);
  if (s.at == null) E(`scene '${s.id || "?"}' has no 'at'. Use seconds, an anchor name, or {anchor,offset}.`);
  if (!s.data || typeof s.data !== "object") W(`scene '${s.id || "?"}' has no data — the card will render empty.`);
  const text = JSON.stringify(s.data || {});
  if (text.length < 12) W(`scene '${s.id || "?"}' data is nearly empty.`);
}

/* Resolved timing order */
const anchors = plan.anchors || {};
const resolve = (at) => {
  if (typeof at === "number") return at;
  if (typeof at === "string") return anchors[at] != null ? Number(anchors[at]) : NaN;
  if (at && typeof at === "object" && at.anchor) return (anchors[at.anchor] || 0) + (at.offset || 0);
  return NaN;
};
const timed = scenes.map((s) => ({ id: s.id, at: resolve(s.at) })).filter((x) => !isNaN(x.at));
timed.sort((a, b) => a.at - b.at);
for (let i = 1; i < timed.length; i++) {
  if (timed[i].at - timed[i - 1].at < 0.8)
    W(`'${timed[i - 1].id}' → '${timed[i].id}' is only ${(timed[i].at - timed[i - 1].at).toFixed(2)}s. Under 0.8s a card cannot land.`);
}
if (timed.length) {
  const last = timed[timed.length - 1];
  if (plan.duration && last.at < plan.duration - 12)
    W(`Last scene starts ${last.at.toFixed(1)}s but the video is ${plan.duration}s — ${(plan.duration - last.at).toFixed(0)}s on one card. Add a beat or an end card.`);
  if (timed[0].at > 0.6) E(`First scene starts at ${timed[0].at.toFixed(2)}s. The first 0.5s cannot be empty.`);
}
if (plan.duration && Math.max(...timed.map((t) => t.at), 0) >= plan.duration)
  E(`A scene starts at/after the end of the video (${plan.duration}s).`);

/* ---- Copy discipline ---------------------------------------------------- */
const long = [];
for (const s of scenes) {
  const d = s.data || {};
  const strings = [d.headline, d.title, d.text, d.sub, d.note, d.line].filter(Boolean);
  strings.forEach((t) => {
    const words = String(t).split(/\s+/).length;
    if (["statement", "hero", "quote", "versus", "chapter"].includes(s.card) && words > 22)
      long.push(`'${s.id}' (${s.card}) has ${words} words — too much for one card. Split it.`);
    if (["stat", "list", "compare", "process"].includes(s.card) && words > 34)
      long.push(`'${s.id}' (${s.card}) has ${words} words — reduce.`);
  });
}
long.forEach(W);

/* ---- Brand guards ------------------------------------------------------ */
const rawText = JSON.stringify(plan);
const hex = [...rawText.matchAll(/#([0-9a-fA-F]{6})\b/g)].map((m) => m[1].toLowerCase());
const tokenSet = new Set(["fbf3ee", "ffffff", "2e0d08", "7c5a50", "c02028", "8e1218", "a65d17"]);
const offPalette = [...new Set(hex.filter((h) => !tokenSet.has(h)))];
if (offPalette.length) W(`Custom colours in plan (${offPalette.map((h) => "#" + h).join(", ")}). Brand tokens only — use a style, not colour overrides.`);
if (/#(3b82f6|6366f1|8b5cf6|a855f7|06b6d4|22d3ee)/i.test(rawText)) E("Blue/purple gradient colour detected. Forbidden by the brand rules.");

/* ---- Captions ---------------------------------------------------------- */
if (plan.captions?.enabled) {
  if (!existsSync(join(dir, "align", "words.json"))) W("captions are on but align/words.json is missing — captions will not appear. Run `npm run align`.");
}

/* ---- Hook approval ------------------------------------------------------
   A marketing video does not get to render a hook nobody approved. If
   research/hooks.json exists, at least one candidate must pass the gate; if
   the project is marked as marketing, the research files must exist at all. */
const marketing = plan.marketing !== false;   // opt out explicitly with "marketing": false
const hooksFile = join(dir, "research", "hooks.json");
const audienceFile = join(dir, "research", "audience.md");
if (marketing) {
  if (!existsSync(hooksFile)) {
    W("no research/hooks.json — the hook was never engineered. See skills/hook-engineering/SKILL.md");
  } else if (!existsSync(audienceFile)) {
    W("research/hooks.json exists but research/audience.md does not — the hooks have no audience behind them.");
  } else {
    const hooks = readJson(hooksFile, { candidates: [] });
    const approvedId = hooks.approved;
    if (!approvedId) E("research/hooks.json records no approved hook. Run: npm run hook -- " + slug + " --gate");
    else {
      const h = (hooks.candidates || []).find((c) => c.id === approvedId);
      if (!h) E(`hooks.json says '${approvedId}' is approved but no such candidate exists.`);
      else {
        const { gateHook } = await import("./lib/hook.mjs");
        const g = gateHook(h);
        if (!g.pass) E(`approved hook '${approvedId}' no longer passes the gate: ${g.reasons.join("; ")}`);
        else N(`hook approved: ${approvedId} (${g.score}/100, ${h.family}) — "${String(h.spoken).slice(0, 60)}"`);
      }
    }
    /* The film must obey the hook it approved: the opening card should carry
       that line, otherwise the approved hook was decoration. */
    const h = (hooks.candidates || []).find((c) => c.id === approvedId);
    const first = (plan.scenes || []).slice().sort((a, b) => (a.at ?? 0) - (b.at ?? 0))[0];
    if (h && first) {
      const firstText = JSON.stringify(first.data || {});
      const keyWords = String(h.spoken || "").toLowerCase().match(/[a-z']{4,}/g) || [];
      const hits = keyWords.filter((w) => firstText.toLowerCase().includes(w));
      if (keyWords.length >= 4 && hits.length < Math.min(2, keyWords.length))
        W(`the first scene does not carry the approved hook's language ("${String(h.spoken).slice(0, 50)}…"). Either the hook changed or the opening did.`);
    }
  }
} else {
  N("marketing:false — hook gate and claim checks relaxed for this project.");
}

/* ---- Claim validation ---------------------------------------------------
   Numbers on screen are the fastest way to lose trust. Every stat-like value
   in the plan must carry a `source`. This applies to every project, not only
   marketing ones: a `stat` card is a claim whichever film it sits in. */
{
  const claims = [];
  const scan = (scene) => {
    const d = scene.data || {};
    const texts = [d.value, d.percent, d.headline, d.text, d.title, d.sub, d.note].filter((x) => x != null);
    const nums = texts.map(String).filter((t) => /\d/.test(t));
    if (nums.length && (["stat", "kpi-row", "bars", "donut"].includes(scene.card) || /₹|\bper\b|%|\blakh\b/i.test(nums.join(" ")))) {
      if (!d.source) claims.push(`'${scene.id}' (${scene.card}) shows a number with no source.`);
    }
  };
  (plan.scenes || []).forEach(scan);
  claims.forEach((c) => W(c + " Add data.source, or use a qualitative card."));
  const hedge = JSON.stringify(plan.scenes || []).match(/\b(guaranteed|proven to|100% (safe|effective)|instantly double|never fails)\b/i);
  if (hedge) E(`unsupportable claim in the plan: "${hedge[0]}". Never promise a guaranteed result.`);
}

/* ---- Sound design -------------------------------------------------------
   Catches, before a render: unknown effects, unlicensed ones, music, cues
   before the video starts or after it ends, cues that collide with each other,
   and the one thing that ruins a mix fastest — too many cues in a short film. */
const sfx = plan.sfx || {};
const cues = sfx.cues || [];
if (plan.audio && !cues.length) {
  N("No sound design. For a marketing delivery that is a gap — read skills/sound-design/SKILL.md.");
} else if (cues.length) {
  const catalog = loadCatalog();
  // A Resolve cue is placed by the planner and already carries the sound it
  // resolved to (`sound` + `scene` + `t`). Translating it here means the same
  // licence/music/level rules judge both schemas, instead of the Resolve path
  // being waved through because it failed to look like the old one.
  const cueSpec = {
    ...plan,
    sfx: {
      ...sfx,
      cues: cues.map((c) => (c.sound || c.file ? {
        id: c.id,
        sfx: c.sound || String(c.file).replace(/^files\//, "").replace(/\.[a-z0-9]+$/i, ""),
        at: c.t != null ? c.t : c.at,
        volume: c.gain_db,
      } : c)),
    },
  };
  const { cues: resolved, problems } = resolveCues(cueSpec, catalog, dir);
  problems.forEach(E);
  if (resolved.length) {
    for (const c of resolved) {
      if (c.at > (plan.duration || 0)) E(`cue '${c.id}' starts at ${c.at}s, after the video ends (${plan.duration}s).`);
      if (c.entry.category === "ambience" && c.volume > -28)
        W(`cue '${c.id}' is ambience at ${c.volume} dB — keep ambience at -28 dB or lower so it cannot read as music.`);
    }
    const amb = resolved.filter((c) => c.entry.category === "ambience");
    if (amb.length > 1) E(`${amb.length} ambience cues. One atmosphere per film at most.`);

    /* Density: an advertisement with an effect every half second is noise. */
    const perSec = resolved.length / Math.max(1, plan.duration);
    if (perSec > 0.5) W(`${resolved.length} cues in ${plan.duration}s (${(perSec * 60).toFixed(0)}/min). Beyond ~1 per 2s the effects become wallpaper.`);
    if (resolved.length > plan.duration / 2) W(`${resolved.length} cues for ${plan.duration}s — expect the mix to feel busy. Remove cues that do not mark a real event.`);

    /* Collisions: two effects starting within 60ms of each other on top of
       speech will smear. Overlap is legitimate, simultaneous onsets seldom are. */
    for (let i = 1; i < resolved.length; i++) {
      const gap = resolved[i].at - resolved[i - 1].at;
      if (gap < 0.06) W(`cues '${resolved[i - 1].id}' and '${resolved[i].id}' start ${(gap * 1000).toFixed(0)}ms apart — they will read as one event.`);
    }

    /* A cue with no written reason is a cue nobody justified. */
    const noReason = resolved.filter((c) => !c.purpose || String(c.purpose).trim().length < 8);
    if (noReason.length) W(`${noReason.length} cue(s) have no purpose: ${noReason.map((c) => c.id).join(", ")}. Write why each one exists, or cut it.`);

    /* The first 300ms carries the hook. An effect there must be intentional. */
    const opening = resolved.filter((c) => c.at < 0.3);
    if (opening.length) W(`cue(s) at ${opening.map((c) => c.at + "s").join(", ")} — anything inside the first 300ms competes with the hook's first word.`);

    const categories = [...new Set(resolved.map((c) => c.entry.category))];
    N(`sound design: ${resolved.length} cues across ${categories.join(", ")}${sfx.ducking === false ? " · ducking OFF" : " · ducking on"}`);
    if (resolved.length >= 4 && categories.length === 1) W(`every cue is '${categories[0]}' — the sound palette is monotone. Vary it or cut cues.`);
  }
}

/* ---- Composition -------------------------------------------------------
   The failure a scene-by-scene review cannot see: a film that is one
   composition repeated. A Resolve scene states its family directly; if it does
   not, the component manifest is the authority. */
const compMeta = {};
for (const f of existsSync(compDir) ? readdirSync(compDir).filter((f) => f.endsWith(".json") && !f.endsWith(".docs.json")) : []) {
  try { compMeta[f.replace(/\.json$/, "")] = JSON.parse(readFileSync(join(compDir, f), "utf8")); } catch {}
}
const familyOf = (s) => s.family || (compMeta[s.component] || {}).family || "typography";

/* Two `shot` scenes are not the same layout just because they share a family.
   A wide establishing frame and an 85mm detail are different compositions by
   construction — that is the whole point of a shot language. The layout
   signature therefore reads the directing decisions, and falls back to the
   family for cards that do not carry any. */
const layoutOf = (s) => {
  const d = s.data || {};
  if (!d.media) return familyOf(s);
  return ["footage", d.distance || "medium", d.place || "lower", d.subject
    ? (d.subject.x >= 0.5 ? "r" : "l") : "c"].join(":");
};
if (scenes.length >= 3) {
  const fams = scenes.map(familyOf);
  const layouts = scenes.map(layoutOf);
  const counts = fams.reduce((a, f) => ((a[f] = (a[f] || 0) + 1), a), {});
  const distinct = new Set(layouts).size;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  if (distinct < 3) E(`only ${distinct} distinct composition(s) across ${scenes.length} scenes — the film has one visual idea.`);
  else if (scenes.length >= 6 && distinct < 4) W(`${distinct} distinct compositions across ${scenes.length} scenes — aim for four or more.`);
  if (top && top[1] / scenes.length > 0.55) W(`'${top[0]}' is ${Math.round((top[1] / scenes.length) * 100)}% of the scenes — the composition is monotone.`);
  let run = 1;
  for (let i = 1; i < layouts.length; i++) {
    if (layouts[i] === layouts[i - 1]) {
      run++;
      if (run === 3) E(`three consecutive identical compositions (${scenes[i - 2].id || i - 1} → ${scenes[i].id || i}) — same family, distance and placement. Change one of them.`);
    } else run = 1;
  }
  N(`composition: ${Object.entries(counts).map(([k, v]) => `${k}×${v}`).join(" · ")} · ${distinct} distinct layouts`);
  // An opening component anywhere but first is a mistake, not a style choice.
  scenes.forEach((s, i) => {
    const fam = familyOf(s);
    const last = i === scenes.length - 1;
    if (!last && (fam === "brand" || /endcard|logo/.test(String(s.component || ""))))
      W(`'${s.id || i}' uses '${s.component || fam}' mid-film — it is built for the first or last frame.`);
  });
}


/* ---- Poster check -------------------------------------------------------
   The failure this project exists to prevent: a film that is a sequence of
   posters. Preflight runs at author time, so this is the cheapest place to say
   it. The rules live in lib/critique-rules.mjs so preflight, critique and
   deliver cannot disagree about what a poster film is. */
{
  const { planPosterFindings } = await import("./lib/critique-rules.mjs");
  const poster = planPosterFindings(plan);
  for (const f of poster) {
    E(`${f.what} ${f.fix}`);
  }
  if (!poster.length) {
    const real = (plan.scenes || []).filter((s) => {
      const d = s.data || {};
      const a = String(s.asset || d.media || d.image || d.video || d.still || "");
      return a && !/plate-/.test(a);
    }).length;
    N(`poster check: ${real}/${(plan.scenes || []).length} scenes carried by real media, layouts ${new Set((plan.scenes || []).map((s) => s.component || s.family)).size}`);
  }
}

/* ---- Narration sync -----------------------------------------------------
   Motion that accompanies narration is motion that lands with it. A scene
   either starts on a spoken word ({at: {word: "gap"}}) or on an anchor; a
   bare number is a guess that drifts the moment the voice is re-recorded.
   This gate makes the drift visible instead of silent. */
const words = loadWords(dir);
if (words.length) {
  const numeric = [];
  scenes.forEach((s, i) => {
    const at = s.at;
    const r = resolveSceneTime(at, plan, words);
    if (!Number.isFinite(r.at)) E(`scene '${s.id || i}' : ${r.why}`);
    else if (r.why === "number" && i > 0) numeric.push(`${s.id || i}@${r.at}s`);
    // An anchor word must actually be spoken inside the scene it starts.
    if (at && typeof at === "object" && (at.word || at.match || at.phrase)) {
      const nextAt = scenes[i + 1] ? resolveSceneTime(scenes[i + 1].at, plan, words).at : r.at + 2;
      if (!(nextAt > r.at)) E(`scene '${s.id || i}': its start (${r.at}s) is not before the next scene's (${nextAt}s) — an anchor is matching an earlier occurrence, add "from": <seconds>.`);
      const win = wordsIn(words, r.at - 0.02, Number.isFinite(nextAt) && nextAt > r.at ? nextAt : r.at + 2);
      const inner = at.word || at.match;
      const needle = String(inner || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").replace(/\u2019|'/g, "");
      if (inner && needle && !win.some((w) => w.norm.includes(needle))) {
        W(`scene '${s.id || i}' is anchored to "${inner}" but that word is not spoken inside the scene.`);
      }
    }
  });
  /* Anchor uniqueness: two different queries resolving to the same word is
     almost always a substring match, not an intention. */
  const seen = new Map();
  scenes.forEach((s, i) => {
    const r = resolveSceneTime(s.at, plan, words);
    if (!Number.isFinite(r.at)) return;
    const key = r.at.toFixed(2);
    const label = s.at && typeof s.at === "object" ? (s.at.word || s.at.match || s.at.phrase) : String(s.at);
    if (seen.has(key)) E(`scenes '${seen.get(key)}' and '${s.id || i}' both resolve to ${key}s — "${label}" is matching a fragment of another word or repeating an anchor.`);
    else seen.set(key, s.id || String(i));
  });
  if (!scenes.some((s) => s.at && typeof s.at === "object")) {
    W("every scene starts on a bare number — anchor the cuts to spoken words ({at: {word: \"...\"}}) or preflight cannot tell you when the voice drifts.");
  } else if (numeric.length) {
    N(`narration sync: ${scenes.length - numeric.length}/${scenes.length} scenes word- or anchor-anchored (bare numbers: ${numeric.join(", ")})`);
  } else {
    N(`narration sync: all ${scenes.length} scenes resolve to spoken words or anchors`);
  }
}

/* ---- Art direction ------------------------------------------------------
   A marketing film needs a written visual plan. This is the gate that makes
   "why does this scene look like this?" a question with an answer. */
if (marketing && !existsSync(join(dir, "visual-plan.json"))) {
  W(`no visual-plan.json — write the art direction per scene (skills/visual-storytelling/SKILL.md).`);
} else if (existsSync(join(dir, "visual-plan.json"))) {
  const vp = readJson(join(dir, "visual-plan.json"), {});
  const missing = (vp.scenes || []).filter((e) => !e.why_this_treatment || String(e.why_this_treatment).trim().length < 12);
  if (missing.length) W(`visual-plan.json: ${missing.length} scene(s) have no stated reason. Write why that treatment suits that beat.`);
}

/* ---- Report ------------------------------------------------------------ */
if (!errors.length && !warns.length) ok("clean.");
errors.forEach((m) => bad(m));
warns.forEach((m) => warn(m));
notes.forEach((m) => console.log(`  ${DIM("note")} ${m}`));
console.log(`\n  ${errors.length} error(s) · ${warns.length} warning(s)`);
if (errors.length) { console.log(`  ${DIM("Fix these before building the timeline.")}`); process.exit(STRICT ? 1 : 1); }
console.log(`  ${DIM(`Next: npm run demo -- --render`)}`);
