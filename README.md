# Alomato Edit Kit

A video production system for **Alomato**, built around **DaVinci Resolve** as the
editor. An AI agent uses it to research, write, design, acquire assets, cut, mix
and inspect a real film — and to judge its own output honestly.

The narration is the clock. Every scene is anchored to a *spoken word*, not to a
number of seconds, so a re-record does not break the edit.

```
understanding → creative development → script → narration (you, in AI Studio)
  → analysis → alignment → visual development → asset acquisition
  → Resolve: build → inspect → render → scrutiny → revision → delivery
```

## Why this exists

Generic automation video fails in a predictable way: correct, and dull. Vector
shapes and type cards, no footage, no depth, no camera language — a slide deck
that happens to move. The reasoning behind that failure mode is in
`docs/WHY-VIDEOS-WERE-WEAK.md`.

This kit takes the other path, and it offers two ways to take it. **Engine A**
renders HTML/CSS/GSAP scenes frame by frame in headless Chromium — motion design,
typography, diagrams, brand films. **Engine B** drives DaVinci Resolve over MCP
for real footage cut on real timelines. Both share one creative layer: research,
hooks, scripting, audio analysis, licensed asset acquisition, sound design, and
the same refusal to call something finished because it rendered.

```bash
npm run engine -- "Create an Instagram Reel"        # → Engine A (default)
npm run engine -- "Edit this in DaVinci Resolve"    # → Engine B
```

See [`AGENTS.md`](AGENTS.md) for the routing rules and
[`docs/TWO-ENGINES.md`](docs/TWO-ENGINES.md) for what each engine owns.

**And it refuses to plan a poster deck.** A scene made of a ground, a label, a
headline and a pill is not a shot — and a timeline of them is not a film,
however clean each frame looks. The remedy is *not* a photograph: it is a
picture that carries the idea, in whatever medium serves it. There are no
percentage targets for how much motion design or photography a film must
contain — those were deleted as arbitrary numbers. What still blocks delivery,
in either engine, is message-side:

- every picture must state the idea it carries — "relevant" is not an answer
  (`unrelated-stock`)
- brand furniture may not be used as a layout anchor (`logo-in-every-scene`)

Both are **critical**: they block delivery and cannot be argued away. The
reasoning and the exact file each rule lives in:
[`docs/POSTER-GATE.md`](docs/POSTER-GATE.md).

## The two phases, and why the render refuses

The kit produces **marketing** films, and the most expensive mistake in making
one is building picture before the voice exists. Every scene then has to be
re-timed against the real narration, which means rebuilding the film.

So production is split, and the boundary is code rather than advice:

| | what happens | may render? |
|---|---|---|
| **Phase 1** | research → audience → hook → concept → script → speech instructions | **no** |
| **Phase 2** | audio arrives, picture is built against the actual words | yes |

```bash
npm run phase   -- <slug>      # which phase, derived from evidence on disk
npm run handoff -- <slug>      # close Phase 1: freeze hook + concept + script
npm run check-speech -- <slug> # the script must pass before it can be handed over
```

A delivery render in Phase 1 exits with an explanation rather than a silent
film. Inspecting a card before a voice exists is legitimate and explicit:
`npm run render -- <slug> --no-audio`.

`handoff` writes `SPEECH-HANDOFF.json`, which records the hook, the concept and
the script that Phase 2 must honour — so the second half continues the same
film instead of quietly inventing a different one.

```bash
# Engine A · the default
npm run render -- <slug>              # Chromium → frames → FFmpeg → MP4
npm run inspect -- <slug>             # measure real frames, write QC.md

# Engine B · DaVinci Resolve
npm run resolve:demo -- <slug> --render
```

## What install/uninstall mean here

**This kit installs the MCP integration. It does not install or manage DaVinci
Resolve.** Resolve must already be on the machine.

| | touches |
|---|---|
| `install.sh` **writes** | `~/.local/share/alomato-resolve` (server, libraries, log) · one `alomato-resolve` entry in your MCP client config (backed up first) · one additive symlink at `~/.local/share/DaVinciResolve/Fusion/Scripts/Comp/alomato` |
| `uninstall.sh` **removes** | exactly those three things, plus its own env/log files |
| **never touches** | the Resolve application at `/opt/resolve` or `/home/resolve` · the project database · any media file, project folder or render |

Uninstall enforces this by name, not by comment: it refuses outright if the
target looks like a Resolve install (`/opt/resolve`, anything matching
`*resolve*`), a project file (`.db`, `.drp`, `.drt`, `.rbd`), or a media
directory. Verified — `ALO_RESOLVE_HOME=/opt/resolve ./uninstall.sh --dry-run`
answers `Refusing to delete /opt/resolve — that is DaVinci Resolve, not this kit.`

## Install

One command. It installs the MCP integration **and** the menu app.

```bash
./install.sh
```

`install.sh` is the only entry point you need. It sets up the MCP server, wires
your client(s), and as its **step 8** runs `packaging/install-app.sh` to create
the launcher and the desktop entry — then verifies the entry actually landed and
fails loudly if it did not. Use `./install.sh --no-app` if you genuinely want
the server without a GUI.

That adds **Alomato Resolve MCP Manager** to your application menu, and
`alomato-resolve` to `$PREFIX/bin`
(`app`, `install`, `uninstall`, `paths`, `doctor`, `fix-menu`). On a per-user install that is
`~/.local`; as root it is `/usr/local`. It installs the real Alomato mark
(`brand/logo/alomato-app-*.png`, derived from `alomato-mark.png`) at 32/48/64/128/256
into the theme's icon directories, and writes
exactly **one** entry: `$PREFIX/share/applications/alomato-resolve.desktop`
(`~/.local/share/applications` for a per-user install). Installing also scans the
other applications directories and removes any duplicate of its own entry, so the
launcher can never show two icons for one app.

The launcher uses an **absolute interpreter path** — never bare `python3` —
because a GUI session's `PATH` is often smaller than a terminal's. The app is
pure Python standard library, so there is no pip/virtualenv step on any distro.

**If the menu does not show it**, run:

```bash
alomato-resolve doctor
```

It checks the payload, the interpreter, the launcher's `$PATH` presence, every
applications directory, `Exec` resolution, the icon, the caches and this
session's XDG variables, and prints the exact fix for whatever is wrong.

### The app appears twice in the menu

A launcher keys entries by **desktop-file ID**, not by name or command. Two
`.desktop` files that launch the same program are two icons, even when every
field matches. One command removes every duplicate and keeps exactly one:

```bash
alomato-resolve fix-menu          # or: sh scripts/fix-menu-entries.sh
```

It scans all of them — `$XDG_DATA_DIRS`, `$XDG_DATA_HOME`, `/usr/local/share`,
`/usr/share`, and the flatpak and snap export directories — deletes any entry
that launches Alomato other than
`~/.local/share/applications/alomato-resolve.desktop`, backs each one up to
`~/.local/share/alomato-resolve/backups/menu/`, and restores the canonical entry
if it is the one missing. Entries belonging to other applications are never
touched.

A copy in a system directory needs root; the command prints the exact `sudo rm`
line rather than failing quietly. The same fix is available as a button: the
app's **Health** card reports the entry count and offers **Keep one menu entry**
when there is more than one.

If `fix-menu` reports one entry but the launcher still shows two, the duplicate
is in the launcher, not on disk — clear the launcher's cache (for rofi:
`rofi -show drun -no-cache`) or check its config for a hand-written entry.

Opening the app starts a local server and opens the manager window, where
everything else happens with clicks:

- **Start all / Stop all** — runs `app/mcpd.py`, which republishes the MCP
  server's JSON-RPC on `http://127.0.0.1:8799/mcp` so a client or a remote agent
  can drive Resolve over HTTP as well as stdio.
- **Rotate keys** — re-verifies every stored key against its provider.
- **Copy setup for an agent** — one message containing what the server is, the
  live endpoint, the config path and the two absolute rules, ready to paste as
  the first message of a fresh session.
- **Install / Re-install** — detects your Linux environment and Resolve install,
  checks dependencies, stages the MCP server, configures your MCP client, and
  **validates itself** with a real MCP handshake, the direction validator, the
  component library and a render-free self-test. Idempotent, safe to re-run.
- **Credentials** — all optional; save is verified against the provider before
  anything is written, with undo of the last rotation.
- **Clients** — wire or unwire any supported MCP client, one click each.
- **Uninstall** — restores your previous client config byte-for-byte, or
  surgically removes only its own entry, and never touches your Resolve projects
  or media.

The app is self-contained once installed (`$PREFIX/lib/alomato-resolve`), so you
can move or delete this checkout afterwards. The scripts still exist and are
still what the buttons call — `./install.sh --dry-run` and `./uninstall.sh
--dry-run` are useful for seeing a change before making it — but you never have
to type them.

**You do not need credentials.** Resolve is driven through its own local
scripting API, which is unauthenticated and same-machine; there is no Alomato
account and no cloud service. The optional keys only widen stock-asset search —
see `app/index.html` in the running app for the exact list and where to get each.

Requirements: Linux, Python 3.10+, and **DaVinci Resolve Studio** (the Free
edition cannot run external scripts — a Blackmagic limitation, not ours). Resolve
needs `Preferences → System → General → External scripting using = Local`.

## The MCP server

`resolve/mcp/server.py` — 35 tools over stdio, agent-agnostic (any MCP client
works; nothing is hardcoded to one vendor). Projects, media and bins, timelines,
clip placement and transform properties, Fusion comps and components, audio,
render, and inspection from real exported frames.

Call `resolve_status` first. It returns `mocked: true` when it is running against
the test double, so a client can never mistake a mock run for a Resolve run.

```bash
python3 scripts/run_demo.py           # full run; auto-detects Resolve
python3 scripts/run_demo.py --mock     # prove the tooling without Resolve
```

## What is in the box

| | |
|---|---|
| **Per-project creative direction** | `projects/<slug>/direction.json` — **colour + brand only** (a named palette with a reason for each colour, the logo, typography families, boundaries) plus a quality bar. Everything else about the picture is decided by the creative director from the message-side brief. Authored with `npm run direction -- <slug> --scaffold`, validated with `--check`, handed off with `--brief` (the ten message-side items; the handoff carries no look, motion or composition vocabulary). |
| **20 Fusion components** | `resolve/fusion/components/` — each a manifest + generated `.setting` + docs. Four carry **real footage** (`cinematic-shot`, `human-shot`, `environment-shot`, `device-shot`); the rest are graphics with a nine-gesture motion vocabulary. |
| **Asset acquisition** | `resolve/lib/assets.py` — licence enforcement, relevance scoring, decoded-size verification, provenance manifest. Footage and stills. |
| **Timeline planner** | `resolve/lib/plan_timeline.py` — word anchors, variety rules, transition language, SFX cue placement. Deterministic and offline. |
| **Creative direction** | `scripts/creative.mjs` + `scripts/lib/creative.mjs` — the message-side brief (client, product, audience, belief, objective, insight, central idea, tension, sound, audience psychology, hook) that the pipeline refuses to render without. The picture is never specified here. |
| **Motion engine** | `library/motion/` — the identity as behaviour: six named curves, a duration ladder, a form set that makes shapes morph into each other, and a `REFUSED` list of named anti-patterns the QC gate reports by name. There is no floor on how much motion a film contains — only the message decides. |
| **Motion cards** | `library/cards/mo-*` — five cards, each on its own motion idea: `mo-open` (a form becomes a world), `mo-kinetic` (a sentence changes its mind), `mo-ui-build` (an interface is built, then does something), `mo-field` (a signal travels a real graph), `mo-morph` (one form, four jobs). Study them for craft, then invent the film's own pictures — they are not a starting point and they are not a house style. |
| **Seams** | `form` in `engine/runtime.js` — the cut between two concepts is a cut by default. A film may choose a seam — the seed closing and opening, an iris, band, column, arc or wedge — per beat, by naming it. No shape is volunteered onto a film that never asked for it. |
| **Motion QC** | `scripts/motion-qc.mjs` — measures the rendered MP4: liveness (is anything actually happening), exposure range as evidence, and the forbidden-symbolism boundary. Exits non-zero on a critical finding. |
| **Motion cards** | `library/cards/mo-*/` — reference studies, never the default. Five motion-native cards: a form that argues (`mo-open`), kinetic type (`mo-kinetic`), an interface assembling (`mo-ui-build`), a field of data (`mo-field`), a transformation (`mo-morph`). Read them the way you read the motion analysis: for the principle, then write the film's own pictures. |
| **Footage card** | `library/cards/shot/` — still available, still photograph-led. It is not the default, not a floor, and a plan must justify every picture it uses. |
| **Quality gate** | `scripts/inspect.mjs`, `scripts/critique.mjs` — measures rendered frames and the DOM, requires an eight-perspective review with evidence, and a 90%-of-total pass mark (a ratio, so adding a category cannot lower the bar). |
| **Message-side findings** | `planPosterFindings()` in `scripts/lib/critique-rules.mjs` — the two critical findings that refuse an incoherent picture (`unrelated-stock`, `logo-in-every-scene`) before delivery. Enforced in `preflight`, `critique` and `deliver`. |
| **Previz** | `scripts/previz.py` — one frame per scene from the real assets, for judging the sequence before Resolve. |
| **Demo project** | `projects/resolve-demo/` — 18 scenes, 8 families, **14 distinct real assets across the 18 scenes**, real narration, 8 SFX cues, no music. |
| **Motion demo** | `projects/motion-demo/` — **the current demonstration.** 18 seconds, five scenes, five different visual ideas, joined by the brand transition. No photograph, no footage, no music. Passes `motion-qc` 10/10. |
| **Prior film** | `projects/studio-demo/` — a 33-second photograph-led brand film, kept as verified prior work. It scores 80/100 and is not passed; it is a record of the direction that was replaced. |
| **Benchmarks** | `references/BENCHMARKS.md` — real studio work, the principle each teaches, and what is not copied. |
| **Skills** | `skills/creative-direction/`, `skills/visual-standard/`, `skills/motion-cards/`, `skills/motion-graphics/` — how to find an idea, what "premium" means as measurements, and how to write a card in either engine without breaking the language. |
| **Reference study** | `references/MOTION-ANALYSIS.md` — six studies (Figma Config, Quran.org, Apple physics, Google choreography, measured craft rules) split into *principle taken* / *design not taken*, plus the anti-principles and what "premium" reduces to. |

## Honest status

Every script, tool and rule above is implemented and tested. The test suite runs
against a documented double of the Resolve API, so it works with or without a
GPU. Stages that require a live Resolve — building a project, exporting frames,
rendering — are marked `unverified` in `DELIVERY.md` and labelled `MOCK` in
`run_demo.py` output until they are run on a machine with Resolve installed.

That distinction is the point. The kit will not tell you a film was inspected
when no frame was ever opened.

## Reading order for an agent

1. `AGENTS.md` — Step −1 first: the question that decides the task
2. `library/motion/motion-language.js` — the identity, as behaviour
3. `references/MOTION-ANALYSIS.md` — where the language came from, and what was refused
4. `skills/creative-direction/SKILL.md` — how to have an idea before a render
5. `skills/motion-cards/SKILL.md` — how to build one
6. `docs/POSTER-GATE.md` — the failure being corrected, and what now blocks it
3. `docs/WHY-VIDEOS-WERE-WEAK.md` — the original diagnosis
4. `docs/RESOLVE-PLATFORM-NOTES.md` — what the API can actually do
5. `docs/WORKFLOW.md` — the eight stages in detail
