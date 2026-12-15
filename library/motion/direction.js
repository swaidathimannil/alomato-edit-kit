/* ==========================================================================
   library/motion/direction.js — colour and brand, compiled for a live frame.

   WHAT THIS IS
   ------------
   A direction carries exactly two kinds of decision, and nothing else:

     1. COLOUR  how the film's palette works — background, primary, secondary,
                accent, highlight, shadow, overall contrast, the relationships
                between them, the locked brand colours. Chosen for this
                project's subject, audience and brand.
     2. BRAND   the genuine requirements: the logo's place, the brand's
                typography, what this film must never do.

   Everything else about the picture — what objects exist, how they are built,
   what the camera does, how scenes are composed, how anything moves — is NOT
   decided here. Those belong to the video-generating agent, which receives
   the creative brief and invents the film. Colours never dictate how objects
   are constructed: a dark navy background does not mean navy panels with
   accent borders.

   The engineering: a direction compiles into `--alo-*` tokens written onto
   the document root before any scene mounts, so anything that renders is
   coloured by construction. Light, type-scale and depth tokens are DERIVED
   defaults for the rendering tools — tool mechanics, not creative input.
   `validateDirection` checks the MECHANISM (readable contrast, brand-legal
   accent, working hexes, the Indic shaping rule) and never judges taste.
   ========================================================================== */

import { lightCss, TONES, contrastRatio } from "./light.js";

/* ---- The direction → design tokens compiler ------------------------------
   Every token name is unchanged, because the cards and the field layer
   already read them. What the direction does not state is DERIVED from what
   it did say — derivation from the author's colour decision, not selection
   from a library. */
export function directionTokens(dir) {
  const d = dir || {};
  const col = d.colour || {};
  const brand = d.brand || {};
  const typo = brand.typography || {};

  const tokens = {};

  /* ---------- the palette -------------------------------------------------
     background — the field the film sits on.
     primary    — the colour the film works in: type, lines, marks. Must read
                  on the background.
     secondary  — the supporting colour.
     accent     — the emphasis colour, brand-legal.
     highlight  — the rare light note.
     shadow     — the shadow treatment. */
  const background = col.background || "#FBF3EE";
  const primary = col.primary || (lum(background) > 0.5 ? "#2E0D08" : "#FBF3EE");
  const accent = col.accent || "#C02028";
  const secondary = col.secondary || (lum(background) > 0.5 ? "#7C5A50" : "#8A7A70");
  const highlight = col.highlight || "#A65D17";
  const shadow = col.shadow || mix(background, "#000000", 0.42);

  tokens["--alo-bg"] = background;
  tokens["--alo-ink"] = primary;
  tokens["--alo-red"] = accent;
  tokens["--alo-red-deep"] = shade(accent, 0.72);
  tokens["--alo-muted"] = secondary;
  tokens["--alo-gold"] = highlight;
  tokens["--alo-shadow"] = shadow;

  /* Surface is a tint of the background — panels and insets are made of the
     same field, not of a new colour the palette never named. */
  const lightGround = lum(background) > 0.5;
  const surface = col.surface || (lightGround ? mix(background, "#FFFFFF", 0.65) : mix(background, "#FFFFFF", 0.07));
  tokens["--alo-surface"] = surface;

  /* Tints follow the background. This is what stops a dark direction
     rendering hairlines that vanish, or a light one rendering white on paper. */
  tokens["--alo-line"] = rgba(primary, lightGround ? 0.08 : 0.10);
  tokens["--alo-line-strong"] = rgba(primary, lightGround ? 0.16 : 0.22);
  tokens["--alo-ink-wash"] = rgba(primary, lightGround ? 0.04 : 0.07);
  tokens["--alo-veil"] = rgba(background, 0.82);
  tokens["--alo-grad-warm"] = `linear-gradient(180deg, ${surface} 0%, ${background} 100%)`;
  tokens["--alo-style-ground-light"] = lightGround ? "1" : "0";

  /* ---------- light -------------------------------------------------------
     A derived default so the field layer always has a source and a falloff.
     The direction may state colour.shadow and colour.contrast; how light falls
     across a frame moment to moment is the video agent's business, and these
     tokens are simply the tool's baseline. */
  const scheme = lightGround ? "wash" : "raking";
  const direction = lightGround ? "from-upper-left" : "from-upper-right";

  tokens["--alo-light"] = lightCss(scheme, direction, {
    key: lightGround ? surface : highlight,
    mid: lightGround ? secondary : accent,
    strength: 1,
    ground: background,
  });
  tokens["--alo-light-scheme"] = scheme;
  tokens["--alo-light-direction"] = direction;

  /* The same light painted for a DARK tone, so a light palette can still host
     a night insert. A gradient must terminate on a real colour: a
     background-image with no background-color beneath it is transparent
     wherever the gradient is. */
  tokens["--alo-light-dark"] = lightCss(scheme === "wash" ? "raking" : scheme, direction, {
    key: highlight,
    mid: accent,
    strength: 0.78,
    ground: "#150705",
  });

  /* And the same light painted for a LIGHT tone, so a dark palette can still
     host a paper insert. */
  tokens["--alo-light-light"] = lightCss(scheme, direction, {
    key: lightGround ? surface : "#FFFFFF",
    mid: lightGround ? secondary : "#A65D17",
    strength: lightGround ? 1 : 0.7,
    ground: lightGround ? background : "#FBF3EE",
  });

  /* ---------- type --------------------------------------------------------
     The brand's typography — which faces are allowed — reaches the frame as
     the default family. Weight, scale and tracking per scene are the tool's
     defaults, adjustable per card, not the direction's business. */
  const family = Array.isArray(typo.families) && typo.families[0] ? typo.families[0] : "Plus Jakarta Sans";
  const extras = Array.isArray(typo.families) ? typo.families.slice(1) : [];
  tokens["--alo-font"] = [`"${family}"`, ...extras.map((f) => `"${f}"`),
    "\"Plus Jakarta Sans\"", "\"Noto Sans Malayalam\"", "system-ui", "sans-serif"]
    .filter((v, i, a) => a.indexOf(v) === i).join(", ");

  return tokens;
}

/* ---- the tone question -------------------------------------------------- */
export function isDarkDirection(dir) {
  const g = (dir && dir.colour && dir.colour.background) || "#FBF3EE";
  return lum(g) < 0.35;
}

export function toneOfDirection(dir) {
  const g = (dir && dir.colour && dir.colour.background) || "#FBF3EE";
  const l = lum(g);
  if (l > 0.86) return "paper";
  if (l > 0.45) return "light";
  if (l > 0.14) return "ink";
  return "dark";
}

/* ---- helpers ------------------------------------------------------------ */
function lum(hex) {
  const h = String(hex || "#000000").replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function rgba(hex, a) {
  const h = String(hex || "#000000").replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, +a)).toFixed(3)})`;
}

function mix(a, b, t) {
  const pa = parseInt(String(a).replace("#", ""), 16);
  const pb = parseInt(String(b).replace("#", ""), 16);
  const ch = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const A = ch(pa), B = ch(pb);
  const out = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return "#" + out.map((v) => v.toString(16).padStart(2, "0")).join("");
}

function shade(hex, k) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k));
  return "#" + ch.map((v) => v.toString(16).padStart(2, "0")).join("");
}

export function contrast(a, b) {
  const la = lum(a), lb = lum(b);
  const hi = Math.max(la, lb), lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/* ---- Applying a direction to a live document ---------------------------- */
export function applyDirection(dir, doc = document) {
  if (!dir) return null;
  const tokens = directionTokens(dir);
  const root = doc.documentElement;
  for (const [k, v] of Object.entries(tokens)) root.style.setProperty(k, v);
  const tone = toneOfDirection(dir);
  doc.body.classList.add(`alo-tone-${tone}`);
  doc.body.classList.toggle("alo-tone-dark", tone === "dark" || tone === "ink");
  doc.body.classList.toggle("alo-tone-light", tone === "light" || tone === "paper");
  doc.body.dataset.direction = (dir.name || dir.project || "authored");
  return { tone, dark: isDarkDirection(dir), scheme: tokens["--alo-light-scheme"] };
}

/* ---- The direction's required parameters --------------------------------
   Colour, brand, quality. Deliberately short: these are the decisions that
   were given to the video agent as FIXED. Everything the old sheet asked —
   world, light, composition, motion, transition, depth, cinematography — is
   the video agent's to invent, and a direction that answered them would be
   the toolkit developer's artistic decisions wearing a project's name. */
export const REQUIRED_DIRECTION_PARAMS = ["colour", "brand", "quality"];

export const REQUIRED_COLOUR_ROLES = [
  "background", "primary", "secondary", "accent", "highlight", "shadow",
];

/* ---- Validate the mechanism ---------------------------------------------
   What is checked: that the palette can physically be read, that the accent
   obeys the brand, that no blue/purple AI-gradient stop crept in, that the
   brand's typography and logo requirements are stated, that the Indic shaping
   rule holds. What is NOT checked: any visual design. There is no composition
   to validate, no motion to validate, no world to validate — those do not
   exist in a direction any more. */
export function validateDirection(dir, opts = {}) {
  const problems = [];
  if (!dir || typeof dir !== "object") return { ok: false, problems: ["direction must be an object"] };

  for (const k of REQUIRED_DIRECTION_PARAMS) {
    if (dir[k] == null || (typeof dir[k] === "object" && Object.keys(dir[k]).length === 0 && !Array.isArray(dir[k]))) {
      problems.push(`missing "${k}" — a direction must state it`);
    }
  }

  const col = dir.colour || {};
  for (const r of REQUIRED_COLOUR_ROLES) {
    if (!col[r]) problems.push(`colour.${r} is required — the palette must choose its ${r}`);
  }
  if (!col.contrast || String(col.contrast).trim().length < 4)
    problems.push("colour.contrast is required — state the overall contrast the film works at and why");
  if (!col.relationships || String(col.relationships).trim().length < 8)
    problems.push("colour.relationships is required — state how these colours may and may not combine");
  if (!Array.isArray(col.brand) || col.brand.length === 0)
    problems.push("colour.brand must list the locked brand colours (even if the palette reuses them)");

  for (const [name, val] of Object.entries(col)) {
    if (typeof val === "string" && val.startsWith("#") && !/^#[0-9A-Fa-f]{6}$/.test(val)) {
      problems.push(`colour.${name} "${val}" is not a #RRGGBB hex`);
    }
    if (Array.isArray(val)) {
      for (const hex of val) {
        if (typeof hex === "string" && hex.startsWith("#") && !/^#[0-9A-Fa-f]{6}$/.test(hex))
          problems.push(`colour.${name} "${hex}" is not a #RRGGBB hex`);
      }
    }
  }
  if (col.background && col.primary) {
    const ratio = contrast(col.primary, col.background);
    if (ratio < 4.5) problems.push(`primary ${col.primary} on background ${col.background} is ${ratio.toFixed(1)}:1 — under the 4.5:1 floor; that palette cannot be read`);
  }
  /* The accent must stay in the brand's red/gold range. A direction chooses
     WHICH colour is the accent; the brand decides the accent cannot be blue. */
  if (col.accent && /^#[0-9A-Fa-f]{6}$/.test(col.accent)) {
    const h = hueOf(col.accent);
    const near = Math.min(Math.abs(h - 356), 360 - Math.abs(h - 356), Math.abs(h - 33), 360 - Math.abs(h - 33));
    if (near > 14) problems.push(`accent ${col.accent} has hue ${h.toFixed(0)}° — not a brand accent (red ≈356°, gold ≈33°). Choose a different accent, not a different brand.`);
    const s = satOf(col.accent);
    if (s < 0.35) problems.push(`accent ${col.accent} is desaturated (${(s * 100).toFixed(0)}% sat) — an accent that is not an accent is decoration`);
  }
  /* blue/purple is refused outright, as in preflight. */
  const scan = (obj, prefix) => {
    for (const [name, val] of Object.entries(obj || {})) {
      const vals = Array.isArray(val) ? val : [val];
      for (const v of vals) {
        if (typeof v !== "string") continue;
        if (/#(3b82f6|6366f1|8b5cf6|a855f7|06b6d4|22d3ee)/i.test(v)) {
          problems.push(`${prefix}${name} "${v}" is a blue/purple AI gradient stop — forbidden by the brand rules`);
        }
      }
    }
  };
  scan(col, "colour.");
  scan((dir.brand || {}).colours, "brand.colours.");

  /* ---- brand ------------------------------------------------------------ */
  const brand = dir.brand || {};
  if (!brand.logo || String(brand.logo).trim().length < 3)
    problems.push("brand.logo must state where the mark lives — the logo requirement is a genuine brand constraint");
  const typo = brand.typography || {};
  if (!Array.isArray(typo.families) || typo.families.length === 0)
    problems.push("brand.typography.families must list the faces the brand allows — typography is a brand requirement, not a scene decoration");
  const allowed = new Set(["Plus Jakarta Sans", "Noto Sans Malayalam"]);
  if (opts.bundledFonts instanceof Set) for (const f of opts.bundledFonts) allowed.add(f);
  for (const f of (Array.isArray(typo.families) ? typo.families : [])) {
    if (!allowed.has(f))
      problems.push(`brand.typography.families "${f}" is not a bundled face (${[...allowed].join(", ")}) — a font that does not load is not a requirement`);
  }
  /* The Malayalam rule is a shaping truth, not a preference: it is required
     wherever type is defined. */
  const indic = typo.indicRule;
  if (!indic) {
    problems.push("brand.typography.indicRule must state word/line-only animation — it is how Malayalam and Arabic survive on screen");
  } else if (!/word|line/i.test(String(indic))) {
    problems.push("brand.typography.indicRule must say word or line — per-glyph splitting breaks Malayalam and Arabic");
  } else if (/per character|character-level|letter/i.test(String(indic)) && !/never|not/i.test(String(indic))) {
    problems.push("brand.typography.indicRule permits per-character animation — that is a broken glyph, not a design choice");
  }
  if (dir.brand && dir.brand.boundaries != null && !Array.isArray(dir.brand.boundaries))
    problems.push("brand.boundaries must be a list of what this film must never do");

  /* ---- quality ---------------------------------------------------------- */
  const q = dir.quality;
  if (q != null && String(q).trim().length < 10)
    problems.push("quality is too short — state what an exceptional result of THIS film feels like");

  return { ok: problems.length === 0, problems };
}

function hueOf(hex) {
  const h = String(hex).replace("#", "");
  const r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d === 0) return 0;
  if (mx === r) return ((60 * ((g - b) / d)) + 360) % 360;
  if (mx === g) return 60 * ((b - r) / d) + 120;
  return 60 * ((r - g) / d) + 240;
}

function satOf(hex) {
  const h = String(hex).replace("#", "");
  const r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx === 0 ? 0 : (mx - mn) / mx;
}

/* ---- An empty direction, with the questions on it ------------------------
   What `direction --scaffold` writes. Deliberately EMPTY: an agent that finds
   answers already present will keep them, and keeping a default is how a
   project ends up looking like the last one. The questions ask for colour and
   brand only — the sheet must never ask the video agent's questions. */
export function scaffoldDirection(project, brief) {
  const b = brief || {};
  return {
    $note: "Colour and brand only. Everything else about the picture is the video agent's to invent from the creative brief. Run: npm run direction -- <slug> --check",
    project: project || "",
    authored: new Date().toISOString().slice(0, 10),
    colour: {
      $why: "Actual colours, chosen for this project's subject, audience and brand. Colours never dictate how objects are constructed.",
      background: "",           // the field the film sits on
      primary: "",              // the colour the film works in — type, lines, marks; must read on the background
      secondary: "",            // the supporting colour
      accent: "",               // the emphasis colour (brand-legal: red ≈356° or gold ≈33°)
      highlight: "",            // the rare light note
      shadow: "",               // the shadow treatment colour
      contrast: "",             // the overall contrast the film works at, and why
      relationships: "",        // how these colours may and may not combine
      brand: [],                // the locked brand colours, hexes
      shifts: [],               // optional: [{ at: "turn", to: "#XXXXXX", why: "…" }]
    },
    brand: {
      logo: "",                 // where the mark lives, and where it must never sit
      typography: {
        families: [],           // the faces the brand allows (bundled only)
        indicRule: "word or line animation only — never per character",
      },
      boundaries: [],           // what this film must never do
    },
    quality: "",                // what an exceptional result of THIS film feels like
    _briefEcho: {
      centralIdea: b.centralIdea || "",
      audience: b.audience || "",
      emotional: (b.objective && b.objective.emotional) || "",
    },
  };
}

export { TONES };
