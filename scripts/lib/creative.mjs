/* ==========================================================================
   lib/creative.mjs — the creative direction layer.

   This file is what makes the system a studio rather than a renderer. It holds
   three things the rest of the pipeline is not allowed to invent on the fly:

     1. THE BRIEF SHAPE   what must be decided before a single scene exists
     2. THE SHOT LANGUAGE what a card is allowed to say about cinematography
     3. THE STANDARDS     what "six-figure" means, in numbers we can check

   Nothing here is decoration. `validateBrief` refuses a brief that has not
   actually thought. `lensFor` maps a distance to a real focal length so the
   camera language is consistent across a film. `artScore` gives the review a
   way to score craft that the correctness rules in critique-rules.mjs cannot
   see — they check that nothing is broken; this checks that something was
   designed.
   ========================================================================== */

/* ---- 1. The brief -------------------------------------------------------
   A brief is not a form to fill in. Each field below exists because skipping
   it produces a specific, recognisable failure. The `because` string is part of
   the schema on purpose: an agent that cannot say why a field matters will
   treat it as optional. */

export const BRIEF_FIELDS = [
  { key: "client",       because: "without a named client the work aims at everyone, which is nobody." },
  { key: "product",      because: "the film must sell a specific thing, not a category." },
  { key: "audience",     because: "who is watching decides what counts as an insight and what counts as noise." },
  { key: "belief",       because: "the one thing the viewer must believe at the end. If this is vague, so is the film." },
  { key: "objective",    because: "emotional and intellectual targets, separately — a film that only informs is a slide." },
  { key: "insight",      because: "a true, specific observation about the audience's situation. This is where ideas come from." },
  { key: "centralIdea",  because: "one sentence that is a point of view, not a summary. The whole film is evidence for it." },
  { key: "tension",      because: "the thing the film argues against. Without an opponent there is no drama." },
  { key: "visualWorld",  because: "the world the film lives in must be chosen before scene one, or each scene invents its own." },
  { key: "artDirection", because: "composition, palette and material decisions that make the world specific." },
  { key: "cinematography", because: "camera language: distance, lens, light, movement. Chosen, not defaulted." },
  { key: "palette",      because: "a restricted palette is the cheapest signal of taste. Unrestricted means unstyled." },
  { key: "typography",   because: "how type behaves around pictures, not just which font." },
  { key: "motionLanguage", because: "one rule for how things move, derived from the idea." },
  { key: "sound",        because: "narration voice, room tone, and which SFX are allowed." },
  { key: "editingRhythm", because: "the shape of the cut: where it holds, where it accelerates." },
  { key: "references",   because: "named work to learn principles from, and an explicit statement of what is NOT copied." },
];

const REQUIRED = ["client", "product", "audience", "belief", "objective",
                  "insight", "centralIdea", "tension", "visualWorld",
                  "artDirection", "cinematography", "palette", "typography",
                  "motionLanguage", "editingRhythm"];

/* Words that mean the writer has not decided anything. If a central idea or
   world is built out of these, the brief fails — this is the mechanical
   enforcement of "never default to what text goes on the next slide". */
const EMPTY_WORDS = [
  "modern", "clean", "sleek", "professional", "engaging", "compelling",
  "innovative", "dynamic", "seamless", "world-class", "cutting-edge",
  "high quality", "best in class", "premium feel", "visually stunning",
  "tell the story", "showcase the brand", "raise awareness", "drive engagement",
];

/* A central idea must make a claim. These are the shapes a claim takes. */
const IDEA_SHAPES = {
  opposition: /(not|instead of|rather than|never|but)\b/i,
  reversal:   /(until|then|because|so that|which means)\b/i,
  definition: /\bis\b.*\bnot\b/i,
};

export function validateBrief(brief) {
  const errors = [];
  const warnings = [];
  if (!brief || typeof brief !== "object") {
    return { ok: false, errors: ["no creative brief — the pipeline will not render without one."], warnings };
  }

  for (const key of REQUIRED) {
    const v = brief[key];
    const empty = v == null || (typeof v === "string" && v.trim().length < 4)
      || (Array.isArray(v) && v.length === 0)
      || (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0);
    if (empty) {
      const f = BRIEF_FIELDS.find((x) => x.key === key);
      errors.push(`${key} is empty — ${f ? f.because : "the film needs this decided."}`);
    }
  }

  /* The central idea has to be an idea. */
  const idea = typeof brief.centralIdea === "string" ? brief.centralIdea : "";
  if (idea) {
    if (idea.length > 240) errors.push("centralIdea is longer than one sentence — if it needs a paragraph it is not central.");
    if (!Object.values(IDEA_SHAPES).some((re) => re.test(idea))) {
      errors.push("centralIdea states a subject, not a claim. It must oppose something, reverse something, or define something against what it is not.");
    }
    const hollow = EMPTY_WORDS.filter((w) => idea.toLowerCase().includes(w));
    if (hollow.length) errors.push(`centralIdea leans on empty words (${hollow.join(", ")}) — say the specific thing instead.`);
  }

  const insight = typeof brief.insight === "string" ? brief.insight : "";
  if (insight) {
    const hollow = EMPTY_WORDS.filter((w) => insight.toLowerCase().includes(w));
    if (hollow.length) errors.push(`insight uses empty words (${hollow.join(", ")}) — an insight is an observation, not a posture.`);
  }

  /* Objective must separate the two targets the brief names. */
  const obj = brief.objective;
  if (obj && typeof obj === "object") {
    for (const k of ["emotional", "intellectual"]) {
      if (!obj[k] || String(obj[k]).trim().length < 4) {
        errors.push(`objective.${k} is empty — a film that only informs has no reason to be watched.`);
      }
    }
  } else if (typeof obj === "string") {
    errors.push("objective must name both what the viewer should FEEL and what they should UNDERSTAND.");
  }

  /* References are principles, never imitations. */
  if (Array.isArray(brief.references) && brief.references.length === 0) {
    warnings.push("no references — the film has nothing to learn from. Add at least two principles worth borrowing.");
  }

  return { ok: errors.length === 0, errors, warnings };
}

/* ---- 2. The shot language ----------------------------------------------
   A card may declare how it should be photographed. This is not decoration:
   `distance` fixes the type scale, `light` fixes the grade, and `subject`
   fixes where type can go. The three together are what stop a film looking
   like a deck — each frame is composed around something.

   Focal lengths are in full-frame 35mm equivalents, compressed to the range a
   commercial actually uses. `hold` is a movement, not a lens. */

export const DISTANCES = {
  wide:   { lens: "24mm", feels: "the place, not the person", typeScale: 0.92,
            because: "establishes where we are before what it means." },
  medium: { lens: "35mm", feels: "the situation — room and subject together", typeScale: 0.94,
            because: "carries most of a film; it lets a subject and its context argue." },
  close:  { lens: "50mm", feels: "the subject, with the world falling away", typeScale: 1.0,
            because: "used at the moment the argument becomes personal." },
  detail: { lens: "85mm", feels: "one texture, one gesture, one surface", typeScale: 0.74,
            because: "shows the thing that proves the claim without saying it." },
};

export const LIGHTS = {
  window:    { grade: "warm",    contrast: 0.72, because: "soft, directional, implies a real room." },
  daylight:  { grade: "neutral", contrast: 0.66, because: "even and honest — used for evidence, not for mood." },
  low:       { grade: "cool",    contrast: 0.84, because: "the small hours. Used when the film is about what is missing." },
  practical: { grade: "warm",    contrast: 0.78, because: "lamps and screens. Intimate, slightly unreliable." },
  shadow:    { grade: "mono",    contrast: 0.90, because: "most of the frame withheld — save it for one beat only." },
};

export const MOTIONS = {
  push:    { feels: "leaning in", when: "the viewer should be drawn toward the subject." },
  drift:   { feels: "breathing", when: "the frame is already quiet; let it settle rather than sell." },
  pan:     { feels: "looking across", when: "two things in one frame need connecting." },
  hold:    { feels: "confidence", when: "the frame is good enough to stand still. Overused is a crutch; unused is a nervous film." },
};

export function lensFor(distance) {
  return (DISTANCES[distance] || DISTANCES.medium).lens;
}

/* A shot is valid when the four directing decisions agree with each other.
   A `detail` at 85mm with a `pan` across a wide room is an accident, not a
   choice — rather than ban it, demand the reason. */
export function validateShot(shot) {
  const errors = [];
  const warnings = [];
  const d = shot.distance || "medium";
  if (!DISTANCES[d]) errors.push(`distance "${d}" is not in the shot language (${Object.keys(DISTANCES).join(", ")}).`);
  if (shot.light && !LIGHTS[shot.light]) errors.push(`light "${shot.light}" is not a lighting state we use (${Object.keys(LIGHTS).join(", ")}).`);
  if (shot.motion && !MOTIONS[shot.motion]) errors.push(`motion "${shot.motion}" is not a movement we use (${Object.keys(MOTIONS).join(", ")}).`);

  if (d === "detail" && shot.motion === "pan") {
    errors.push("a detail shot at 85mm must not pan — there is no room in the frame to pan across. Hold it or push.");
  }
  if (shot.motion && shot.motion !== "hold" && !shot.motionWhy) {
    warnings.push(`motion "${shot.motion}" has no stated reason. A move you cannot justify is production value, not direction.`);
  }
  if (shot.subject) {
    const { x, y } = shot.subject;
    if (typeof x !== "number" || typeof y !== "number" || x < 0 || x > 1 || y < 0 || y > 1) {
      errors.push("subject must be {x, y} in 0..1 — the frame needs to know where the thing it is about actually is.");
    }
  }
  return { ok: errors.length === 0, errors, warnings };
}

/* ---- 3. The standards --------------------------------------------------
   The numbers that separate "a nice video" from work a client pays for. Each
   one is measured, not asserted; the review script fills these in. */

export const STANDARDS = {
  /* THE REVERSAL.
     -------------
     The standard used to be `minFootageShare: 0.60` — sixty percent of the
     runtime had to be carried by real photographs. That rule was written when
     the target was a documentary-style film, and it now rejects precisely the
     work this kit is built to make: a motion-designed brand film. Photography
     became a *cap*, not a floor.

     Motion is the primary visual language. A film made mostly of stills with
     movement applied to them is a slideshow, however well the stills are
     licensed. */
  maxFootageShare: 0.50,      // photography is support, never the majority
  minMotionShare: 0.55,       // at least this much runtime must be built motion

  /* Media-specific craft rules. Kept, but they only bind when the film has
     photography in it — they are not a reason to go and add some. */
  minShots: 4,                // fewer than four shots is a slide with a pan
  minDistances: 2,            // a film that never changes distance has one idea
  maxHoldShare: 0.40,         // a film that holds too often is a slideshow
  minContrastRange: 0.25,     // some frames should be quieter than others
  maxTypeAreaShare: 0.26,     // type must leave room for the picture
  minPaletteDiscipline: 4,    // number of hues, at most
  minBeats: 3,                // a film needs a turn, not just a beginning
};

/* Score craft that correctness rules cannot see. Returns 0..100 plus the
   evidence for each deduction — the same contract critique-rules uses, so the
   two can be merged without special cases. */
export function artScore(plan, review) {
  const findings = [];
  const scenes = Array.isArray(plan.scenes) ? plan.scenes : [];
  const dur = Number(plan.duration) || scenes.reduce((a, s) => a + (Number(s.duration) || 0), 0);

  const mediaScenes = scenes.filter((s) => {
    const d = s.data || {};
    return !!(d.media || d.image || d.video || d.still);
  });
  /* Scenes may be timed explicitly, or may only carry an `at` and let the next
     scene end them. Falling back to a count keeps the share honest for both
     shapes instead of reading 0% for a film that is entirely photographed. */
  const spanAt = (i) => {
    const s = scenes[i];
    if (Number(s.duration)) return Number(s.duration);
    const next = scenes[i + 1];
    if (next && Number(next.at) > Number(s.at || 0)) return Number(next.at) - Number(s.at || 0);
    if (dur > 0 && Number(s.at) >= 0) return Math.max(0, dur - Number(s.at));
    return 1;
  };
  const mediaDur = scenes.reduce((a, s, i) => (mediaScenes.includes(s) ? a + spanAt(i) : a), 0);
  const totalDur = dur > 0 ? dur : scenes.reduce((a, _, i) => a + spanAt(i), 0);
  const footageShare = totalDur > 0 ? Math.min(1, mediaDur / totalDur) : 0;

  /* Which scenes are built motion, rather than merely *not* photographs.
     A scene counts as motion when its card declares `kind=motion`, or when it
     names a motion family, or when the plan marks it. This is read from the
     card registry metadata, not guessed from the scene's shape. */
  const motionKind = (s) => {
    const d = s.data || {};
    if (d.motion === false) return false;
    if (d.motion === true) return true;
    const card = String(s.card || s.kind || "");
    if (/^mo-/.test(card)) return true;
    if (d.kind === "motion" || d.family === "motion") return true;
    if (d.motionFamily) return true;
    return false;
  };
  const motionScenes = scenes.filter(motionKind);
  const motionDur = scenes.reduce((a, s, i) => (motionKind(s) ? a + spanAt(i) : a), 0);
  const motionShare = totalDur > 0 ? Math.min(1, motionDur / totalDur) : 0;

  /* THE MOTION FLOOR — the rule this kit now enforces. */
  if (motionShare < STANDARDS.minMotionShare) {
    findings.push({
      id: "motion-floor", severity: "critical", category: "art",
      scenes: scenes.filter((s) => !motionKind(s)).map((s) => s.id),
      what: `only ${(motionShare * 100).toFixed(0)}% of the runtime is built as motion design.`,
      evidence: `${motionDur.toFixed(1)}s of ${totalDur.toFixed(1)}s; standard is ${(STANDARDS.minMotionShare * 100).toFixed(0)}%.`,
      fix: "Replace still-led scenes with `mo-*` cards (library/cards/mo-*), or plan the scene as a motion composition carrying its own visual idea.",
    });
  }

  /* Photography is now capped: it supports the film, it does not become it. */
  if (footageShare > STANDARDS.maxFootageShare) {
    findings.push({
      id: "footage-ceiling", severity: "critical", category: "art",
      scenes: mediaScenes.map((s) => s.id),
      what: `${(footageShare * 100).toFixed(0)}% of the runtime is photographs or footage — photography has become the film's primary language.`,
      evidence: `${mediaDur.toFixed(1)}s of ${totalDur.toFixed(1)}s; ceiling is ${(STANDARDS.maxFootageShare * 100).toFixed(0)}%.`,
      fix: "Rebuild the media-led scenes as motion compositions. Photography is permitted only where it is genuinely the best carrier for an idea, and never as a majority of the runtime.",
    });
  }

  const distances = new Set(mediaScenes.map((s) => (s.data || {}).distance).filter(Boolean));
  if (mediaScenes.length >= 2 && distances.size < STANDARDS.minDistances) {
    findings.push({
      id: "one-distance", severity: "major", category: "art",
      scenes: mediaScenes.map((s) => s.id),
      what: `every shot sits at the same distance (${[...distances].join(", ") || "unstated"}).`,
      evidence: `${distances.size} distinct distance(s) across ${mediaScenes.length} shots.`,
      fix: "Change at least one shot to wide or detail so the film has a scale range.",
    });
  }

  if (mediaScenes.length && mediaScenes.length < STANDARDS.minShots) {
    findings.push({
      id: "too-few-shots", severity: "major", category: "art",
      scenes: mediaScenes.map((s) => s.id),
      what: `only ${mediaScenes.length} shot(s) in the film.`,
      evidence: `standard is at least ${STANDARDS.minShots}.`,
      fix: "Shoot or acquire more material — a film made of fewer than four shots reads as one image.",
    });
  }

  /* Type discipline: a scene whose copy is longer than the picture deserves. */
  for (const s of scenes) {
    const d = s.data || {};
    const copy = [d.title, d.headline, d.sub].filter(Boolean).join(" ");
    if (d.media && copy.split(/\s+/).length > 26) {
      findings.push({
        id: "type-crowds-picture", severity: "major", category: "art", scenes: [s.id],
        what: `a ${copy.split(/\s+/).length}-word block sits on top of a photograph in scene "${s.id}".`,
        evidence: `copy is ${copy.length} characters for a full-frame image.`,
        fix: "Cut to a headline of 12 words or fewer, or move the detail into narration.",
      });
    }
  }

  /* The review must be able to name the idea. If the reported central idea
     does not appear anywhere in the plan, the film drifted from its brief. */
  if (review && review.centralIdea && plan.centralIdea) {
    if (review.centralIdea !== plan.centralIdea) {
      findings.push({
        id: "review-drifted", severity: "minor", category: "art", scenes: [],
        what: "the review states a different central idea than the brief.",
        evidence: `brief: "${plan.centralIdea}" · review: "${review.centralIdea}"`,
        fix: "Reconcile the two — either the film changed and the brief is stale, or the reviewer is reviewing something else.",
      });
    }
  }

  /* Craft is measured out of 100 but only the deductions are mechanical. The
     `craft` block in the review carries the human judgement, and its presence
     is enforced by checkIntegrity. */
  const deduction = findings.reduce((a, f) => a + (f.severity === "critical" ? 100 : f.severity === "major" ? 12 : 4), 0);
  const score = Math.max(0, 100 - deduction);
  return { score, footageShare, motionShare, findings };
}

/* ---- 4. The seven perspectives -----------------------------------------
   A review is seven people looking, not one person grading. Each perspective
   has a domain and a question it must answer with an observation. */
export const PERSPECTIVES = [
  { key: "creative_director", asks: "Is there an idea here, and is it worth a client's money?", sees: "concept, ambition, whether the work says anything." },
  { key: "art_director",      asks: "Does every frame belong to one visual world?", sees: "composition, palette, material, type placement." },
  { key: "motion_designer",   asks: "Does every move have a reason, and does the type behave?", sees: "easing, reveal order, kinetic weight, where stillness is used." },
  { key: "editor",            asks: "Does the cut have rhythm and a turn?", sees: "pacing, contrast, where it breathes, transitions." },
  { key: "audience",          asks: "Does this land on a person who was not briefed?", sees: "clarity, recognition, whether the first two seconds hold." },
  { key: "client",            asks: "Would I pay for this and show it to my board?", sees: "value, clarity, whether it sells without shouting." },
  { key: "inspector",         asks: "Is any of this broken, unsafe or unlicensed?", sees: "geometry, palette, audio, licence, the rules that are not opinions." },
];

export const PERSPECTIVE_KEYS = PERSPECTIVES.map((p) => p.key);
