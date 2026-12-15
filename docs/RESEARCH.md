# Design research

What this kit borrowed, what it rejected, and why. Kept in the repository so a
future maintainer does not repeat the analysis.

## Reference studied

**Herk Edit Kit** (github.com/nateherkai/herk-edit-kit) — a portable video
editing kit for coding agents, built on HyperFrames. Studied at the source level:
`AGENTS.md`, `MOTION_PHILOSOPHY.md`, the 15 skill documents, `scripts/preflight.mjs`,
the style-library blueprint, the design-spec format, and the test layout.

It is an impressive piece of engineering. It is also somebody else's product, and
much of it does not survive contact with a different context.

## What was genuinely useful (concepts, reimplemented)

| Idea | Why it holds | How Alomato implements it |
| --- | --- | --- |
| **The narration/transcript is the timing authority** | Estimating scene times from a script is the single biggest source of drift | `analyze` + `align` produce measured timings; the plan anchors to them |
| **A preflight gate before rendering** | Rendering is expensive; validation is free | `scripts/preflight.mjs`, with brand-specific checks added |
| **Constraint-driven motion ("laws")** | A named, small set of rules beats per-project taste | `brand/BRAND.md` §Motion, plus `skills/motion-graphics/SKILL.md` |
| **A design-spec-per-style blueprint** | Forces the design decision before the HTML | One brand, one spec; cards are the reusable unit instead of styles |
| **Card taxonomy (takeover vs overlay)** | Correct distinction, keeps pacing honest | Card families: statement/chapter (full) vs lower-third (overlay) |
| **Quality gates with evidence** | "It rendered" ≠ "it's good" | `inspect` produces measured findings + contact sheets, and the skill mandates looking at them |
| **Skill documents as the agent interface** | This is how an agent actually learns a workflow | Seven focused skills, with an honesty rule about what was verified |
| **A deterministic, seekable composition model** | Required for frame-accurate placement | `resolve/lib/plan_timeline.py`: every scene resolved to an exact frame, so two runs of the same plan are identical |

## What was unnecessary or wrong for this context

| Herk approach | Problem here | Alomato's choice |
| --- | --- | --- |
| HyperFrames as the renderer | A framework that brings its own conventions (composition tags, sub-composition anchors, a Studio UI), a large dependency, and a learning surface. It also encourages 12 example video projects in-repo. | ~300 lines of our own runtime: a scene stack, a seek function, a GSAP timeline per scene, Playwright capture. Understood in ten minutes, debuggable in one. |
| 406 style-library cards + registry.json (248 KB) | Enormous surface, inconsistent quality, and a catalogue an agent must search. | A small card library as *tools*, each with sample data and a documented data shape — and scenes authored directly, never chosen from a catalogue. Depth over breadth. |
| 12 published example projects with final MP4s | ~789 MB of media. Impossible under a 120 MB budget, and mostly personal brand material. | One 47s reference project (24 MB), built with the kit, plus a gallery renderer. |
| ElevenLabs / Kie.ai transcription and B-roll | Paid services, provider-specific scripts, API keys. | No paid dependency. ASR is optional and local (`faster-whisper`); B-roll is not assumed at all. |
| "Black is the canvas, 90% of the frame is black, chrome gradients, neon" | Entirely wrong for a warm, light, human brand. | Warm background, ink type, two accents, no glow, no chrome. |
| Two skill trees (`.claude` + `.agents`) kept in sync by a script | Duplicate sources of truth | One `skills/` tree, readable by any agent. |
| Sub-composition beat anchoring (`data-anchor` + transcript phrase matching) | Powerful, but adds a whole validation layer and an authoring constraint | Scenes are placed on measured times; one seek model, no sub-compositions |
| Nested `video-projects/` with gitignored renders | Confusing for a fresh clone | `projects/<slug>/` with a clear `out/` contract |

## What was incompatible with a remote, isolated Linux environment

- Dependence on a desktop app or a local media library.
- Provider-specific API integrations requiring keys (`TOOLS-AND-API-KEYS.md`).
- Any workflow that assumes the agent can see the user's local files.
- Large binary media in the repository.

Alomato assumes: a Linux container, Node, Chromium, FFmpeg, network access for
the narration URL only, and a hard storage budget.

## What was improved beyond the reference

1. **Audio-driven by construction.** Timings come from measured speech, and
   alignment reconciles ASR timing against the written script so captions are
   spelled correctly.
2. **A single brand, enforced.** Preflight fails off-palette plans; the CSS is
   token-only.
3. **Storage discipline as a feature.** Frames are deleted after encode; QC keeps
   contact sheets, not 78 full-size frames.
4. **Honest verification.** The QC report separates automated checks from the
   visual review that a human (or agent) must actually perform, and the skills
   forbid claiming one as the other.
5. **Google AI Studio Generate Speech as a first-class hand-off** — the tag
   semantics (inline vocal events vs sustained Style instructions) are documented
   instead of assumed.
6. **Malayalam support** with English technical terms and English tags.

## What was not copied

No Herk code, no CSS, no card designs, no example footage, no brand assets, no
prompts. The concepts in the table above are architectural ideas; every line of
implementation, every card and every rule in this repository was written for
Alomato. The repository does not reference, install, or depend on Herk Edit Kit
at runtime — enforced by a test.
