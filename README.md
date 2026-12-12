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

**And it refuses to plan a poster deck at all.** A scene made of a ground, a
label, a headline and a pill is not a shot — and a timeline of them is not a
film, however clean each frame looks. The **motion floor** rejects that shape
before it reaches Resolve: components that carry real choreography, a nine-gesture
motion vocabulary instead of one fade, a planner with a coverage threshold, and
four **critical** findings (`poster-film`, `graphics-only-scenes`,
`repeated-layout`, `logo-in-every-scene`) that block delivery. The reasoning,
the ten questions and the exact file each rule lives in:
[`docs/POSTER-GATE.md`](docs/POSTER-GATE.md).

```bash
# Engine A · the default
npm run render -- <slug>              # Chromium → frames → FFmpeg → MP4
npm run inspect -- <slug>             # measure real frames, write QC.md

# Engine B · DaVinci Resolve
npm run resolve:demo -- <slug> --render
npm run resolve:poster -- projects/<slug>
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
  **validates itself** with a real MCP handshake, the component/style libraries
  and a render-free self-test. Idempotent, safe to re-run.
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
| **15 visual styles** | `resolve/styles/` — palette, type, composition, motion, transitions, depth, light, graphics, component pairing, sound. Rank them against a brief: `python3 resolve/lib/styles.py --for "..."`. |
| **20 Fusion components** | `resolve/fusion/components/` — each a manifest + generated `.setting` + docs. Four carry **real footage** (`cinematic-shot`, `human-shot`, `environment-shot`, `device-shot`); the rest are graphics with a nine-gesture motion vocabulary. |
| **Asset acquisition** | `resolve/lib/assets.py` — licence enforcement, relevance scoring, decoded-size verification, provenance manifest. Footage and stills. |
| **Timeline planner** | `resolve/lib/plan_timeline.py` — word anchors, variety rules, transition language, SFX cue placement. Deterministic and offline. |
| **Creative direction** | `scripts/creative.mjs` + `scripts/lib/creative.mjs` — a brief the pipeline refuses to render without, a shot language (distance/lens/light/motion/subject) that preflight enforces, and craft standards as numbers. |
| **Motion engine** | `library/motion/` — the identity as behaviour: six named curves, a duration ladder, four verbs (`FOCUS / ASSEMBLE / DISPERSE / RESOLVE`), a 48-vertex form set that makes any shape morph into any other, and a `REFUSED` list of ten named anti-patterns the QC gate reports by name. |
| **Motion cards** | `library/cards/mo-*` — five proven cards, each on its own motion idea: `mo-open` (a form becomes a world), `mo-kinetic` (a sentence changes its mind), `mo-ui-build` (an interface is built, then does something), `mo-field` (a signal travels a real graph), `mo-morph` (one form, four jobs). Needs three more. |
| **Brand transition** | `form` in `engine/runtime.js` — the cut between two concepts is carried by the seed closing and opening. Takes a direction, so it can be phrased differently scene to scene. |
| **Motion QC** | `scripts/motion-qc.mjs` — measures the rendered MP4: liveness, simultaneous motion, layer count, ambient presence, easing, overshoot, transition variety, exposure range, the `RESOLVE` budget, and the motion share. Exits non-zero on a critical finding. |
| **Footage card** | `library/cards/shot/` — still available, still photograph-led. It is no longer the default and no longer the floor. |
| **Quality gate** | `scripts/inspect.mjs`, `scripts/critique.mjs` — measures rendered frames and the DOM, requires a seven-perspective review with evidence, 90/100 pass mark. |
| **Poster gate** | `planPosterFindings()` in `scripts/lib/critique-rules.mjs` — four critical findings that refuse a slideshow before it is rendered. Enforced in `preflight`, `critique` and `deliver`. |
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
