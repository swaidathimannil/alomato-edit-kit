/* ==========================================================================
   lib/creative.mjs — the creative brief layer.

   This file holds what the VIDEO-GENERATING AGENT receives before it decides
   anything about pictures. The separation is absolute:

     IN  — the message: what the film is about, what it must communicate, who
           it is for, what they should feel, what it must achieve, the
           narration, the brand, the colour direction, the format, the quality
           bar.
     OUT — everything visual: what the audience sees, what visual concepts are
           appropriate, environments, whether objects exist at all, whether
           geometric abstraction fits, 2D/3D/footage/simulation/hybrid, camera,
           development, transitions, continuity, variety. The brief must never
           answer these — answering them here would make the video agent an
           operator executing someone else's design.

   `validateBrief` refuses a brief that has not actually thought about its
   message. Nothing in this file prescribes a shape, a motion, a composition or
   a style — colour and brand requirements live in direction.json and are
   validated in library/motion/direction.js.
   ========================================================================== */

/* ---- 1. The brief -------------------------------------------------------
   A brief is not a form to fill in. Each field below exists because skipping
   it produces a specific, recognisable failure. The `because` string is part
   of the schema on purpose: an agent that cannot say why a field matters will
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
  { key: "sound",        because: "the narration's voice, pace and room — how the argument is spoken." },
  { key: "audiencePsychology", because: "what makes this specific person pay attention, and what they currently believe that is wrong. Without this the film argues with nobody." },
  { key: "hook",         because: "the opening two seconds, decided before the script exists. A film with a weak open has no later scene that can rescue it." },
  { key: "hookIdea",     because: "the idea the hook proves. A striking opening that proves nothing is a stunt, not an advert." },
];

const REQUIRED = ["client", "product", "audience", "belief", "objective",
                  "insight", "centralIdea", "tension", "sound",
                  "audiencePsychology", "hook", "hookIdea"];

/* ---- The order of work --------------------------------------------------
   The brief is a sequence. This list is the order in which the MESSAGE is
   decided; validateBrief's `stage` concept follows it. The failure it
   prevents: writing a script from the product description and then going
   looking for pictures — a film that argues with nobody.

   What the pictures will be is deliberately absent from this list. That
   decision belongs to the video agent, after the handoff. */
export const WORK_ORDER = [
  { key: "audience",          asks: "who exactly, in their own situation?" },
  { key: "audiencePsychology", asks: "what do they believe that is wrong, and what makes them look up?" },
  { key: "insight",           asks: "what is true about their situation that they have not said out loud?" },
  { key: "tension",           asks: "what does the film argue against?" },
  { key: "centralIdea",       asks: "one sentence that makes a claim against something." },
  { key: "hook",              asks: "what happens in the first two seconds, and why stop scrolling?" },
  { key: "hookIdea",          asks: "what does the hook prove that the advert needs proved?" },
  { key: "objective",         asks: "what should they feel, and what should they understand?" },
  { key: "belief",            asks: "what must be true in their head when the film ends?" },
  { key: "sound",             asks: "who speaks, at what pace, in what room?" },
];

/* A hook is a SITUATION, not a claim. Alomato has no verified statistic to
   shock with; a hook built on one would be an invention, and a hook built on
   adjective-stacking is not a hook. These patterns are refused. */
const HOOK_REFUSALS = [
  [/(^|\s)(unlock|supercharge|revolutioni[sz]e|game.?chang|cutting.edge|world.?class|next.?gen)/i,
   "hype vocabulary — a hook is a situation, not an adjective"],
  [/^(we|we're|our|alomato)\b/i,
   "opens on the seller. Nobody has agreed to care about you yet"],
  [/^(introducing|discover|meet|say hello to)\b/i,
   "a product-announcement opening — the audience has no reason to want the announcement"],
  [/\b(\d{1,3})\s?%\b/,
   "a percentage. Alomato has no verified uplift figure, and an unverifiable statistic poisons every other claim in the film"],
];

/* Words that mean the writer has not decided anything. If a central idea is
   built out of these, the brief fails. */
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

  /* ---- The hook, judged rather than merely present ----------------------
     A hook field that contains the word "hook" is not a hook. These checks are
     deliberately blunt: they catch the four ways an opening fails that are
     visible in the text, before anything is built or recorded. */
  const hook = typeof brief.hook === "string" ? brief.hook.trim() : "";
  if (hook) {
    if (hook.length < 12)
      errors.push("hook is too short to be a situation — say what happens, not what it is about.");
    if (hook.length > 240)
      errors.push("hook is longer than a sentence. If the opening needs a paragraph, the idea is not sharp enough to open a film.");
    for (const [re, why] of HOOK_REFUSALS) {
      if (re.test(hook)) errors.push(`hook refused: ${why}. Rewrite it as a scene.`);
    }
    /* The hook must be sayable in one breath. A comma-spliced run of clauses
       cannot be delivered in 0.8s, which is the whole job. */
    const clauses = (hook.match(/[,;:]|\band\b|\bbut\b/g) || []).length;
    if (clauses > 3) errors.push(`hook has ${clauses + 1} clauses — nobody says that in the first two seconds. Cut it to one idea.`);
  }

  const hookIdea = typeof brief.hookIdea === "string" ? brief.hookIdea.trim() : "";
  if (hookIdea) {
    /* The idea the hook proves must be a claim, and it must connect to the
       brief's central idea — otherwise the opening is a stunt bolted onto an
       unrelated film. */
    if (!Object.values(IDEA_SHAPES).some((re) => re.test(hookIdea)))
      errors.push("hookIdea states a subject, not a claim. What does the opening PROVE?");
    const ci = String(brief.centralIdea || "").toLowerCase();
    const words = new Set(hookIdea.toLowerCase().split(/\W+/).filter((w) => w.length > 4));
    const shared = [...words].filter((w) => ci.includes(w));
    if (ci && words.size >= 3 && shared.length === 0)
      errors.push("hookIdea shares no language with centralIdea — the opening is proving a different film than the one being made.");
  }

  /* ---- Audience psychology ---------------------------------------------
     "What makes them pay attention" and "what they believe that is wrong" are
     different questions, and a brief that answers only one of them is guessing
     at the other. Both must be present, because the hook is built from the
     wrong belief and the film is aimed at the attention trigger. */
  const psy = brief.audiencePsychology;
  if (psy && typeof psy === "object") {
    for (const k of ["attentionTrigger", "wrongBelief"]) {
      if (!psy[k] || String(psy[k]).trim().length < 12)
        errors.push(`audiencePsychology.${k} is empty — ${k === "attentionTrigger"
          ? "name what makes THIS person look up (a time, a loss, a number, a contradiction)."
          : "name what they currently believe that is wrong. The film exists to change it."}`);
    }
    const hollow = EMPTY_WORDS.filter((w) =>
      `${psy.attentionTrigger || ""} ${psy.wrongBelief || ""}`.toLowerCase().includes(w));
    if (hollow.length) errors.push(`audiencePsychology leans on empty words (${hollow.join(", ")}) — say the specific thing.`);
  } else if (psy != null) {
    errors.push("audiencePsychology must name both attentionTrigger and wrongBelief — they are different questions.");
  }

  /* ---- Narration --------------------------------------------------------
     Item 6 of the handoff: the narration and what it means. The script file
     itself is read by the handoff printer; here we require the brief to carry
     how it should be spoken and what it is for. */
  const snd = brief.sound;
  if (snd && typeof snd === "object" && !Array.isArray(snd)) {
    const said = Object.values(snd).some((v) => v != null && String(v).trim().length >= 3);
    if (!said)
      errors.push("sound says nothing — the handoff must state how the narration is spoken and what it is for.");
  }

  return { ok: errors.length === 0, errors, warnings };
}

/* ---- 2. The review perspectives ----------------------------------------
   A review is eight people looking, not one person grading. Each perspective
   has a domain and a question it must answer with an observation. The verdict
   question every reviewer ultimately answers is the creative director's:
   "Would an experienced creative director consider this a compelling,
   professionally produced film?" */
export const PERSPECTIVES = [
  { key: "creative_director", asks: "Is there an idea here, and is it worth a client's money?", sees: "concept, ambition, whether the work says anything." },
  { key: "art_director",      asks: "Does every frame earn its place in the film?", sees: "composition, colour harmony, type placement, what the eye is given to read." },
  { key: "motion_designer",   asks: "Does every move have a reason, and does the type behave?", sees: "easing, reveal order, kinetic weight, where stillness is used." },
  { key: "editor",            asks: "Does the cut have rhythm and a turn?", sees: "pacing, contrast, where it breathes, transitions." },
  { key: "audience",          asks: "Does this land on a person who was not briefed?", sees: "clarity, recognition, whether the first two seconds hold." },
  { key: "client",            asks: "Would I pay for this and show it to my board?", sees: "value, clarity, whether it sells without shouting." },
  { key: "inspector",         asks: "Is any of this broken, unsafe or unlicensed?", sees: "geometry, palette, audio, licence, the rules that are not opinions." },
  /* The commercial perspective. The seven above judge craft; this one judges
     whether the film is an advert. It is the one that can fail a 94/100 film,
     and it must, because a beautiful film nobody acts on has failed at the only
     job it had. */
  { key: "prospect",          asks: "Would I stop scrolling, watch to the end, and want to know more?",
    sees: "the first two seconds, whether a stranger could say what the product does, and whether there is exactly one obvious low-risk next action." },
];

export const PERSPECTIVE_KEYS = PERSPECTIVES.map((p) => p.key);
