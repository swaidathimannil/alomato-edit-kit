# Install

Two scripts. There is no third step, and nothing to paste into a shell beyond
these two commands.

```bash
./install.sh
./uninstall.sh
```

## The menu app

`./install.sh` installs the GUI automatically (step 8 of 9). It creates:

- `<prefix>/bin/alomato-resolve` — the launcher, with an absolute interpreter
- `<prefix>/share/applications/alomato-resolve.desktop` — the menu entry
- `<prefix>/share/icons/hicolor/*/apps/alomato-resolve.png` — 32…256 px

`<prefix>` is `~/.local` for a normal user, `/usr/local` under `sudo`. Both
`install.sh` and `packaging/install-app.sh` honour `ALO_PREFIX`.

The install verifies the entry exists before reporting success. If it does not
appear in your launcher, `alomato-resolve doctor` names the failing layer.

## Requirements

- **Linux** (Omarchy/Arch, Debian/Ubuntu, Fedora/Rocky). Resolve's own supported
  platform is Rocky Linux 8.6; other distributions work but may need Resolve in a
  container of its own.
- **DaVinci Resolve Studio.** The Free edition cannot run external scripts — that
  is a Blackmagic limitation, not a setting you can change. Studio is required for
  the MCP server to do anything.
- **Python 3.10+** (3.13 is fine). Resolve 21.1+ bundles its own Python 3.14 at
  `/opt/resolve/bin/ResolvePython`; `install.sh` prefers it when it exists.
- Optional: `ffmpeg`/`ffprobe` on `PATH`. If they are missing, the kit uses the
  static builds in `node_modules`.

## What install.sh does

Eight steps, all idempotent, all safe to re-run:

1. **Detect the environment** — distribution, architecture, Python.
2. **Detect Resolve** — `/opt/resolve`, `/home/resolve`, or `RESOLVE_ROOT_OVERRIDE`.
   If it is missing the install still completes and says so; the server then
   reports `connected: false` until Resolve exists.
3. **Check dependencies** — Python version, Pillow, ffmpeg/ffprobe.
4. **Stage the server** — `server.py`, the libraries, the components and the
   styles into `~/.local/share/alomato-resolve/mcp/`, in the layout the code
   resolves relative to.
5. **Write the Resolve scripting configuration** — `env.sh` with
   `RESOLVE_SCRIPT_API`, `RESOLVE_SCRIPT_LIB` and `PYTHONPATH`.
6. **Configure an MCP client** — Claude Desktop, Cursor or Codex if found,
   backing up any existing config first; otherwise a portable
   `mcp-client-config.json` you can paste anywhere.
7. **Validate** — a live MCP handshake (35 tools), `styles.py` and
   `build_components.py --check` against the *installed* copies, and a Resolve
   connection attempt. Failures are reported, not hidden.
8. **Tell you what remains** — the two Resolve settings only a human can change.

State is recorded in `~/.local/share/alomato-resolve/install-state.json`, and
everything is logged to `install.log` beside it.

## The two manual steps

Only you can do these, in Resolve:

1. **Use DaVinci Resolve Studio** (not Free).
2. **Preferences → System → General → External scripting using = Local.**

Then open a project and leave Resolve running.

## Verify

```bash
python3 scripts/run_demo.py
```

It will tell you whether it is talking to Resolve or to the test double. If it
says `MOCK`, Resolve is not reachable — that is a fact about the host, not a
failure of the install.

## Options

```bash
./install.sh --dry-run        # show every action, change nothing
./install.sh --client cursor  # target a specific client
./install.sh --no-client      # skip client configuration entirely
```

## Uninstall

```bash
./uninstall.sh            # remove the integration, keep your projects
./uninstall.sh --dry-run  # show what would be removed
./uninstall.sh --purge    # also remove the log and the install directory
```

It restores your previous MCP client configuration byte-for-byte from the backup
`install.sh` made, or — if there is no backup — removes only the
`alomato-resolve` entry and leaves every other server untouched. It never deletes
Resolve projects, media, or databases, and it refuses to remove anything outside
your home directory.

## Troubleshooting

| symptom | cause |
|---|---|
| `connected: false`, error mentions the module | Resolve is not running, or `RESOLVE_SCRIPT_API` is wrong |
| `connected: false`, error mentions Studio | you are on the Free edition |
| Resolve is running but the server cannot see it | External scripting is set to None instead of Local |
| `no styles found` | the libraries were staged in the wrong layout — re-run `./install.sh` |
| tools return `mocked: true` | `ALO_MCP_USE_MOCK` is set, or a test harness is active |
