#!/usr/bin/env node
/* sfx — source, verify, preview and audit sound effects.
 *
 *   npm run sfx -- search "notification" [--source opengameart|mixkit] [--limit 8]
 *   npm run sfx -- fetch <asset-url> [--category notification] [--name "message ping"]
 *   npm run sfx -- list [--category ui]
 *   npm run sfx -- verify                 # licence + file + probe audit of the catalog
 *   npm run sfx -- audition [--id x]      # build one WAV that plays every effect, in order
 *   npm run sfx -- events <project>       # visual events a cue could land on
 *   npm run sfx -- report <project>       # the licence ledger for one project
 *
 * Licensing is never inferred from "it downloaded". The asset page is parsed for
 * its stated licence, that licence is checked against the policy table, and an
 * unknown or non-commercial licence is refused rather than guessed.
 */
import { join, basename, extname } from "node:path";
import { existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync } from "node:fs";
import { ROOT, projectDir, readJson, writeJson, ok, warn, bad, die, human, BOLD, DIM, ffmpeg } from "./lib/sh.mjs";
import {
  CATEGORIES, CATEGORY_NAMES, LICENCE_POLICY, licenceOk, isMusic, assertNoMusic,
  loadCatalog, saveCatalog, findEntry, SFX_DIR, FILES_DIR, probeAudio, sfxBudget, sceneTimeline,
} from "./lib/sfx.mjs";

const argv = process.argv.slice(2);
const cmd = argv[0];
const has = (f) => argv.includes(f);
const val = (f, d) => { const i = argv.indexOf(f); return i > -1 ? argv[i + 1] : d; };
const UA = "alomato-edit-kit/1.0 (sound design; contact alomato.auto@gmail.com)";

const die439 = (m) => die(m);

/* ---- helpers ------------------------------------------------------------ */
async function get(url, { timeout = 25000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(url, { headers: { "user-agent": UA, accept: "*/*" }, signal: ctrl.signal, redirect: "follow" });
    return r;
  } finally { clearTimeout(t); }
}

function slugify(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
}

async function download(url, dest) {
  const r = await get(url);
  if (!r.ok) die(`Download failed: HTTP ${r.status} for ${url}\n  ${r.status === 403 || r.status === 401 ? "The host refuses bots or needs a session. Find a direct file link, or pick another source." : ""}`);
  const type = r.headers.get("content-type") || "";
  if (/text\/html/i.test(type)) die(`That URL returned a web page, not audio (${type}).\n  Use the direct file link from the asset page, not the page itself.`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 1200) die(`Downloaded only ${buf.length} bytes — not a usable sound.`);
  mkdirSync(join(dest, ".."), { recursive: true });
  writeFileSync(dest, buf);
  return buf.length;
}

function strip(html) { return html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim(); }

/* ---- OpenGameArt ------------------------------------------------------- */
async function ogaSearch(query, limit) {
  const url = `https://opengameart.org/art-search-advanced?keys=${encodeURIComponent(query)}&field_art_type_tid%5B%5D=13`;
  const r = await get(url);
  if (!r.ok) die(`OpenGameArt search failed: HTTP ${r.status}`);
  const html = await r.text();
  const hits = [...html.matchAll(/href="(\/content\/[a-z0-9-]+)"[^>]*>([^<]{2,90})</gi)]
    .map((m) => ({ url: "https://opengameart.org" + m[1], title: strip(m[2]) }))
    .filter((h) => h.title && !h.url.includes("/content/faq"));
  const seen = new Set();
  return hits.filter((h) => (seen.has(h.url) ? false : seen.add(h.url))).slice(0, limit);
}

async function ogaAsset(url) {
  const r = await get(url);
  if (!r.ok) die(`Cannot read ${url}: HTTP ${r.status}`);
  const html = await r.text();
  const title = (html.match(/<title>([^<]+)<\/title>/i)?.[1] || "").replace(/\s*\|\s*OpenGameArt\.org\s*$/i, "").trim();
  const authorBlock = strip(html.match(/field-name-author-submitter([\s\S]{0,600})?/)?.[1] || "");
  const author = (authorBlock.match(/Author:\s*([A-Za-z0-9_.\- ]{2,60}?)\s+(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)/i)?.[1]
    || authorBlock.replace(/^.*?Author:\s*/i, "").split(/\s(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/)[0] || "").trim();
  const licences = [...html.matchAll(/license-name'>([^<]+)</g)].map((m) => m[1].trim());
  const files = [...new Set([...html.matchAll(/href="(https:\/\/opengameart\.org\/sites\/default\/files\/[^"]+\.(?:wav|mp3|ogg|flac))"/gi)].map((m) => m[1]))]
    .filter((f) => !/audio_preview|\/styles\//.test(f));
  const tags = strip(html.match(/field-name-field-art-tags([\s\S]{0,400})?/)?.[1] || "").split(/[\s,]+/).filter(Boolean).slice(0, 12);
  const desc = strip(html.match(/field-name-body([\s\S]{0,1200})?/)?.[1] || "")
    .replace(/^.*?field-label-hidden"?>\s*/i, "").replace(/File\(s\):.*$/, "").trim().slice(0, 240);
  return { title, author, licences, files, tags, desc, page: url };
}

/* ---- Mixkit ------------------------------------------------------------
   Mixkit serves each item with a stable numeric id; the grid carries the title
   and the preview URL together. We pair them by id, not by position, because
   the grid renders in a different order than the titles appear. */
async function mixkitPage(query, limit) {
  const r = await get(`https://mixkit.co/free-sound-effects/${encodeURIComponent(slugify(query))}/`);
  if (!r.ok) return [];
  const html = await r.text();
  /* Split on the item boundary rather than trying to match nested closing
     tags: every item is exactly one block between two markers. */
  const marks = [...html.matchAll(/<div class="item-grid__item">/g)].map((m) => m.index);
  const items = marks.map((start, i) => html.slice(start, i + 1 < marks.length ? marks[i + 1] : start + 4000));
  const out = [];
  for (const it of items) {
    const id = it.match(/data-audio-player-item-id-value="(\d+)"/)?.[1];
    const title = strip(it.match(/class="item-grid-card__title[^"]*"[^>]*>([\s\S]*?)</)?.[1] || "");
    const preview = it.match(/data-audio-player-preview-url-value="([^"]+)"/)?.[1];
    const dur = it.match(/data-test-id="duration"[^>]*>\s*([\d:]+)/)?.[1] || "";
    if (id && preview) out.push({ id, title: title || `mixkit-${id}`, preview, dur, url: `https://mixkit.co/free-sound-effects/${slugify(query)}/` });
  }
  /* Dedupe by id, keep order, cap. */
  const seen = new Set();
  return out.filter((o) => (seen.has(o.id) ? false : seen.add(o.id))).slice(0, limit);
}

/* Fetch an individual Mixkit item by its numeric id, discovered on a category
   page. The category page is the recorded source of record. */
async function mixkitAsset(categoryUrl, id) {
  const cat = new URL(categoryUrl).pathname.split("/").filter(Boolean).pop();
  const hits = await mixkitPage(cat, 60);
  const hit = hits.find((h) => h.id === String(id));
  if (!hit) die(`Mixkit id ${id} not found on ${categoryUrl}. Run  npm run sfx -- search "${cat}" --source mixkit  to list ids.`);
  return { title: hit.title, files: [hit.preview], page: categoryUrl, dur: hit.dur };
}

async function mixkitSearch(query, limit) {
  const hits = await mixkitPage(query, limit);
  return hits.map((h) => ({ title: `${h.title}${h.dur ? ` (${h.dur})` : ""}`, url: h.url, preview: h.preview, direct: true, id: h.id }));
}

/* ---- fetch ------------------------------------------------------------- */
async function cmdFetch() {
  const target = argv[1];
  if (!target) die("Usage: npm run sfx -- fetch <asset-page-url|direct-audio-url> [--category ui] [--name \"...\"]");
  const category = val("--category", "");
  if (!CATEGORY_NAMES.includes(category)) die(`--category must be one of: ${CATEGORY_NAMES.join(", ")}`);

  const catalog = loadCatalog();
  const isOGA = /opengameart\.org\/content\//.test(target);
  const mixkitId = val("--id", "") || (target.match(/^mixkit:(\d+)$/) || [])[1];
  const isMixkitPage = /mixkit\.co\/free-sound-effects\//.test(target) && !mixkitId;
  const directFile = /\.(wav|mp3|ogg|flac)(\?|$)/i.test(target);

  let name = val("--name", "");
  let files = [];
  let licence = "", author = "", page = target, licenceUrl = "", source = "";
  let desc = "";

  if (isOGA) {
    source = "opengameart";
    const a = await ogaAsset(target);
    name = name || a.title;
    files = a.files;
    author = a.author;
    desc = a.desc;
    licence = a.licences[0] || "";
    if (!a.licences.length) die(`No licence stated on ${target}. Do not use it.`);
    if (a.licences.length > 1) warn(`Multiple licences listed (${a.licences.join(", ")}) — using the first, which is the most permissive choice offered. Verify by eye.`);
    licenceUrl = /cc0/i.test(licence) ? "http://creativecommons.org/publicdomain/zero/1.0/"
      : /by/i.test(licence) ? "https://creativecommons.org/licenses/by/4.0/" : "";
  } else if (mixkitId) {
    source = "mixkit";
    const catUrl = /mixkit\.co\/free-sound-effects\//.test(target) ? target : val("--category-page", "");
    if (!catUrl) die(`Mixkit items need their category page for provenance:\n  npm run sfx -- fetch mixkit:${mixkitId} --category transition --category-page https://mixkit.co/free-sound-effects/whoosh/`);
    const a = await mixkitAsset(catUrl, mixkitId);
    name = name || a.title;
    files = a.files;
    page = catUrl;
    licence = "Mixkit Free License";
    author = "Mixkit (Envato)";
    licenceUrl = "https://mixkit.co/license/#sfxFree";
    desc = "Mixkit free sound effect.";
  } else if (directFile) {
    /* A bare file URL carries no licence metadata. That is exactly the case the
       brief warns about: downloadable is not the same as usable. */
    die(`A direct file URL states no licence: ${target}\n` +
        `  Downloadable ≠ licensed. Fetch from an asset page that states its licence:\n` +
        `    · OpenGameArt: https://opengameart.org/content/<slug>\n` +
        `    · Mixkit:      https://mixkit.co/free-sound-effects/<category>/\n` +
        `  If you are certain of the rights, state them explicitly:\n` +
        `    npm run sfx -- fetch <url> --category ui --licence "CC0" --author "You" --page <source-page>`);
  } else {
    die(`Unrecognised source: ${target}\n  Supported: opengameart.org/content/… , mixkit.co/free-sound-effects/…`);
  }

  if (!files.length) die(`No downloadable audio file found on ${target}. Pick another asset.`);

  /* Explicit overrides exist for cases where the page is behind a session but
     the agent has verified rights another way. They are never the default. */
  if (has("--licence")) licence = val("--licence");
  if (has("--author")) author = val("--author");
  if (has("--page")) page = val("--page");

  const lic = licenceOk({ licence });
  if (!lic.ok) die(`Refusing to add "${name}": ${lic.why}.\n  Nothing unlicensed goes into the library.`);
  if (isMusic({ name, licence, description: desc, category })) die(`Refusing to add "${name}": that is music or a music-like asset. Music is forbidden in Alomato videos.`);

  const id = slugify(val("--id", name) || basename(files[0], extname(files[0])));
  const ext = (extname(files[0]) || ".wav").toLowerCase();
  const rel = join("files", category, `${id}${ext}`);
  const dest = join(SFX_DIR, rel);
  console.log(`${BOLD("Fetching")} ${DIM(page)}`);
  const bytes = await download(files[0], dest);

  const probe = probeAudio(dest);
  if (!probe) { rmSync(dest, { force: true }); die(`The downloaded file is not decodable audio. Deleted; pick another asset.`); }
  if (probe.duration < 0.02) { rmSync(dest, { force: true }); die(`Sound is ${probe.duration.toFixed(3)}s — that is a single sample burst, not an effect. Deleted.`); }
  if (probe.duration > 8 && category !== "ambience") {
    rmSync(dest, { force: true });
    die(`${probe.duration.toFixed(1)}s is too long for a designed effect in a short-form ad (limit 8s).\n` +
        `  Long audio is usually music, or a recording you should be cutting. Nothing added.`);
  }
  if (probe.duration > 45) { rmSync(dest, { force: true }); die(`Ambience of ${probe.duration.toFixed(0)}s exceeds the 45s cap. Deleted.`); }

  const entry = {
    id,
    name: name || id,
    category,
    file: rel,
    source,
    page,
    licence,
    licence_url: licenceUrl || undefined,
    author: author || undefined,
    commercial_use: true,
    attribution_required: !!lic.attribution,
    downloaded: new Date().toISOString().slice(0, 10),
    duration: +probe.duration.toFixed(3),
    sample_rate: probe.sampleRate,
    channels: probe.channels,
    codec: probe.codec,
    bytes,
    gain: CATEGORIES[category].gain,
    description: desc || undefined,
    tags: [],
  };

  const existing = catalog.entries.findIndex((e) => e.id === id);
  if (existing > -1) { catalog.entries[existing] = entry; warn(`Replaced existing entry '${id}'.`); }
  else catalog.entries.push(entry);
  saveCatalog(catalog);

  ok(`added ${BOLD(entry.id)} → library/sfx/${rel} (${human(bytes)}, ${probe.duration.toFixed(2)}s, ${probe.sampleRate}Hz ${probe.channels}ch)`);
  console.log(`  ${DIM("licence")} ${licence}${lic.attribution ? "  ⚠ attribution required — put the credit in the video description" : "  (no attribution required)"}`);
  if (author) console.log(`  ${DIM("author")}  ${author}`);
}

/* ---- search ------------------------------------------------------------ */
async function cmdSearch() {
  const q = argv[1];
  if (!q) die('Usage: npm run sfx -- search "notification ping" [--source opengameart|mixkit] [--limit 8]');
  const limit = parseInt(val("--limit", "8"), 10);
  const src = val("--source", "both");
  const catalogue = loadCatalog();
  console.log(`${BOLD("Search")} ${q}`);

  if (src === "both" || src === "opengameart") {
    const hits = await ogaSearch(q, limit);
    console.log(`\n  ${BOLD("OpenGameArt")} ${DIM(`(${hits.length})`)}`);
    for (const h of hits) console.log(`   · ${h.title}\n     ${DIM(h.url)}`);
    if (!hits.length) console.log(`   ${DIM("no results")}`);
  }
  if (src === "both" || src === "mixkit") {
    const hits = await mixkitSearch(q, limit);
    console.log(`\n  ${BOLD("Mixkit")} ${DIM(`(${hits.length})`)}`);
    for (const h of hits) console.log(`   · ${h.title}\n     ${DIM(h.url)}`);
    if (!hits.length) console.log(`   ${DIM("no results on the " + slugify(q) + " category page — try another word")}`);
  }
  console.log(`\n  ${DIM("Already in the library:")}`);
  const local = catalogue.entries.filter((e) => (e.name + " " + (e.tags || []).join(" ")).toLowerCase().includes(q.toLowerCase()));
  if (!local.length) console.log(`   ${DIM("none — check the catalogue first: npm run sfx -- list")}`);
  local.forEach((e) => console.log(`   ✓ ${e.id}  ${DIM(`${e.category} · ${e.licence}`)}`));
  console.log(`\n  ${DIM("Next: npm run sfx -- fetch <asset page URL> --category <" + CATEGORY_NAMES.join("|") + ">")}`);
}

/* ---- list -------------------------------------------------------------- */
function cmdList() {
  const cat = val("--category", "");
  const c = loadCatalog();
  const rows = c.entries.filter((e) => !cat || e.category === cat);
  if (!rows.length) { console.log(`  ${DIM("catalog is empty — npm run sfx -- search <query>")}`); return; }
  console.log(`${BOLD("SFX catalog")}  ${DIM(`${rows.length} entries · ${human(sfxBudget())} on disk`)}`);
  for (const cat of CATEGORY_NAMES) {
    const inCat = rows.filter((e) => e.category === cat);
    if (!inCat.length) continue;
    console.log(`\n  ${BOLD(CATEGORIES[cat].label)} ${DIM("— " + CATEGORIES[cat].what)}`);
    for (const e of inCat) {
      const lic = licenceOk(e);
      const flag = lic.ok ? (lic.attribution ? "CC-BY" : "✓") : "✗";
      console.log(`   ${flag} ${e.id.padEnd(26)} ${e.duration.toFixed(2)}s  ${String(e.gain).padStart(4)}dB  ${DIM(e.licence)}`);
    }
  }
}

/* ---- verify ------------------------------------------------------------ */
function cmdVerify() {
  const c = loadCatalog();
  let errors = 0;
  console.log(`${BOLD("SFX licence & file audit")}`);
  if (!c.entries.length) { console.log(`  ${DIM("catalog empty")}`); return; }
  for (const e of c.entries) {
    const lic = licenceOk(e);
    const abs = join(SFX_DIR, e.file);
    const probs = [];
    if (!lic.ok) probs.push(lic.why);
    if (!existsSync(abs)) probs.push("file missing on disk");
    else {
      const p = probeAudio(abs);
      if (!p) probs.push("not decodable");
      else if (Math.abs(p.duration - e.duration) > 0.05) probs.push(`duration drift (catalog ${e.duration}s, file ${p.duration.toFixed(3)}s)`);
    }
    if (isMusic(e)) probs.push("MUSIC — forbidden");
    if (!e.page) probs.push("no source page recorded");
    if (probs.length) { errors++; bad(`${e.id}: ${probs.join("; ")}`); }
    else ok(`${e.id.padEnd(26)} ${e.licence}${lic.attribution ? " (attribution)" : ""}`);
  }
  console.log(`\n  ${errors ? errors + " problem(s)" : "all entries licensed, present and decodable"}`);
  if (errors) process.exit(1);
}

/* ---- audition ---------------------------------------------------------- */
function cmdAudition() {
  const only = val("--id", "");
  const c = loadCatalog();
  const rows = c.entries.filter((e) => !only || e.id === only);
  if (!rows.length) die("nothing to audition");
  const outDir = join(SFX_DIR, "auditions");
  mkdirSync(outDir, { recursive: true });
  /* Build one WAV: each effect, 0.6s of silence, then a spoken-free slate order.
     A single file is faster to review than N players. */
  const parts = [];
  const filter = [];
  rows.forEach((e, i) => {
    const abs = join(SFX_DIR, e.file);
    filter.push(`[${i}:a]aresample=48000,aformat=channel_layouts=mono,adelay=${1200 + i * 1600}|${1200 + i * 1600}[a${i}]`);
  });
  const mixIn = rows.map((_, i) => `[a${i}]`).join("");
  const total = rows.length * 1600 / 1000 + 1.5;
  const args = ["-y"];
  rows.forEach((e) => args.push("-i", join(SFX_DIR, e.file)));
  args.push(
    "-filter_complex",
    `${filter.join(";")};${mixIn}amix=inputs=${rows.length}:normalize=0[m]`,
    "-map", "[m]", "-t", String(total),
    "-ar", "48000", "-ac", "1",
    join(outDir, only ? `audition-${slugify(only)}.wav` : "audition-all.wav")
  );
  ffmpeg(args);
  const out = join(outDir, only ? `audition-${slugify(only)}.wav` : "audition-all.wav");
  ok(`audition → ${out.replace(ROOT + "/", "")}`);
  console.log(`  ${DIM("one effect every 1.6s, in catalogue order:")}`);
  rows.forEach((e, i) => console.log(`   ${(1.2 + i * 1.6).toFixed(1)}s  ${e.id}`));
}

/* ---- events ------------------------------------------------------------ */
function cmdEvents() {
  const slug = argv[1];
  const dir = projectDir(slug);
  const plan = readJson(join(dir, "plan.json"));
  const scenes = sceneTimeline(plan);
  console.log(`${BOLD(`Visual events · ${slug}`)}  ${DIM("moments a cue can attach to")}`);
  for (const s of scenes) {
    const d = s.data || {};
    const bits = [];
    if (d.rows || d.app?.rows) bits.push("rows appear one by one");
    if (d.steps) bits.push(`${d.steps.length} steps draw in`);
    if (d.parts) bits.push(`${d.parts.length} mechanism parts`);
    if (d.items) bits.push(`${d.items.length} list items`);
    if (d.value != null) bits.push("counter runs");
    if (d.action) bits.push("button pill");
    if (d.events) bits.push(`${d.events.length} timeline events`);
    if (d.nodes) bits.push("loop packet travels");
    if (d.series) bits.push("bars grow");
    if (d.percent != null) bits.push("donut arc sweeps");
    console.log(`  ${s.at.toFixed(2).padStart(6)}s  ${s.id.padEnd(14)} ${s.card.padEnd(12)} ${DIM(bits.join(" · ") || "static statement")}`);
  }
  console.log(`\n  ${DIM("Cues land on these times (or +0.2–0.6s after a card starts, where the element actually appears).")}`);
}

/* ---- report ------------------------------------------------------------ */
function cmdReport() {
  const slug = argv[1];
  const dir = projectDir(slug);
  const plan = readJson(join(dir, "plan.json"));
  const c = loadCatalog();
  const cues = plan.sfx?.cues || [];
  console.log(`${BOLD(`Sound design ledger · ${slug}`)}  ${DIM(`${cues.length} cues`)}`);
  if (!cues.length) { console.log(`  ${DIM("no cues — plan.sfx.cues is empty")}`); return; }
  const rows = [];
  for (const cue of cues) {
    const e = findEntry(c, cue.sfx || cue.id);
    if (!e) { bad(`${cue.id}: unknown sfx '${cue.sfx || cue.id}'`); continue; }
    rows.push({ t: typeof cue.at === "number" ? cue.at : NaN, cue, e });
  }
  rows.sort((a, b) => a.t - b.t);
  let attribution = false;
  for (const { t, cue, e } of rows) {
    const lic = licenceOk(e);
    if (lic.attribution) attribution = true;
    console.log(`  ${isNaN(t) ? "  ?  " : t.toFixed(2).padStart(6)}s  ${cue.id.padEnd(18)} ${e.name.padEnd(26)} ${DIM(e.category)}  ${lic.ok ? lic.ok && (lic.attribution ? "CC-BY" : "✓") : "✗ " + lic.why}`);
    if (cue.purpose) console.log(`           ${DIM("purpose: " + cue.purpose)}`);
  }
  if (attribution) {
    console.log(`\n  ${BOLD("Attribution required.")} Add to the video description:`);
    rows.filter(({ e }) => licenceOk(e).attribution).forEach(({ e }) => console.log(`   · "${e.name}" by ${e.author || "unknown"} — ${e.licence} (${e.page})`));
  } else {
    console.log(`\n  ${DIM("No attribution obligations — every cue is CC0 or Mixkit-licensed.")}`);
  }
  const music = rows.filter(({ e }) => isMusic(e));
  if (music.length) bad(`MUSIC DETECTED: ${music.map((m) => m.e.id).join(", ")} — remove before rendering.`);
}

/* ---- dispatch ---------------------------------------------------------- */
switch (cmd) {
  case "search": await cmdSearch(); break;
  case "fetch": await cmdFetch(); break;
  case "list": cmdList(); break;
  case "verify": cmdVerify(); break;
  case "audition": cmdAudition(); break;
  case "events": cmdEvents(); break;
  case "report": cmdReport(); break;
  default:
    console.log(`${BOLD("npm run sfx --")} <command>

  search "<query>" [--source opengameart|mixkit] [--limit 8]
  fetch <asset-page-url> --category <${CATEGORY_NAMES.join("|")}> [--name "..."]
  list [--category ui]
  verify                       licence, file and probe audit of the whole catalog
  audition [--id x]            one WAV playing every effect, in order
  events <project>             visual events a cue can land on
  report <project>             licence ledger for the project's cues

  Read skills/sound-design/SKILL.md before using any of this.`);
}
