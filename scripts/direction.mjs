#!/usr/bin/env node
/* direction — author, validate and hand off THIS project's colour + brand.

   There is no style library. This command does not search, rank or list preset
   looks, because a film's visual identity is not something to pick from a
   catalogue — and a direction does not carry one. It carries exactly what may
   be predefined: the colour spec and the brand requirements.

   Modes:
     direction --scaffold <project>   write an EMPTY direction.json (the colour
                                      and brand questions, not answers)
     direction --check <project>      validate the mechanism (readability, brand
                                      accent, the Indic rule)
     direction --brief <project>      print THE CREATIVE HANDOFF — the ten
                                      items the video-generating agent receives
     direction --show <project>       print the direction as stored

   Exits non-zero when the palette cannot physically work, so a film is never
   rendered on an unreadable palette.

   Usage: node scripts/direction.mjs <project> [--scaffold|--check|--brief|--show]
*/
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, ok, warn, bad as fail, die, BOLD, DIM } from "./lib/sh.mjs";
import {
  validateDirection, scaffoldDirection, contrast, REQUIRED_COLOUR_ROLES,
} from "../library/motion/direction.js";

const argv = process.argv.slice(2);
const mode = argv.find((a) => a.startsWith("--")) || "--check";
const slug = argv.find((a) => !a.startsWith("--"));
if (!slug || slug === mode) die("Usage: node scripts/direction.mjs <project> [--scaffold|--check|--brief|--show]");

const dir = join(ROOT, "projects", slug);
if (!existsSync(dir)) die(`no project "${slug}" in projects/`);

const readJson = (p, fb = null) => {
  try { return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fb; } catch { return fb; }
};

const dirPath = join(dir, "direction.json");
const planPath = join(dir, "plan.json");
const plan = readJson(planPath, null) || readJson(join(dir, "project.json"), null);
const brief = readJson(join(dir, "creative-brief.json"), null);

const bundled = new Set();
try {
  for (const f of readdirSync(join(ROOT, "brand", "fonts"))) {
    const m = f.match(/^([A-Za-z]+)/);
    if (m) bundled.add(m[1].replace(/([a-z])([A-Z])/g, "$1 $2"));
  }
} catch { /* fonts dir is optional for validation */ }
/* the bundled set is the family prefixes of the files: PlusJakartaSans → Plus Jakarta Sans */
bundled.add("Plus Jakarta Sans");
bundled.add("Noto Sans Malayalam");

/* Which direction object applies: a file wins, then an inline plan.direction. */
const fromPlan = plan && plan.direction && typeof plan.direction === "object" ? plan.direction : null;
const fromFile = readJson(dirPath, null);
const direction = fromFile || fromPlan;

/* The narration script, wherever this project keeps it. */
function findScript() {
  const candidates = [];
  try {
    for (const f of readdirSync(dir)) {
      if (/\.(txt|md)$/i.test(f) && /script/i.test(f)) candidates.push(join(dir, f));
    }
    for (const sub of ["script", "scripts"]) {
      const p = join(dir, sub);
      if (existsSync(p)) {
        for (const f of readdirSync(p)) if (/\.(txt|md)$/i.test(f)) candidates.push(join(p, f));
      }
    }
  } catch { /* no script yet */ }
  for (const c of candidates) {
    try {
      const t = readFileSync(c, "utf8").trim();
      if (t.length > 40) return { path: c.replace(ROOT + "/", ""), text: t };
    } catch { /* unreadable */ }
  }
  return null;
}

if (mode === "--scaffold") {
  if (fromFile) {
    fail(`projects/${slug}/direction.json already exists — edit it, or delete it to start again.`);
    process.exit(1);
  }
  const d = scaffoldDirection(slug, brief || {});
  writeFileSync(dirPath, JSON.stringify(d, null, 2) + "\n");
  ok(`wrote projects/${slug}/direction.json — empty, with the colour and brand questions on it`);
  console.log(`
  Colour and brand only. Everything else about the picture is the video
  agent's to invent from the creative brief — this sheet must never ask
  what the film looks like.

    colour.background     the field the film sits on
    colour.primary        the colour the film works in — type, lines, marks
    colour.secondary      the supporting colour
    colour.accent         the emphasis colour (brand-legal: red or gold range)
    colour.highlight      the rare light note
    colour.shadow         the shadow treatment colour
    colour.contrast       the overall contrast the film works at, and why
    colour.relationships  how these colours may and may not combine
    colour.brand          the locked brand colours, hexes
    colour.shifts         optional: when the ground changes, and why
    brand.logo            where the mark lives, and where it must never sit
    brand.typography      the faces the brand allows + the Indic rule
    brand.boundaries      what this film must never do
    quality               what an exceptional result of THIS film feels like

  Then:  npm run direction -- ${slug} --check`);
  process.exit(0);
}

if (!direction) {
  fail(`no direction for "${slug}" — author projects/${slug}/direction.json (npm run direction -- ${slug} --scaffold)`);
  console.log(`${DIM("A film without a direction renders on brand defaults: one look, whatever the brief said.")}`);
  process.exit(1);
}

if (mode === "--show") {
  console.log(JSON.stringify(direction, null, 2));
  process.exit(0);
}

if (mode === "--check") {
  const res = validateDirection(direction, { bundledFonts: bundled });
  if (!res.ok) {
    console.error(`${BOLD("Direction rejected")} — ${res.problems.length} problem(s):\n`);
    for (const p of res.problems) console.error(`  ✗ ${p}`);
    console.error(`\nA palette that cannot be read is not a style, it is a bug. Fix these, then re-check.`);
    process.exit(1);
  }
  /* The one check that is about the film, not the mechanism: the prose must
     not be a restatement of empty adjectives. A direction that only says
     "premium, modern, clean" has chosen nothing. */
  const hollow = /\b(modern|clean|sleek|professional|engaging|compelling|innovative|dynamic|seamless|premium feel|visually stunning)\b/i;
  const prose = [direction.colour && direction.colour.contrast,
    direction.colour && direction.colour.relationships,
    direction.quality].filter(Boolean).join(" ");
  if (hollow.test(prose)) {
    warn("the direction leans on empty words (modern/clean/premium/…) — say the specific thing instead");
  }
  const c = direction.colour || {};
  const ratio = c.primary && c.background ? contrast(c.primary, c.background) : null;
  ok(`direction valid — ${REQUIRED_COLOUR_ROLES.filter((r) => c[r]).join(" · ")}`);
  console.log(`  ${DIM(`background ${c.background} · primary ${c.primary}${ratio ? ` (${ratio.toFixed(1)}:1)` : ""} · accent ${c.accent}`)}`);
  console.log(`  ${DIM(`contrast: ${String(c.contrast || "").slice(0, 72)}`)}`);
  process.exit(0);
}

if (mode === "--brief") {
  /* THE HANDOFF. Exactly ten items — everything the video-generating agent
     receives, and nothing about how to picture any of it. Concise on purpose:
     the message, the brand, the colour, the format, the bar. The rest is the
     agent's to invent. */
  const c = direction.colour || {};
  const b = brief || {};
  const brand = direction.brand || {};
  const typo = brand.typography || {};
  const idea = b.centralIdea || (direction._briefEcho && direction._briefEcho.centralIdea) || "";
  const aud = b.audience || (direction._briefEcho && direction._briefEcho.audience) || "";
  const emo = (b.objective && b.objective.emotional) || (direction._briefEcho && direction._briefEcho.emotional) || "";
  const script = findScript();
  const obj = b.objective || {};
  const psy = b.audiencePsychology || {};

  const colourLines = [
    `- background \`${c.background || "—"}\` · primary \`${c.primary || "—"}\` · secondary \`${c.secondary || "—"}\``,
    `- accent \`${c.accent || "—"}\` · highlight \`${c.highlight || "—"}\` · shadow \`${c.shadow || "—"}\``,
    c.surface ? `- surface \`${c.surface}\`` : "",
    `- overall contrast: ${c.contrast || "—"}`,
    `- colour relationships: ${c.relationships || "—"}`,
    `- locked brand colours: ${(Array.isArray(c.brand) ? c.brand : []).map((h) => `\`${h}\``).join(" · ") || "—"}`,
    Array.isArray(c.shifts) && c.shifts.length
      ? c.shifts.map((s) => `- ground shift at ${s.at}: \`${s.to}\` — ${s.why || ""}`).join("\n")
      : "",
  ].filter(Boolean);

  const brandLines = [
    `- logo: ${brand.logo || "—"}`,
    `- typography: ${(Array.isArray(typo.families) ? typo.families : []).join(", ") || "—"} — Indic rule: ${typo.indicRule || "—"}`,
    `- this film must never: ${Array.isArray(brand.boundaries) && brand.boundaries.length ? brand.boundaries.join("; ") : "—"}`,
    `- repo-wide: no religious symbolism; no music; narration and event cues only; every on-screen number traces to a source`,
  ];

  const fmt = plan || {};
  const fmtLines = [
    `- ${fmt.width || 1080}×${fmt.height || 1920} · ${fmt.fps || 30} fps · ${fmt.duration || "—"} s · ${fmt.format || "—"}`,
    `- safe area: 136px @1920×1080 · 72px × 150px @1080×1920`,
    `- narration file: ${fmt.audio && fmt.audio.file ? fmt.audio.file : "none yet"}${fmt.captions && fmt.captions.enabled ? " · captions on" : ""}`,
  ];

  const lines = [
    `# Creative brief — ${slug}`,
    ``,
    `This is everything you receive. What the video looks like is yours to decide:`,
    `what the audience sees, what visual concepts fit, what environments exist,`,
    `whether objects appear at all, whether geometric abstraction is appropriate,`,
    `2D / 3D / footage / simulation / hybrid, camera, how ideas develop, transitions,`,
    `continuity, variety, emotional compulsion — none of it is prescribed here.`,
    `Colour and brand below are fixed. The message below is the job. The film is yours.`,
    ``,
    `## 1. What this video is about`,
    `${b.client || "—"} — ${b.product || "the product"}`,
    `${idea || "(state the film's central claim)"}`,
    ``,
    `## 2. What it must communicate`,
    `Belief it must leave: ${b.belief || "—"}`,
    `Insight it speaks from: ${b.insight || "—"}`,
    `It argues against: ${b.tension || "—"}`,
    b.hook ? `Opens on: ${b.hook}` : "",
    b.hookIdea ? `The opening proves: ${b.hookIdea}` : "",
    ``,
    `## 3. Who it is for`,
    `${aud || "(who this is for)"}`,
    psy.attentionTrigger ? `What makes them look up: ${psy.attentionTrigger}` : "",
    psy.wrongBelief ? `What they believe that is wrong: ${psy.wrongBelief}` : "",
    ``,
    `## 4. What they should feel`,
    `${emo || "(what the viewer should feel)"}`,
    ``,
    `## 5. What it should achieve`,
    `${obj.intellectual || "(what they should understand and do after watching)"}`,
    ``,
    `## 6. The narration, and what it means`,
    script ? `${script.text}` : `(script file not found — write it in projects/${slug}/)`,
    script ? `\nSource: ${script.path}` : "",
    b.sound ? `\nHow it is spoken: ${typeof b.sound === "string" ? b.sound : Object.entries(b.sound).map(([k, v]) => `${k}: ${v}`).join(" · ")}` : "",
    b.belief ? `\nWhat the narration is for: to leave this true — "${b.belief}"` : "",
    ``,
    `## 7. Brand requirements`,
    ...brandLines,
    ``,
    `## 8. Colour direction`,
    ...colourLines,
    ``,
    `## 9. Output format and technical requirements`,
    ...fmtLines,
    ``,
    `## 10. Required quality level`,
    `${direction.quality || "(what an exceptional result feels like)"}`,
  ];
  console.log(lines.join("\n").replace(/\n{3,}/g, "\n\n"));
  process.exit(0);
}

/* Default: check. */
console.error(`unknown mode ${mode}`);
process.exit(2);
