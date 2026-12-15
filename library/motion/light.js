/* ==========================================================================
   library/motion/light.js — lighting as a geometry, not a gradient habit.

   THE PROBLEM THIS SOLVES
   -----------------------
   Every motion scene in this kit lit itself the same way: a radial gradient
   parked in a corner. That is not lighting, it is a habit — and it is the exact
   shape of the "generic AI background" the brief refuses. Light in that idiom
   has no source, no direction and no reason, so it reads as decoration.

   Real lighting has three properties, and all three are decisions:

     SOURCE    where the light is. One place. It does not follow the subject.
     DIRECTION where the falloff runs. Everything lit is lit from the same side.
     REASON    what the light does to the composition — picks a subject out of a
               field, models a surface, or separates planes. If it does none of
               those, it is not lighting and the scene should have none.

   So: a small set of named schemes. Each is a *construction* built to be drawn
   in any aspect ratio, and each states what it is for. A scene picks one
   scheme and one direction, the way a cinematographer picks a key light.

   Brand constraints that hold for every scheme:
     · no centred circular glow behind a subject (that is a halo — see REFUSED
       in motion-language.js)
     · no neon, no blue/purple — the palette is red / deep red / gold / warm paper
     · the hotspot is never on the optical centre
     · falloff is soft and asymmetric; light does not arrange itself in a ring
   ========================================================================== */

/* Where the key sits, as a fraction of the frame. Deliberately off-centre:
   a light at dead centre is the devotional composition the brand refuses. */
export const LIGHT_DIRECTIONS = {
  "from-upper-left":   { x: 0.16, y: 0.12, dx: 0.55, dy: 0.62, reading: "the subject is lit from where the eye enters" },
  "from-upper-right":  { x: 0.84, y: 0.14, dx: -0.52, dy: 0.60, reading: "the subject arrives from the far side" },
  "from-low-left":     { x: 0.12, y: 0.86, dx: 0.58, dy: -0.58, reading: "light comes up from below — unease, or a screen" },
  "from-low-right":    { x: 0.88, y: 0.84, dx: -0.60, dy: -0.54, reading: "a warm floor catches the subject" },
  "from-behind":       { x: 0.66, y: 0.20, dx: -0.30, dy: 0.66, reading: "the subject is silhouetted; its edge is what we see" },
};

/* A gradient is a paint server; a scheme is a *decision*. Each scheme returns
   the CSS for a field layer plus an optional SVG gradient stop set, so a card
   can use the same light on the ground layer and inside its own SVG without
   those two disagreeing — which is how a scene ends up lit from two sides. */
export const LIGHT_SCHEMES = {
  /* RAKING. The default. One warm key entering from one edge and dying across
     the frame with nothing to stop it. It models the ground as a surface that
     is lit from the side, not as a disc of brightness. */
  raking: {
    means: "a single key entering from one edge and dying across the field",
    for: "a dark field where the composition should feel like a lit space",
    stops: (p) => [
      [0, p && p.key, 0.34],
      [46, p && p.mid, 0.13],
      [100, "#000000", 0],
    ],
  },

  /* WINDOW. A soft-edged rectangle of light on the ground, as if a frame of
     daylight were falling across the wall. Rectangular and off-axis on purpose:
     this is the replacement for the circular glow, and it cannot read as a halo
     because it has corners. */
  window: {
    means: "a rectangle of daylight falling across a surface",
    for: "anything that should feel like a room, a real place, or a moment in a day",
    stops: (p) => [
      [0, p && p.key, 0.30],
      [55, p && p.mid, 0.10],
      [100, "#000000", 0],
    ],
  },

  /* BOUNCE. Light that has already hit something warm — low, soft, broad, no
     direction it is proud of. For intimacy. */
  bounce: {
    means: "warm light after a bounce off a surface, coming from below",
    for: "a held moment, something close",
    stops: (p) => [
      [0, p && p.key, 0.22],
      [60, p && p.mid, 0.09],
      [100, "#000000", 0],
    ],
  },

  /* POOL. A hard-ish pool of light with a real edge and total darkness beyond.
     The subject is found rather than lit. Use once, on the beat that matters. */
  pool: {
    means: "one pool of light, dark beyond its edge",
    for: "a discovery beat, or the moment something is found",
    stops: (p) => [
      [0, p && p.key, 0.44],
      [38, p && p.mid, 0.12],
      [70, "#000000", 0.9],
      [100, "#000000", 0],
    ],
  },

  /* WASH. Almost no direction — an even ambient lift so a light ground has
     tonality instead of being flat paper. The quietest scheme, and the one to
     reach for when a style forbids shadows. */
  wash: {
    means: "an even ambient lift — tonality without a visible source",
    for: "light grounds, editorial styles, anywhere the brief says flat",
    stops: (p) => [
      [0, p && p.key, 0.16],
      [70, p && p.mid, 0.05],
      [100, "#000000", 0],
    ],
  },
};

export const LIGHT_SCHEME_NAMES = Object.keys(LIGHT_SCHEMES);

/* ---- Building the CSS ------------------------------------------------
   One function, so a card never re-derives a gradient by hand and the whole
   kit's lighting can be changed in one place.

   `key` / `mid` are the light's colour. `strength` scales the whole thing —
   a lower strength is the same light further away.
   Returns a background string for a layer that fills its container. */
export function lightCss(scheme = "raking", direction = "from-upper-left", opts = {}) {
  const S = LIGHT_SCHEMES[scheme] || LIGHT_SCHEMES.raking;
  const D = LIGHT_DIRECTIONS[direction] || LIGHT_DIRECTIONS["from-upper-left"];
  const key = opts.key || "#E8563C";
  const mid = opts.mid || "#8E1218";
  const strength = opts.strength != null ? opts.strength : 1;
  const ground = opts.ground;

  /* A directional gradient for the key: the source position sets one end, and
     the falloff runs along the direction vector. Elliptical radii keep the
     light from being a circle. */
  const radius = scheme === "pool" ? "62% 56%" : scheme === "wash" ? "90% 84%" : "72% 64%";
  const keyAt = `${(D.x * 100).toFixed(0)}% ${(D.y * 100).toFixed(0)}%`;

  /* `window` is the one scheme that is not radial: light falls as a rectangle.
     Using a radial for it would silently turn every room into a glow. */
  if (scheme === "window") {
    const w = opts.window || 0.62, h = opts.windowH || 0.46;
    const x0 = Math.max(0, D.x - w / 2), y0 = Math.max(0, D.y - h / 2);
    const layers = [
      `radial-gradient(${radius} at ${keyAt}, ${rgba(key, 0.30 * strength)} 0%, ${rgba(mid, 0.10 * strength)} 52%, rgba(0,0,0,0) 78%)`,
      `linear-gradient(104deg, rgba(0,0,0,0) ${(x0 * 100).toFixed(0)}%, ${rgba(key, 0.20 * strength)} ${((x0 + w / 2) * 100).toFixed(0)}%, rgba(0,0,0,0) ${((x0 + w) * 100).toFixed(0)}%)`,
    ];
    if (ground) layers.push(ground);
    return layers.join(", ");
  }

  const layers = [
    `radial-gradient(${radius} at ${keyAt}, ${rgba(key, 0.34 * strength)} 0%, ${rgba(mid, 0.12 * strength)} 48%, rgba(0,0,0,0) 76%)`,
    /* A second, much weaker counter-light in the opposite corner stops the
       field from falling to dead black and gives it the tonality of a real
       space. It is always at least 40% weaker than the key — a second key
       would be two lights, which is how a frame loses its direction. */
    `radial-gradient(58% 52% at ${((1 - D.x) * 100).toFixed(0)}% ${((1 - D.y) * 100).toFixed(0)}%, ${rgba(mid, 0.10 * strength)} 0%, rgba(0,0,0,0) 70%)`,
  ];
  if (ground) layers.push(ground);
  return layers.join(", ");
}

/* `#RRGGBB` + alpha → rgba(). Kept tiny and dependency-free because this runs
   in the render page. */
export function rgba(hex, a) {
  const h = String(hex || "#000000").replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, +a)).toFixed(3)})`;
}

/* ---- Visibility guard -------------------------------------------------
   The defect this exists to stop: a light-tone card rendered near-invisible
   type on a pink field because a dark-field wash was painted under light type
   (measured #F2CCC5 ground against brand #FBF3EE, eyebrow contrast ≈1.3:1).

   Every tone therefore declares the ground it will produce and the ink it will
   put on it, and this checks the pair before the card is allowed to paint.
   It is a ratio guard, not a preference: 4.5:1 is the WCAG AA floor and the
   kit's own minimum for display type on a phone held at arm's length. */
export function contrastRatio(a, b) {
  const lum = (hex) => {
    const h = String(hex || "#000000").replace("#", "");
    const n = parseInt(h, 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const la = lum(a), lb = lum(b);
  const hi = Math.max(la, lb), lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/* The tone contract. Each tone is a ground + the ink that may sit on it, plus
   the light scheme that tone is allowed to use. A card asks for a tone and
   gets a consistent treatment; it cannot paint a dark-field wash under light
   type because the tone object does not offer one. */
export const TONES = {
  dark: {
    ground: "#1B0A07",
    ink: "#FBF3EE",
    inkSoft: "rgba(251,243,238,.62)",
    inkFaint: "rgba(251,243,238,.30)",
    rule: "rgba(251,243,238,.12)",
    scheme: "raking",
    key: "#E8563C",
    mid: "#8E1218",
    /* A dark field is legible because the type is light; the guard asserts it. */
    minContrast: 4.5,
  },
  ink: {
    ground: "#2E0D08",
    ink: "#FBF3EE",
    inkSoft: "rgba(251,243,238,.66)",
    inkFaint: "rgba(251,243,238,.34)",
    rule: "rgba(251,243,238,.14)",
    scheme: "raking",
    key: "#C02028",
    mid: "#7C5A50",
    minContrast: 4.5,
  },
  light: {
    ground: "#FBF3EE",
    ink: "#2E0D08",
    inkSoft: "rgba(46,13,8,.62)",
    inkFaint: "rgba(46,13,8,.34)",
    rule: "rgba(46,13,8,.10)",
    scheme: "wash",
    key: "#FFFFFF",
    mid: "#A65D17",
    minContrast: 4.5,
  },
  paper: {
    ground: "#FFFFFF",
    ink: "#2E0D08",
    inkSoft: "rgba(46,13,8,.60)",
    inkFaint: "rgba(46,13,8,.32)",
    rule: "rgba(46,13,8,.08)",
    scheme: "wash",
    key: "#FBF3EE",
    mid: "#A65D17",
    minContrast: 4.5,
  },
};

export const TONE_NAMES = Object.keys(TONES);

/* Does this tone actually deliver the contrast it promises once the light is
   painted on top of its ground? Called by tests and available to any card that
   wants to assert it at mount. */
export function toneIsLegible(toneName) {
  const t = TONES[toneName];
  if (!t) return { ok: false, why: `unknown tone "${toneName}"` };
  /* The light lifts the ground toward its key; check the WORST case, where the
     key has reached full strength at the hottest point of the frame. */
  const lit = t.scheme === "wash" ? mix(t.ground, t.key, 0.16) : mix(t.ground, t.key, 0.34);
  const r = contrastRatio(t.ink, lit);
  return {
    ok: r >= t.minContrast,
    ratio: +r.toFixed(2),
    ground: t.ground,
    litGround: lit,
    ink: t.ink,
    why: r >= t.minContrast ? "legible" : `ink on the lit ground is only ${r.toFixed(2)}:1`,
  };
}

function mix(a, b, t) {
  const pa = parseInt(String(a).replace("#", ""), 16);
  const pb = parseInt(String(b).replace("#", ""), 16);
  const ch = (p, s) => (p >> s) & 255;
  const out = [16, 8, 0].map((s) => Math.round(ch(pa, s) * (1 - t) + ch(pb, s) * t));
  return "#" + out.map((v) => v.toString(16).padStart(2, "0")).join("");
}
