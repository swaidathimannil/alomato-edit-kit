#!/usr/bin/env node
/* check-speech-script — guard the Google AI Studio Generate Speech hand-off.
   The narration file must be paste-ready: angle-bracket tags preserved,
   no visual directions, no markdown that would be read aloud.

   Usage: node scripts/check-speech-script.mjs <project> [--file GOOGLE-AI-STUDIO-SCRIPT.txt]
*/
import { join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { projectDir, ok, warn, bad, die, BOLD, DIM } from "./lib/sh.mjs";

const slug = process.argv[2];
const dir = projectDir(slug);
const fFlag = process.argv.indexOf("--file");
const rel = fFlag > -1 ? process.argv[fFlag + 1] : "GOOGLE-AI-STUDIO-SCRIPT.txt";
const file = join(dir, rel);
if (!existsSync(file)) die(`Missing projects/${slug}/${rel}.\n  Read docs/GOOGLE-AI-STUDIO-GENERATE-SPEECH.md and write it.`);

const raw = readFileSync(file, "utf8");
const errors = [], warns = [], notes = [];
const E = (m) => errors.push(m), W = (m) => warns.push(m);

console.log(`${BOLD(`Alomato · speech script check`)}  ${DIM(rel)}`);

/* 1. Square-bracket tags must not exist. They are the single most common
      corruption of a Generate Speech script. */
const square = [...raw.matchAll(/\[[a-zA-Z][^\]]{0,24}\]/g)].map((m) => m[0]);
if (square.length) E(`Square-bracket tags found: ${[...new Set(square)].join(" ")} — Generate Speech needs ANGLE brackets, e.g. <short pause>.`);

/* 2. Angle-bracket tags: report what will be performed. */
const tags = [...raw.matchAll(/<([^<>\n]{1,32})>/g)].map((m) => m[1].trim().toLowerCase());
const unique = [...new Set(tags)];
const VERIFIED = new Set(["argh","breath","heavy breath","exhales","cackle","cheer","chuckle","chuckles",
  "cough","cry","gasp","giggle","groan","growl","grunt","grr","hiss","laugh","laughter","moan","pant",
  "pff","phew","scream","shout","shriek","sigh","sighs","sneeze","snicker","snort","sob","throat-clearing",
  "tsk","whimper","whispers","whispering","yawn","short pause","long pause"]);
const unverified = unique.filter((t) => !VERIFIED.has(t));
if (unique.length) notes.push(`Inline tags: ${unique.map((t) => `<${t}>`).join(" ")} (${tags.length} total)`);
if (unverified.length) W(`These tags are not in the documented inline set: ${unverified.map((t) => `<${t}>`).join(" ")}.
     Inline tags are for momentary VOCAL events only. Sustained emotions (curious, serious, excited)
     belong in the Style field of the AI Studio panel, not inline. See the doc.`);
if (!unique.length) W("No inline tags at all. If the piece needs emphasis, a <short pause> or <breath> earns it far more than punctuation alone.");

/* 3. Visual contamination */
const visual = [
  [/\b(scene|shot|cut to|b-roll|broll|camera|close-up|wide shot|pan|zoom|fade in|title card|lower third)\b/i, "visual/camera direction"],
  [/\b(SFX|voiceover|VO:|MUSIC|music bed|underscore)\b/i, "production label"],
  [/^\s*#{1,6}\s/m, "markdown heading (will be read aloud)"],
  [/^\s*[-*•]\s/m, "bullet list (will be read aloud)"],
  [/\*\*/ , "markdown bold"],
  [/\|\s*[A-Z]/ , "table row"],
  [/^\s*[A-Z][A-Z ]{3,}:\s/m, "ALL-CAPS speaker label"],
];
for (const [re, label] of visual) {
  const m = raw.match(re);
  if (m) W(`Possible ${label} found: "${String(m[0]).slice(0, 40)}". The speech field must contain only spoken words and inline tags.`);
}

/* 4. Structure: one narration block, no headings, paste-ready. */
if (/^#/m.test(raw)) W("The file contains headings. Keep the paste field clean — put notes in VOICE-DIRECTION.txt or SCRIPT-STORYBOARD.md.");
const spoken = raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const words = spoken.split(" ").filter(Boolean).length;
if (words < 20) E(`Only ${words} spoken words. That is not a narration.`);
const estSec = words / 2.6;
notes.push(`≈${words} spoken words → roughly ${Math.round(estSec)}s at 155 wpm (verify against the real audio)`);

/* 5. Multilingual integrity: tags must stay English in Malayalam scripts. */
if (/[\u0D00-\u0D7F]/.test(raw)) {
  notes.push("Malayalam script detected — tags must remain English (they may be read as words otherwise).");
  if (tags.some((t) => /[\u0D00-\u0D7F]/.test(t))) E("A Malayalam audio tag was found. Keep audio tags in English.");
}

/* 6. Emoji and smart quotes cause odd readings. */
if (/[\u{1F300}-\u{1FAFF}]/u.test(raw)) W("Emoji found — remove them; they may be spoken as descriptions.");

/* 7. Voice direction file should exist alongside. */
if (!existsSync(join(dir, "VOICE-DIRECTION.txt")))
  W("VOICE-DIRECTION.txt is missing — the agent must state voice, accent, pace and delivery for the Style field.");

errors.forEach((m) => bad(m));
warns.forEach((m) => warn(m));
notes.forEach((m) => console.log(`  ${DIM("·")} ${m}`));
console.log(`\n  ${errors.length} error(s) · ${warns.length} warning(s)`);
if (errors.length) process.exit(1);
ok("paste-ready for Google AI Studio → Generate Speech");
