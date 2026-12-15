# Alomato Edit Kit — delivery

Version 2.0.0 · two production engines

This document separates **what is implemented and tested** from **what has been
verified against a real DaVinci Resolve**. Those are different claims and this
file never blurs them.

---

## 1 · The headline, honestly

There are two production engines. Engine A renders HTML/CSS/GSAP scenes in headless
Chromium and encodes with FFmpeg; Engine B drives DaVinci Resolve over MCP. Routing is
decided in code (`npm run engine -- "<request>"`), defaults to Engine A, and only
selects Resolve when the request names it.

Engine B is a 35-tool MCP server that
drives Resolve, 16 reusable Fusion components, 15 art directions, a working asset
pipeline that downloads real licensed footage, and a planner that builds a
word-anchored edit. There is a demo project that exercises all of it.

Claims below are marked **verified** only where a test or a live run produced the
result. Everything requiring a GPU, a display or a licensed Resolve build is
marked honestly, because a kit that overstates itself is worse than one that
says less.

| Claim | Status |
|---|---|
| A film cannot render without a creative brief | **verified** — an empty brief exits non-zero with 11 named problems |
| The brief gate rejects hollow language | **verified** — "modern", "clean", "engaging" fail; a real insight passes |
| The shot language is enforced | **verified** — an 85mm detail that pans is refused; a move with no reason warns |
| The footage floor is measured, not asserted | **verified** — a graphics film scores 0 under `artScore` |
| Type clipping is measured on the DOM | **verified** — 136px of planted clipping detected, then cleared when fixed |
| A review needs eight perspectives with evidence | **verified** — a category above half marks with one observation is rejected |
| The 100-point gate fails an honest 80/100 film | **verified** — see `projects/studio-demo/out/critique.json` |
| Engine A renders a real composition to a real MP4 | **verified** — 1020 frames, h264, 1920x1080, 33s |
| Engine A's output passes the QC inspector | **verified** — `out/QC.md` from measured frames |
| Engine routing picks the right engine for 23 phrasings | **verified** — `npm test` |
| `--draft` renders on 9:16 and 16:9 | **verified** — 714x1268 and 1268x714, both even |
| A `shot` card renders a licensed photograph | **verified** — five frames in the demo film |
| The demo commercial was produced, reviewed and re-cut four times | **verified** — `projects/studio-demo/out/` |
| The demo passes the 90-point gate | **no** — it scores 80/100 and is **not** delivered. The blocking defect is no narration. |
| The MCP server implements 35 Resolve operations with validated parameters | **implemented, tested** |
| The server speaks correct MCP over stdio | **verified** (live handshake, protocol error paths) |
| The tools do what they claim against a real Resolve | requires a licensed Resolve |
| A finished film was cut and rendered in Resolve | requires a licensed Resolve |
| Real licensed footage was acquired, probed and recorded | **verified** |
| The demo plan builds, validates and places all 18 scenes | **verified** (against the double) |
| Components compile from manifests to Fusion `.setting` files | **verified** |
| The styles validate and rank against a brief | **verified** |

Closing the gap needs Resolve Studio: `./install.sh`, set External scripting to
Local, restart the MCP client, then `python3 scripts/run_demo.py --render`.

---

## 2 · What was built

### 2.1 The MCP server — `resolve/mcp/server.py`

35 tools across the seven capability areas. Names are verbs on objects, every
parameter is schema-validated, every error carries a `code` and a `remediation`,
and no tool executes a shell command.

| area | tools |
|---|---|
| status | `resolve_status`, `resolve_open_page` |
| projects | `project_list`, `project_create`, `project_open`, `project_info`, `project_save`, `project_settings` |
| media | `media_bins`, `media_import`, `media_metadata` |
| timelines | `timeline_create`, `timeline_list`, `timeline_inspect` |
| clips | `clip_append`, `clip_place`, `clip_properties`, `clip_delete`, `track_add`, `marker_add` |
| Fusion | `fusion_comp_add`, `fusion_add_tool`, `fusion_set_input`, `fusion_inputs`, `fusion_expression`, `fusion_connect`, `fusion_tools`, `fusion_apply_component` |
| audio | `audio_import` |
| render | `render_settings`, `render_start`, `render_status` |
| inspection | `inspect_grab_frame`, `inspect_timeline_events` |
| pipeline | `build_timeline_from_plan` |

Design decisions worth knowing:

- **`resolve_status` reports `mocked: true`** when running against the test
  double, and names the product as `Mock Resolve`. A client cannot mistake a mock
  run for a real one.
- **`inspect_grab_frame` resolves the file Resolve actually wrote.** Resolve
  names stills `"<prefix><n>.jpg"` and ignores the requested filename; the server
  finds the produced file, renames it to the requested path, and deletes stale
  grabs of the same scene so a previous frame cannot be mistaken for the current
  one.
- **`build_timeline_from_plan` resolves assets through `manifest.json`.** A
  scene's `asset` is a manifest *name*, not a filename; treating it as a path made
  every footage scene fail while the file sat on disk.
- **It places clips at their planned frame and duration** rather than appending
  them end to end, so the picture stays locked to the narration.
- **It applies each scene's component** and reports per-scene success, plus any
  component scene that has no clip to live on.

### 2.2 Not every operation is scriptable — and the kit says so

The Python API has real gaps. Where it does, the kit uses a dependable
alternative rather than pretending:

| not scriptable | what the kit does instead |
|---|---|
| track levels, faders, fades | narration + SFX are pre-mixed to **one stem** and placed on one track, so the mix is provable from the file |
| keyframes on `TimelineItem` | Fusion **time expressions** (`time>=18 and 1 or (time/18)`) — animation without keyframes |
| setting title text through an API call | components are **owned `.comp` files** whose published inputs are bound by name |
| inserting a solid/gradient generator reliably | plates are generated at timeline size from the style palette and imported as stills |
| reordering clips | deterministic placement at planned frames, or FCPXML |
| grading beyond LUT/cache/node-enable | left to a human in the Color page; never faked |

### 2.3 The component library — `resolve/fusion/components/`

**20 components**, each with a JSON manifest, a generated Fusion `.setting`, and
generated docs. Families: footage, human, interface, typography, data, diagram,
metaphor, brand. Four carry real media through a `MediaIn`; the rest are graphics
with a nine-gesture motion vocabulary.

`kinetic-headline`, `kinetic-number`, `quote-card`, `lower-third`,
`chapter-title`, `stat-pair`, `human-silhouette`, `human-presence`,
`ai-agent-core`, `processing-flow`, `chat-exchange`, `dashboard-panel`,
`notification-stack`, `studio-team`, `before-after`, `logo-endcard`.

Conventions are uniform so they compose: stagger `12 + idx*6` frames, inputs
published as Fusion `Inputs = { Tool_Field = { Value = ... } }`, motion driven by
comp time, balanced Lua, and a Malayalam rule on every text component — **word,
line or whole-text animation only**, never per character, because a detached vowel
sign is a broken glyph and not a design choice.

Regenerate and verify: `python3 resolve/lib/build_components.py --check`.

### 2.4 The style system — `resolve/styles/`

**15 named art directions**, each defining palette, typography, composition,
spacing, hierarchy, motion, transitions, depth, lighting, graphics, component
pairing, sound direction and references:

`editorial-warm`, `modern-editorial`, `premium-cinematic`, `modern-technology`,
`sophisticated-saas`, `documentary-human`, `bold-kinetic`, `warm-intimate`,
`architectural-plan`, `after-hours-nocturne`, `swiss-grid`, `daylight-product`,
`evidence-mono`, `editorial-contrast`, `analytical-report`.

They are data, not prose. `styles.py` validates them (hex palettes, brand accent
hues within 14° of brand red 356° or gold 33°, component cross-references, the
Malayalam rule, a non-empty `transition.forbidden`) and ranks them against a plain
brief:

```
"late night missed enquiry, dark, emotional"  → after-hours-nocturne (1.00)
"interior studio brand film, warm, human"     → editorial-warm       (0.83)
"how the automation works, clear, process"    → swiss-grid           (0.83)
"dashboard and response times, data, proof"   → analytical-report    (0.67)
```

Styles are combinable: a scene may override the film's style, and the planner
rejects any unknown style id rather than rendering in an undefined aesthetic.

### 2.5 Asset acquisition — `resolve/lib/assets.py`

Search → judge → download → verify → record. Keyless (Openverse, Wikimedia
Commons, Wikimedia video; Pexels if a key is set).

Licence policy is enforced in code, not trusted to the agent: permissive
(CC0/PDM/public domain), attribution (CC BY, BY-SA, Pexels, Pixabay, Unsplash),
forbidden (NC, ND, all-rights-reserved, editorial), unknown (refused). The matcher
is token-anchored so `sync` never matches `nc`.

Beyond licence, a candidate is refused for: declared or decoded size below the
floor (1080 px stills, 720 px footage), extreme aspect, watermarks, missing credit,
3D-marketplace thumbnails, footage under 3 s, and **historical artworks** —
engravings, lithographs, museum scans — when a photograph or footage was wanted.

Relevance is anchored on the query. An early version gave a 17th-century engraving
of a grave **0.44** for "woman interior designer working" — it matched not one
query word but was high-resolution and free of generic filler. It now scores
**0.00**, and a relevant interior photograph still scores 0.82.

Every kept asset lands in `assets/manifest.json` with name, local path, source
page, URL, licence and licence URL, attribution, creator, declared vs decoded
dimensions, relevance, licence, date, intended use, sha256 and any fallbacks.
`audit` and `credits` read from it.

**Verified in this environment:** a 1920×1080, 29.07 s CC BY 3.0 night-city clip
(ffprobe-confirmed, `vp8`), a 6000×4000 CC BY interior photograph, a 6240 px
night phone photograph, and a backlit silhouette — all downloaded, decoded,
visually opened and recorded with attribution.

### 2.6 The planner — `resolve/lib/plan_timeline.py`

Turns `project.json` into `timeline.json`, offline and deterministically.
Anchors resolve from `{"word": ...}` (survives a re-record), `{"anchor": ...,
"offset": ...}`, or `{"seconds": ...}` — in that order of durability.

It refuses: unspoken anchors, first content after 0.45 s, scenes under 0.8 s,
**two anchors closer than the minimum** (which would otherwise silently overlap two clips
on one track), three consecutive scenes in one family, one family over 45% of the
film, fewer than three families, `footage` scenes without a real asset, music in
the SFX cues, cue density over 13/min, and unknown style or family ids.

### 2.7 The demo — `projects/resolve-demo/`

Real 47.26 s narration with word-level alignment. **18 scenes, 8 composition
families, longest scene 7.2 s, 17 components applied, 8 SFX cues, no music.**

Real assets: aerial night footage (1920×1080, 29 s), an interior studio (6000×4000),
a person on her phone at night (6240 px), a backlit silhouette.

Fifteen generated plates give each component scene a clip to live on. They are
**composed per family**, not stamped out: typography gets one light pool and a hard
accent rule, data gets a baseline grid with an accent bar chart, diagram a dot
field with connecting lines, interface a lit surface with a shelf, human a window
shaft, metaphor a hard off-centre vignette, brand a centred falloff. All derived
from the style's own palette.

This was not the first attempt. The first version drew one dark gradient with a
red hairline for every scene; a contact sheet of the film showed **thirteen
indistinguishable black rectangles** — the same "identical layouts" failure the
project exists to prevent, reproduced by the tooling built to avoid it. Looking at
the output is what caught it.

The run, through the MCP server:

```
[REAL] plan      18 scenes · 8 families · hash 1e62378a2ab6df91
[MOCK] connect   mock double (documented API behaviour)
[MOCK] build     18 scenes placed · 17 components applied
[MOCK] inspect   2 tracks · 19 clips · 0 gap(s) · 0 overlap(s) · 47.667s
[MOCK] audio     8 SFX cues planned at scene events · music: none
[SKIP] frames    no real Resolve: frames cannot be exported, so no visual review is claimed
[SKIP] render    pass --render with real Resolve to encode the timeline
```

That output is the honest form of this delivery: it does not claim a film.

### 2.8 The app, and the installer it drives

**The only user-facing entry point is an app.** `packaging/install-app.sh` adds
*Alomato Resolve MCP Manager* to the application menu and `alomato-resolve` to
`$PATH`. Opening it starts a local server on `127.0.0.1` and opens a manager
window in the browser. Install, re-install, credential rotation, client wiring
and uninstall are buttons in that window — the user never opens a terminal.

```
app/server.py    ThreadingHTTPServer, loopback-only, 20 routes
app/bridge.py    credential verify/rotate/revert, client wiring, services, handoff
app/mcpd.py      the real MCP server republished on 127.0.0.1:8799/mcp
app/index.html   the window: actions, agent handoff, status, credentials, clients, log
packaging/install-app.sh   launcher + desktop entry + icon; self-contained payload
app/doctor.py    `alomato-resolve doctor` — diagnoses a missing menu entry
```

Design decision worth stating: the bridge API has **no authentication**, so it
binds `127.0.0.1` and must stay there. For remote work the correct shape is to
expose the *MCP server* behind a Cloudflare tunnel with an Access policy and keep
the bridge loopback-only — see `docs/REMOTE-AGENT.md`. The tunnel carries work;
the loopback carries control. A remote agent deliberately cannot rotate keys or
uninstall.

Three controls sit at the top because they are the three things a person actually
wants to do from this window:

* **Start all** — starts `app/mcpd.py`, which spawns the real MCP server and
  republishes its JSON-RPC on `http://127.0.0.1:8799/mcp`. This is a real
  endpoint: `initialize`, `tools/list` (35) and `tools/call` all work over it, so
  an agent that only speaks HTTP can drive Resolve without a stdio transport.
  Stops becoming a disabled grey button once up — it becomes a green "Running"
  card with the live endpoint, because a disabled primary button reads as broken.
* **Stop all** — SIGTERM, then verify by *port*, not by pid. Liveness is "the
  socket answers"; a pid can outlive its process and a zombie answers `kill(0)`.
* **Rotate keys** — re-verifies every stored key against its provider and stamps
  the rotation time. It cannot invent a new key (only the user has one), so the
  honest maximum is re-verify: a refused key is reported as refused.

**Copy setup for an agent** copies one ~2.3 KB message: what the server is, the
live endpoint, the client config path, and the two absolute rules. Verified to
land in the clipboard with the endpoint and both rules present.

`install.sh` and `uninstall.sh` remain, and are what the app's buttons call. Both
are executable, idempotent and tested end to end in this environment.

**Scope, stated in the app and enforced in code.** These scripts manage the MCP
integration only — they are not a DaVinci Resolve installer or uninstaller. The
complete write set is `~/.local/share/alomato-resolve`, one client-config entry
(backed up), and one additive symlink inside the user's Fusion Scripts folder.
`uninstall.sh` now carries a `refuse_target()` guard that aborts if the target
resolves to a Resolve application directory, a project file (`.db`, `.drp`,
`.drt`, `.rbd`) or a media path — so the promise cannot rot into a comment.
Tested: `/opt/resolve`, `DaVinci Resolve Media` and `Resolve Project.db` are all
refused; the kit's own directory is allowed.

`install.sh` (8 steps): detect the Linux environment · detect Resolve at
`/opt/resolve`, `/home/resolve` or `RESOLVE_ROOT_OVERRIDE` · check dependencies ·
stage the server, libraries, components and styles in the layout the code expects ·
write the Resolve scripting configuration · configure a supported MCP client if
one exists (Claude Desktop, Cursor, Codex) or emit a portable config · **validate** ·
explain the manual steps that remain.

Validation is real, not decorative: a live MCP handshake (35 tools advertised),
`styles.py` against the installed copy, `build_components.py --check`, and a
Resolve connection attempt that correctly reports "not installed" rather than
failing.

`uninstall.sh` restores a client config **byte-identically** from the timestamped
backup, or removes only its own entry when there is no backup (verified: a config
holding `filesystem` and `github` keeps both), removes the symlink and staged
files, keeps `install.log` unless `--purge`, and refuses to delete anything
outside `$HOME`. Never touches Resolve projects, media or databases.

---

## 3 · Test results

```
PYTHONPATH=resolve/mcp python3 tests/test_mcp.py
Ran 72 tests — OK

npm test
51/51 passed, 3 skipped (needs DaVinci Resolve)
```

| suite | n | covers |
|---|---|---|
| `TestPlanner` | 26 | determinism, word anchors, contiguity, variety rules, **realism floor**, SFX, overlap rejection, style validation |
| `TestMCPProtocol` | 6 | initialize, tools/list, ping, −32602/−32601/−32700 |
| `TestMCPResolve` | 9 | full build/edit/render flow, disconnected paths, component errors |
| `TestAssets` | 15 | licence classes, relevance anchoring, artwork refusal, manifest audit |
| `TestComponents` | 7 | manifests (incl. `docs`), `--check` freshness, motion, Lua balance, Malayalam rule, families |
| `TestFrameGrab` | 3 | requested path is the path written; no stale frame returned |
| `TestMockFidelity` | 4 | the double is not more forgiving than Resolve |

Install/uninstall were exercised in five scenarios: dry run, real run, re-run
(idempotent), uninstall with a pre-existing multi-server config (byte-identical
restore), uninstall without a backup (surgical removal), and `--purge`.

---

## 3a · Two absolute studio rules

**No women on screen. No music, ever.** Both are enforced in code and tested, not
left to an agent's memory:

| rule | enforced at | test |
|---|---|---|
| no women or children on screen | `assets.py`: `FORBIDDEN_SUBJECT_TERMS` + `verdict()` (selection), ingestion guard, `audit()` (backstop, catches hand-added files) | `test_no_woman_can_be_acquired`, `test_the_demo_project_contains_no_forbidden_subject`, JS "the asset policy refuses a woman before downloading her" |
| no `human` family scenes | `plan_timeline.py`: `FORBIDDEN_FAMILIES` | `test_the_planner_refuses_a_human_scene` |
| the `human` components are unusable | manifest `brandPolicy: "not-usable"` + docs | JS "the planner refuses a human scene and the human components say why" |
| no music | `library/sfx/catalog.json` `policy.music = "forbidden"` (load throws without it), planner raises on a music cue, mixer refuses one | `test_music_is_refused_and_the_catalogue_declares_it`, JS "music is forbidden in data, not just in code" |

The demo project was rebuilt under both rules: **every photograph showing a
person was deleted** (five of them were women, two were unusable male shots), and
the remaining twelve assets depict spaces, desks, objects and streets. Where a
scene was about a person, it now shows the *trace* of one — the desk still lit,
the phone face-up, the empty studio.

The subject check matches whole words only: "mum" inside "Maximum Security
Prison" and the creator handle "Sisters.seamless" were false positives that would
have blocked legitimate textures.

---

## 3b · The poster review

A sequence can pass every technical check and still be a collection of posters
rather than storytelling. That failure is structural, not cosmetic:

| layer | defect | state |
|---|---|---|
| components | all 16 were `Background` + `RectangleMask` + `TextPlus`; none could hold a picture | **fixed** — 4 footage components with an enforced `media` contract |
| motion | every component shared one opacity fade (`12 + idx*6`) | **fixed** — 9 named choreographies |
| planner | variety counted family *labels*, so 8 families of poster passed | **fixed** — `analyse_realism`: 55% motion floor, 50% footage ceiling, 60% distinct compositions |
| assets | the demo was 15 generated plates and 3 photos | **fixed** — 11 real assets, 14 distinct across 18 scenes |
| QC | measured frames only; a tidy poster sequence passes | **fixed** — `planPosterFindings` + `planStructureFindings`: 8 critical findings, pre-render, both engines |
| skills | "nine out of ten beats should be a card"; a flat ban on stock | **rewritten** |

Proof it bites: fed a reconstruction of the old photograph-led plan,
`planPosterFindings()` returns `motion-floor` ("0/7 scenes built as motion
design, the floor is 55%"), `footage-ceiling` (71% carried by photographs) and
`repeated-layout`; `plan_timeline.py` refuses the same plan at plan time with the
same reasoning. The motion-first demo returns nothing from either gate. Five JS
and five Python tests fail if any of these rules is removed or weakened.

**A previz of the new demo** — one frame per scene, composited from the real
assets at the real timings — is at
`projects/resolve-demo/out/previz/sequence.jpg`. It is a previz, not a render:
it proves the sequence has pictures in it, and it cannot prove the motion, which
needs Resolve.

---

## 3c · Installation

`./install.sh` is the single entry point, and it installs the GUI as part of
installing. Step 8 of 9 runs `packaging/install-app.sh`, then verifies that the
`.desktop` entry exists in the active XDG applications directory and exits 1 if
it does not. `--no-app` skips the GUI deliberately. `uninstall.sh` has a matching
step that removes the entry, the launcher and the icons.

One app, one menu entry: the installer writes a single file and deletes any stale
copy of its own entry left by an earlier install, so a launcher can never show
two icons for the same program.

## 4 · What is still unverified, and how to verify it

| unverified | how to close it |
|---|---|
| Any tool against real Resolve | `./install.sh`, External scripting = Local, `python3 scripts/run_demo.py` |
| Fusion component rendering | apply each component and `inspect_grab_frame` it |
| Render output and timing | `python3 scripts/run_demo.py --render`, then `node scripts/inspect.mjs` |
| Post-render scrutiny on a Resolve render | run `critique.mjs` on the rendered MP4 |
| Malayalam shaping in Fusion | render a Malayalam headline and inspect the frame |

None of these can be claimed from this environment, and this document does not
claim them.

---

## 5 · Layout

```
resolve/mcp/server.py            35-tool MCP server (stdio)
resolve/mcp/mock_resolve.py      documented Resolve double
resolve/lib/plan_timeline.py     project.json -> timeline.json
resolve/lib/assets.py            search/acquire/audit/credits
resolve/lib/build_components.py  manifests -> .setting + docs
resolve/lib/styles.py            validate + rank styles
resolve/fusion/components/       20 components (manifest, .setting, docs)
resolve/styles/                  15 art directions
scripts/run_demo.py              full MCP-driven demo run
scripts/make_plates.py           style-derived background plates
scripts/previz.py                one frame per scene from the real assets
scripts/{inspect,critique,deliver}.mjs   quality gate + poster gate
projects/resolve-demo/           the demo film
tests/test_mcp.py                72 tests
install.sh  uninstall.sh         the only two entry points
AGENTS.md  README.md  DELIVERY.md  docs/
docs/POSTER-GATE.md              the failure, the rules, the ten questions
```
