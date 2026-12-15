# Architecture decision — what actually fixes visually weak video

> **Historical document — read the notes before acting on it.** Migrating to
> DaVinci Resolve did not fix this by itself, because the failure was never in
> the renderer. A component library can reproduce the same problem in a new
> tool: if every component is `Background` + `RectangleMask` + `TextPlus`, an
> "upgraded" scene still has no way to hold a photograph.
>
> **The fix described here was later replaced.** The motion floor, the footage
> ceiling, the composition quotas and the counting poster gate were **deleted**:
> they measured style and could be satisfied by a slideshow of different cards
> while failing a great film. What replaced them is stated in
> [`POSTER-GATE.md`](POSTER-GATE.md) — the picture must carry the idea, judged
> by the creative-director critique, with two message-side criticals
> (`unrelated-stock`, `logo-in-every-scene`) still blocking delivery.
>
> The diagnosis below stands: the component library was the ceiling, and
> static graphics with no visual event in them are still the failure. The
> prescription (build every scene as motion, count the floors) does not.

The brief was blunt: *"the current system frequently produces boring, generic and
visually disappointing videos, even when the agent has access to excellent scripts
and creative instructions."* The instinct is to blame the renderer. The renderer
was not the main problem.

---

## 1 · Diagnosis

### 1.1 The real problem was representational, not technical

The Hyperframes engine composited one thing extremely well: **typography on a flat
gradient**. Every one of the 28 cards was a full-frame CSS layout. There was no
concept of a *shot*. So:

| a video needs | the kit could do | result |
| --- | --- | --- |
| a human being | text card with a person's name | "generic corporate slide" |
| a real interior | an abstract rounded rectangle | nothing |
| a product interface | a hand-built HTML mock | decent, but reused every time |
| a cinematic moment | a slower text reveal | not cinematic |
| depth, parallax, light | a `box-shadow` | flat |

The library had **variety within one medium** and none *across* media. That is
precisely why output reads as "presentation slides set to a voiceover". A more
beautiful CSS system would not have fixed it. **The medium was the ceiling.**

### 1.2 Motion was calibrated for safety, and safety reads as unfinished

One easing curve (`settle`) on almost everything, 34 px drifts, one transition
language. The instructive failure is an underline whose
`scaleX` was animated on the wrong axis stayed invisible for a whole scene and no
check caught it; a vertical rule was tweened on X and rendered as a stray 1 px
hairline. Motion was tuned until nothing broke, not until anything *sang*.

### 1.3 The critic was the maker

The self-scrutiny gate measured margins in pixels, caption contrast, palette
distance and duplicate hashes — all real, all useful — and then handed the score
to the same model that wrote the scene. A film can be *measurably clean* and still
be dull. The gate needs two things it lacked:

- **a hard, structural definition of "repetitive"** (composition-family run
  lengths, not perceptual hashes of nearly-empty frames), and
- **evidence that cannot be produced without looking**, checked against
  measurements the agent did not author.

### 1.4 One house style for every client

Warm cream and Alomato red for a dental clinic, an interior studio and a
real-estate team. Brand consistency is a rule; *monotony* is not a virtue.

### 1.5 No asset pipeline

There was no way to obtain a photograph of a room. The `talking-head-edit` skill
assumed footage existed; nothing acquired it. Scenes about the physical world were
made of CSS.

---

## 2 · The new architecture, and why each part is where it is

```
  creative direction  ──▶  resolve/project.json  (the single source of truth)
        (agent)                     │
                                    ├──────────────▶  plan_timeline.py  ──▶ timeline.json
                                    │                  (pure, offline, testable)
                                    ├──────────────▶  assets.py  ──▶ files + manifest + licences
                                    │                  (network, licence gate)
                                    ├──────────────▶  fusion/components ──▶ .comp files
                                    │                  (motion, no keyframe API needed)
                                    ▼
                        MCP server (stdio, Python, no deps)
                                    │
                     ┌──────────────┼───────────────┐
                     ▼              ▼               ▼
                 Resolve API    Fusion comps     Render queue
                 (the editor)   (motion)         (the delivery)
                                    │
                                    ▼
                     delivered MP4 ──▶ ffmpeg probe + frame extraction
                                    ──▶ scoring gate (4 perspectives, /100, 90)
                                    ──▶ revise the project, re-render, re-inspect
```

### 2.1 Why Resolve is the editor

Resolve gives us what the HTML pipeline structurally could not: real footage,
real transitions, a real NLE timeline, colour management, and Fusion for motion.
The brief is right that this is the upgrade that matters.

### 2.2 Why a *pure offline planner* sits in front of Resolve

The scripting API has no transactional timeline editing. Every call is immediate,
side-effecting and, on failure, half-applied. A timeline assembled by 400
individual API calls is therefore **untestable and unrecoverable**.

So the plan is computed as data first (`project.json` → `timeline.json`), with all
timing, ducking, gap-detection and repetition analysis done offline and unit
tested. The bridge then executes a *known-good* plan idempotently. This is also
what makes the whole thing work without Resolve installed: `plan_timeline.py`
runs anywhere, so tests and the demo can be verified in CI while only the thin
executor needs a GPU.

### 2.3 Why the MCP server is Python and dependency-free

Resolve's scripting module is a CPython extension. Putting it in the same process
as the tool server removes an IPC hop and a serialisation layer, and removes the
most common failure ("the bridge works but the API version skews"). It uses only
the standard library, so `install.sh` never has to resolve a compiler or a venv
conflict on an Arch box — the single biggest source of install pain for exactly
this kind of integration.

Transport: **stdio** (MCP `2025-06-18`), because every MCP host supports it and it
avoids opening a listening port on the user's machine.

### 2.4 Why Fusion expressions rather than the Resolve Python API for motion

There is no keyframe method in the Python API — verified in
`docs/RESOLVE-PLATFORM-NOTES.md` §3. Options were: (a) drive the UI (fragile,
unattended-hostile), (b) generate `.comp` files with splines (works, but
undocumented), (c) author Fusion expressions against `comp:CurrentTime`
(documented, deterministic, no keyframes). **(c)** is the default; **(b)** is used
only where an ease curve is genuinely required and is flagged per component.

### 2.5 Why audio is pre-mixed to one stem

The API cannot set a track's level or a clip's fades. Rather than ship a timeline
whose mix exists only in the UI, the mix (narration + SFX + ducking + the music
ban) is computed offline and written as a single normalised WAV. The timeline then
holds one audio clip that *is* the mix. Levels are therefore verifiable by
measurement, and "no music" is provable from the file.

### 2.6 Why assets are acquired rather than generated

The brief is explicit, and it is the correct call: a stock photograph of an actual
interior design studio communicates what a CSS gradient never will. The pipeline
enforces licence verdicts in code, records attribution verbatim, and rejects NC
and watermarked results automatically.

---

## 3 · What this architecture deliberately does *not* do

- **It does not fake Resolve calls.** If Resolve is absent, tools return a
  structured "not connected" error with the reason and a fix. Nothing pretends to
  have edited a timeline.
- **It does not claim Free edition support.** External scripting needs Studio.
- **It does not hardcode `/opt/resolve`.** Both documented roots are probed.
- **It does not let the agent author its own passing score.** Measurements are
  produced by tools; the gate cross-checks every claim against them.
- **It does not delete the frame-accurate HTML compositor.** It is demoted to an
  *asset renderer* for title plates and abstract graphics that Fusion would be
  worse at — see `docs/MIGRATION.md`. Useful code is retained; the architecture
  that produced dull videos is not.
