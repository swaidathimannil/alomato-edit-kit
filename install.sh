#!/usr/bin/env bash
# =============================================================================
# Alomato Edit Kit — installer
#
# Sets up the DaVinci Resolve MCP integration on Linux and wires it into your
# MCP client(s). This is the ONLY installation entry point: there is no second
# script to run and no manual command sequence afterwards.
#
#   ./install.sh                 # install for the current user
#   ./install.sh --dry-run       # show every change, touch nothing
#   ./install.sh --no-client     # set up the server, skip MCP client config
#   ./install.sh --client NAME   # force one client: claude|codex|cursor|generic
#   ./install.sh --no-app        # skip the menu app (server + clients only)
#   ./install.sh --unattended    # no prompts (CI / scripted)
#
# This installs the MCP integration ONLY. It does not install, upgrade or modify
# DaVinci Resolve itself — Resolve must already be on the machine, and the only
# thing written inside Resolve's user area is one additive symlink into your
# Fusion Scripts folder (removed again by uninstall.sh).

Design rules, in order of priority:
#   1. Never write outside $HOME and the paths printed at the start.
#   2. Never overwrite an existing config without saving a timestamped backup
#      and saying so.
#   3. Be idempotent: running twice changes nothing the second time.
#   4. Report honestly. If Resolve is missing or is the Free edition, say so and
#      explain exactly what still works and what does not. Do not pretend.
#
# Supported: any Linux with Python 3.8+. Tested on Debian; the Resolve paths
# cover both /opt/resolve and /home/resolve. See docs/RESOLVE-MCP.md §Testing.
# =============================================================================
set -euo pipefail

KIT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INSTALL_DIR="${ALO_RESOLVE_HOME:-$HOME/.local/share/alomato-resolve}"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}"
MCP_DIR="$INSTALL_DIR/mcp"       # <root>/mcp: server.py lives here
LIB_DIR="$MCP_DIR/lib"           # <root>/mcp/lib -> the components sit at ../fusion from here
STATE_FILE="$INSTALL_DIR/install-state.json"
LOG_FILE="$INSTALL_DIR/install.log"

DRY_RUN=0
SKIP_CLIENT=0
SKIP_APP=0
UNATTENDED=0
FORCED_CLIENT=""

# ---- output helpers ---------------------------------------------------------
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  B=$'\033[1m'; DIM=$'\033[2m'; R=$'\033[0m'
  OKC=$'\033[32m'; WARN=$'\033[33m'; ERRC=$'\033[31m'; ACC=$'\033[36m'
else
  B=""; DIM=""; R=""; OKC=""; WARN=""; ERRC=""; ACC=""
fi
# Logging is per-message, NOT via `exec > >(tee ...)`. That construct is racy:
# tee runs in a subshell, so lines written just before exit — including the
# entire validation section — can be dropped, and a failed validation then looks
# like a silent success. Writing the log explicitly makes the last line as
# reliable as the first.
_log() { printf '%s\n' "$*" >> "$LOG_FILE" 2>/dev/null || true; }
step() { printf "\n${B}%s${R}\n" "$*"; _log ""; _log "== $*"; }
ok()   { printf "  ${OKC}✓${R} %s\n" "$*"; _log "  OK   $*"; }
warn() { printf "  ${WARN}!${R} %s\n" "$*"; _log "  WARN $*"; }
err()  { printf "  ${ERRC}✗${R} %s\n" "$*" >&2; _log "  ERR  $*"; }
info() { printf "  ${DIM}%s${R}\n" "$*"; _log "       $*"; }
run()  { if [ "$DRY_RUN" = 1 ]; then printf "  ${ACC}would run:${R} %s\n" "$*"; else "$@"; fi; }

die() { err "$*"; printf "\n${ERRC}Installation stopped.${R} Nothing was left half-configured.\n" >&2; exit 1; }

# ---- argument parsing -------------------------------------------------------
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --no-client) SKIP_CLIENT=1 ;;
    --unattended) UNATTENDED=1 ;;
    --no-app) SKIP_APP=1 ;;
    --client) shift; FORCED_CLIENT="${1:-}" ;;
    --help|-h) sed -n '2,32p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) die "Unknown option: $1 (try --help)" ;;
  esac
  shift
done

mkdir -p "$INSTALL_DIR" 2>/dev/null || true
: > "$LOG_FILE" 2>/dev/null || true

printf "${B}Alomato Edit Kit${R} — DaVinci Resolve MCP installer\n"
info "kit:      $KIT_DIR"
info "installs:  $INSTALL_DIR"
info "logs:     $LOG_FILE"
[ "$DRY_RUN" = 1 ] && warn "DRY RUN — no files will be written"

# =============================================================================
step "1/9 · Detecting the Linux environment"
# =============================================================================
[ "$(uname -s)" = "Linux" ] || die "This integration targets Linux. Detected $(uname -s)."
ARCH="$(uname -m)"
DISTRO="unknown"; DISTRO_ID="unknown"
if [ -r /etc/os-release ]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  DISTRO="${PRETTY_NAME:-unknown}"; DISTRO_ID="${ID:-unknown}"
fi
ok "$DISTRO · $ARCH"
case "$ARCH" in
  x86_64|amd64) ;;
  *) warn "Resolve is only officially supported on x86_64. Continue only if you know your build works." ;;
esac
case "$DISTRO_ID" in
  arch|omarchy|endeavouros|manjaro)
    info "Arch-family detected. Blackmagic supports Rocky Linux; Resolve itself may"
    info "need a distrobox/container. This integration is distro-agnostic Python, so"
    info "it works either way as long as Resolve's scripting API is readable."
    ;;
  rocky|rhel|centos) ok "Blackmagic's officially supported base." ;;
  *) info "Not a Blackmagic-supported distro (they support Rocky Linux 8.6). Fine for"
     info "the MCP; Resolve may need a container of its own." ;;
esac

# =============================================================================
step "2/9 · Detecting DaVinci Resolve"
# =============================================================================
RESOLVE_ROOT=""
for candidate in "${RESOLVE_ROOT_OVERRIDE:-}" /opt/resolve /home/resolve; do
  [ -n "$candidate" ] || continue
  if [ -x "$candidate/bin/resolve" ]; then RESOLVE_ROOT="$candidate"; break; fi
done
SCRIPT_API=""
SCRIPT_LIB=""
BUNDLED_PY=""
if [ -n "$RESOLVE_ROOT" ]; then
  ok "DaVinci Resolve found at $RESOLVE_ROOT"
  for api in "$RESOLVE_ROOT/Developer/Scripting"; do
    [ -d "$api/Modules" ] && SCRIPT_API="$api"
  done
  [ -f "$RESOLVE_ROOT/libs/Fusion/fusionscript.so" ] && SCRIPT_LIB="$RESOLVE_ROOT/libs/Fusion/fusionscript.so"
  [ -x "$RESOLVE_ROOT/bin/ResolvePython" ] && BUNDLED_PY="$RESOLVE_ROOT/bin/ResolvePython"
  if [ -n "$SCRIPT_API" ]; then ok "scripting API: $SCRIPT_API"; else
    warn "No Developer/Scripting under $RESOLVE_ROOT — the API ships with Resolve Studio."; fi
  if [ -n "$SCRIPT_LIB" ]; then ok "native lib:   $SCRIPT_LIB"; else
    warn "fusionscript.so not found — the API may be incomplete on this install."; fi
  [ -n "$BUNDLED_PY" ] && ok "bundled interpreter: $BUNDLED_PY (21.1+: needs no env vars)"
else
  warn "DaVinci Resolve was not found in /opt/resolve or /home/resolve."
  info "The MCP server will still install and will report 'not connected' until"
  info "Resolve exists. Set RESOLVE_ROOT_OVERRIDE=/path/to/resolve and re-run if it"
  info "lives somewhere unusual."
fi
RESOLVE_VERSION=""
if [ -n "$RESOLVE_ROOT" ]; then
  RESOLVE_VERSION="$(grep -oE 'RESOLVE_[0-9]+_[0-9]+[a-z0-9.]*' "$RESOLVE_ROOT"/.version 2>/dev/null | head -1 || true)"
  [ -n "$RESOLVE_VERSION" ] && info "version marker: $RESOLVE_VERSION"
fi

# =============================================================================
step "3/9 · Checking dependencies"
# =============================================================================
PYTHON=""
for py in python3.12 python3.11 python3.10 python3; do
  if command -v "$py" >/dev/null 2>&1; then
    if "$py" -c 'import sys; raise SystemExit(0 if sys.version_info >= (3,8) else 1)' 2>/dev/null; then
      PYTHON="$(command -v "$py")"; break
    fi
  fi
done
[ -n "$PYTHON" ] || die "Python 3.8+ is required and was not found. Install python3 and re-run."
ok "python: $PYTHON ($("$PYTHON" -c 'import platform;print(platform.python_version())'))"

if [ -n "$BUNDLED_PY" ]; then
  info "Resolve 21.1+ ships its own interpreter; that is preferred at runtime."
fi

# Optional but genuinely useful, and reported honestly rather than installed
# silently behind your back.
check_opt() {
  local cmd="$1" why="$2"
  if command -v "$cmd" >/dev/null 2>&1; then ok "$cmd: found"
  else warn "$cmd not found — $why"; fi
}
check_opt ffmpeg "needed for delivery inspection; the kit also ships ffmpeg-static via npm"
check_opt ffprobe "used for probing rendered output"
if [ -n "$PYTHON" ] && "$PYTHON" -c 'import PIL' 2>/dev/null; then
  ok "Pillow: found (asset verification)"
else
  warn "Pillow not importable — asset size verification needs it."
  info "Install with: $PYTHON -m pip install --user Pillow   (optional but recommended)"
fi

# =============================================================================
step "4/9 · Installing the MCP server"
# =============================================================================
[ -f "$KIT_DIR/resolve/mcp/server.py" ] || die "resolve/mcp/server.py missing — is this the kit root?"
run mkdir -p "$MCP_DIR" "$LIB_DIR"
copy_tree() {
  local src="$1" dst="$2"
  if [ "$DRY_RUN" = 1 ]; then printf "  ${ACC}would copy:${R} %s -> %s\n" "$src" "$dst"; return; fi
  mkdir -p "$dst"
  cp -f "$src"/*.py "$dst"/ 2>/dev/null || true
}
copy_tree "$KIT_DIR/resolve/mcp" "$MCP_DIR"
copy_tree "$KIT_DIR/resolve/lib" "$LIB_DIR"
# Components are data the server and libs read at runtime. They must
# sit next to the mcp/ dir (lib/../fusion), so they go under the mcp root — NOT
# in a separate resolve/ tree. (There is no style library: a film's visual
# identity is authored per project in direction.json.)
for d in fusion; do
  if [ -d "$KIT_DIR/resolve/$d" ]; then
    if [ "$DRY_RUN" = 1 ]; then
      printf "  ${ACC}would sync:${R} resolve/%s -> %s/%s\n" "$d" "$MCP_DIR" "$d"
    else
      mkdir -p "$MCP_DIR/$d"
      cp -R "$KIT_DIR/resolve/$d/." "$MCP_DIR/$d/"
    fi
  fi
done
# The SFX catalog and its files are read at RUNTIME by plan_timeline.py: a cue
# that names a category is resolved to a real, licensed file from here. Without
# it the installed copy plans a silent mix, so it is part of the payload, not an
# optional extra.
if [ -d "$KIT_DIR/library/sfx" ]; then
  if [ "$DRY_RUN" = 1 ]; then
    printf "  ${ACC}would sync:${R} library/sfx\n"
  else
    mkdir -p "$MCP_DIR/library"
    cp -R "$KIT_DIR/library/sfx" "$MCP_DIR/library/" 2>/dev/null || true
  fi
fi
# Ship the docs with the install so an agent working from the installed copy can
# still read the workflow and the MCP reference.
# The gate scripts and previz are part of the documented workflow; an install
# without them tells an agent to run commands that are not there.
for d in scripts skills; do
  if [ -d "$KIT_DIR/$d" ]; then
    if [ "$DRY_RUN" = 1 ]; then
      printf "  ${ACC}would sync:${R} %s\n" "$d"
    else
      mkdir -p "$INSTALL_DIR/$d"
      cp -R "$KIT_DIR/$d/." "$INSTALL_DIR/$d/" 2>/dev/null || true
    fi
  fi
done
for d in docs; do
  if [ -d "$KIT_DIR/$d" ]; then
    if [ "$DRY_RUN" = 1 ]; then
      printf "  ${ACC}would sync:${R} %s\n" "$d"
    else
      mkdir -p "$INSTALL_DIR/$d"
      cp -R "$KIT_DIR/$d/." "$INSTALL_DIR/$d/" 2>/dev/null || true
    fi
  fi
done
for f in AGENTS.md README.md DELIVERY.md; do
  [ -f "$KIT_DIR/$f" ] && { [ "$DRY_RUN" = 1 ] || cp -f "$KIT_DIR/$f" "$INSTALL_DIR/$f"; }
done
ok "server + libraries staged in $INSTALL_DIR"

# =============================================================================
step "5/9 · Writing Resolve scripting configuration"
# =============================================================================
ENV_FILE="$INSTALL_DIR/env.sh"
if [ "$DRY_RUN" = 1 ]; then
  info "would write $ENV_FILE"
else
  {
    echo "# Generated by install.sh — sourced by the MCP launcher. Safe to delete."
    echo "# Sets the three variables Resolve's scripting README requires on Linux."
    [ -n "$SCRIPT_API" ] && echo "export RESOLVE_SCRIPT_API=\"$SCRIPT_API\""
    [ -n "$SCRIPT_LIB" ] && echo "export RESOLVE_SCRIPT_LIB=\"$SCRIPT_LIB\""
    [ -n "$SCRIPT_API" ] && echo "export PYTHONPATH=\"\${PYTHONPATH:-}:$SCRIPT_API/Modules\""
    [ -n "$BUNDLED_PY" ] && echo "# Resolve 21.1+ bundled interpreter: $BUNDLED_PY"
    echo "export ALO_RESOLVE_HOME=\"$INSTALL_DIR\""
  } > "$ENV_FILE"
  chmod 0644 "$ENV_FILE"
fi
if [ -n "$SCRIPT_API" ]; then
  ok "RESOLVE_SCRIPT_API → $SCRIPT_API"
else
  warn "RESOLVE_SCRIPT_API not set (no Developer/Scripting found). The server will"
  warn "search the documented default locations at runtime."
fi

# Convenience symlink into the user's Fusion Scripts dir, so the components can
# also be used by hand from Resolve's own menu. Purely additive.
FUSION_SCRIPTS="$HOME/.local/share/DaVinciResolve/Fusion/Scripts/Comp"
if [ -d "$HOME/.local/share/DaVinciResolve" ] || [ -n "$RESOLVE_ROOT" ]; then
  if [ "$DRY_RUN" = 1 ]; then
    info "would link components into $FUSION_SCRIPTS/alomato"
  else
    mkdir -p "$FUSION_SCRIPTS" 2>/dev/null || true
    ln -sfn "$INSTALL_DIR/resolve/fusion/components" "$FUSION_SCRIPTS/alomato" 2>/dev/null \
      && ok "linked components into Resolve's Scripts menu" \
      || warn "could not link into $FUSION_SCRIPTS (not fatal)"
  fi
fi

# =============================================================================
step "6/9 · Configuring MCP clients"
# =============================================================================
SERVER_CMD="$PYTHON"
SERVER_ARGS=("$MCP_DIR/server.py")

# Prefer Resolve's own interpreter when it exists: it imports the module with no
# env vars at all, which removes the most common class of connection failure.
if [ -n "$BUNDLED_PY" ]; then
  SERVER_CMD="$BUNDLED_PY"
fi

write_client_config() {
  local name="$1" path="$2" fmt="$3"
  if [ "$SKIP_CLIENT" = 1 ]; then info "skipping $name (--no-client)"; return; fi
  local dir; dir="$(dirname "$path")"
  if [ "$DRY_RUN" = 1 ]; then
    printf "  ${ACC}would configure:${R} %s → %s\n" "$name" "$path"; return
  fi
  mkdir -p "$dir"
  if [ -f "$path" ]; then
    local backup="$path.alomato-backup-$(date +%Y%m%d%H%M%S)"
    cp "$path" "$backup"
    info "backed up existing config → $(basename "$backup")"
  fi
  if command -v "$PYTHON" >/dev/null 2>&1; then
    "$PYTHON" - "$path" "$fmt" "$SERVER_CMD" "${SERVER_ARGS[0]}" "$INSTALL_DIR/env.sh" <<'PYEOF'
import json, os, sys
path, fmt, cmd, arg, envfile = sys.argv[1:6]
entry = {"command": cmd, "args": [arg]}
env = {}
if os.path.exists(envfile):
    for line in open(envfile, encoding="utf-8"):
        line = line.strip()
        if line.startswith("export ") and "=" in line:
            k, _, v = line[len("export "):].partition("=")
            env[k] = v.strip().strip('"').replace("${PYTHONPATH:-}", os.environ.get("PYTHONPATH", ""))
if env:
    entry["env"] = env
data = {}
if os.path.exists(path):
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh) or {}
    except (json.JSONDecodeError, OSError):
        data = {}
if fmt == "toml":
    # Minimal, safe TOML append: we never rewrite an existing file wholesale.
    block = ("\n[mcp_servers.alomato-resolve]\n"
             f'command = "{cmd}"\nargs = ["{arg}"]\n')
    if env:
        block += "\n[mcp_servers.alomato-resolve.env]\n"
        for k, v in env.items():
            block += f'{k} = "{v}"\n'
    text = open(path, encoding="utf-8").read() if os.path.exists(path) else ""
    if "[mcp_servers.alomato-resolve]" in text:
        print("  already present")
    else:
        open(path, "a", encoding="utf-8").write(block)
    sys.exit(0)
data.setdefault("mcpServers", {})
data["mcpServers"]["alomato-resolve"] = entry
with open(path, "w", encoding="utf-8") as fh:
    json.dump(data, fh, indent=2)
PYEOF
    ok "$name configured"
  else
    warn "$name: no python available to write config safely"
  fi
}

CLIENT="${FORCED_CLIENT:-}"
if [ -z "$CLIENT" ]; then
  if [ -d "$CONFIG_DIR/Claude" ] || [ -d "$HOME/Library/Application Support/Claude" ]; then CLIENT="claude"
  elif [ -d "$HOME/.codex" ]; then CLIENT="codex"
  elif [ -d "$HOME/.cursor" ]; then CLIENT="cursor"
  else CLIENT="generic"; fi
  info "detected client: $CLIENT (override with --client)"
fi

case "$CLIENT" in
  claude)  write_client_config "Claude Desktop" "$CONFIG_DIR/Claude/claude_desktop_config.json" json ;;
  codex)   write_client_config "Codex" "$HOME/.codex/config.toml" toml ;;
  cursor)  write_client_config "Cursor" "$HOME/.cursor/mcp.json" json ;;
  generic) info "no MCP client detected — writing a portable config you can paste"
           if [ "$DRY_RUN" = 0 ]; then
             mkdir -p "$INSTALL_DIR"
             "$PYTHON" - "$INSTALL_DIR/mcp-client-config.json" "$SERVER_CMD" "${SERVER_ARGS[0]}" <<'PY'
import json, sys
path, cmd, arg = sys.argv[1:4]
json.dump({"mcpServers": {"alomato-resolve": {"command": cmd, "args": [arg]}}},
          open(path, "w", encoding="utf-8"), indent=2)
PY
             ok "wrote $INSTALL_DIR/mcp-client-config.json"
           fi ;;
  *) die "Unknown --client '$CLIENT' (claude|codex|cursor|generic)" ;;
esac

# =============================================================================
step "7/9 · Validating the installation"
# =============================================================================
FAILED=0
if [ "$DRY_RUN" = 0 ]; then
  # a) the server starts and answers a real MCP handshake
  HANDSHAKE_OUT="$(printf '%s\n' \
    '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"install","version":"1"}}}' \
    '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
    | "$SERVER_CMD" "$MCP_DIR/server.py" 2>/dev/null || true)"
  if printf '%s' "$HANDSHAKE_OUT" | grep -q '"tools"'; then
    # Count via JSON, not grep: the server pretty-prints with a space after the
    # colon, and a non-matching grep returns 1 -> `set -e` would abort the whole
    # installer *inside* its own validation step, reporting nothing.
    TOOLCOUNT="$(printf '%s' "$HANDSHAKE_OUT" | "$PYTHON" -c '
import json, sys
n = 0
for line in sys.stdin:
    try: msg = json.loads(line)
    except Exception: continue
    tools = msg.get("result", {}).get("tools")
    if isinstance(tools, list): n = len(tools)
print(n)' 2>/dev/null || echo 0)"
    if [ "${TOOLCOUNT:-0}" -gt 0 ] 2>/dev/null; then
      ok "MCP server responds; $TOOLCOUNT tools advertised"
    else
      err "MCP server answered but advertised no tools"
      FAILED=1
    fi
  else
    err "MCP server did not answer the handshake"
    FAILED=1
  fi
  # b) the libraries are present and consistent
  if ALO_RESOLVE_HOME="$INSTALL_DIR" "$PYTHON" "$LIB_DIR/build_components.py" --check >/dev/null 2>&1; then
    ok "component library validates"
  else
    warn "component library validation reported issues (run: python3 $LIB_DIR/build_components.py --check)"
  fi
  # b2) the installed components compile to current .setting files
  if CHECKOUT="$(cd "$MCP_DIR" && "$PYTHON" "$LIB_DIR/build_components.py" --check 2>&1)"; then
    ok "Fusion components compile clean ($(printf '%s' "$CHECKOUT" | head -1))"
  else
    err "Fusion components are stale: $(printf '%s' "$CHECKOUT" | head -1)"
    FAILED=1
  fi
  # c) can we see Resolve's module at all?
  CONN="$(ALO_MCP_SELFTEST=1 "$SERVER_CMD" "$MCP_DIR/server.py" 2>/dev/null || echo '{}')"
  if printf '%s' "$CONN" | grep -q '"connected": true'; then
    ok "connected to Resolve ($(printf '%s' "$CONN" | grep -o '"version": "[^"]*"' | head -1))"
    if printf '%s' "$CONN" | grep -q '"studio": false'; then
      warn "Resolve is the Free edition. External scripting needs Studio."
    fi
  else
    warn "not connected to Resolve yet (this is normal if Resolve is closed)"
  fi
fi

# Record what we did, so uninstall.sh removes exactly this and nothing else.
if [ "$DRY_RUN" = 0 ]; then
  "$PYTHON" - "$STATE_FILE" "$INSTALL_DIR" "$CLIENT" <<'PY'
import json, sys, datetime, os
state_path, install_dir, client = sys.argv[1:4]
created = [install_dir]
# Client configs are *modified*, not owned — uninstall restores the backup
# instead of deleting a file that may hold other servers.
json.dump({
    "installedAt": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
    "installDir": install_dir,
    "client": client,
    "created": created,
    "modifiedByUs": [],
}, open(state_path, "w", encoding="utf-8"), indent=1)
PY
  ok "recorded install state"
fi

# =============================================================================
step "8/9 · Installing the menu app"
# =============================================================================
# The server alone is a headless thing: it lives in a config file nobody opens.
# The menu app is how a person starts services, enters keys, wires clients and
# uninstalls without a terminal. If this step is skipped the user has an
# integration and no way in — which is exactly the "nothing in my app menu"
# report. It is part of installing, not an optional extra.
APP_INSTALLER="$KIT_DIR/packaging/install-app.sh"
LAUNCHER="${ALO_BIN_DIR:-$HOME/.local/bin}/alomato-resolve"

if [ "$SKIP_APP" = 1 ]; then
  warn "Skipping the menu app (--no-app). There will be no desktop entry."
  info "Install it later with: bash packaging/install-app.sh"
elif [ ! -f "$APP_INSTALLER" ]; then
  warn "packaging/install-app.sh is missing — no menu entry was created."
  err "The MCP integration is installed, but there is no GUI entry point."
else
  if [ "$DRY_RUN" = 1 ]; then
    info "would run: bash $APP_INSTALLER"
  else
    # Capture output so a failure is reported as a line, not a wall of text.
    APP_PREFIX="$HOME/.local"
    [ "$(id -u)" = "0" ] && APP_PREFIX="/usr/local"
    if ALO_PREFIX="$APP_PREFIX" bash "$APP_INSTALLER" \
         >"$INSTALL_DIR/install-app.log" 2>&1; then
      if [ -x "$LAUNCHER" ]; then
        ok "launcher:  $LAUNCHER"
      else
        warn "installer reported success but $LAUNCHER is missing"
      fi
      # Verify the thing the user actually cares about: is it in the menu?
      APPS_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
      found="$APPS_DIR/alomato-resolve.desktop"
      [ -f "$found" ] || found=""
      # One app, one entry: a second entry renders as a second launcher icon.
      COUNT=0
      for d in "$APPS_DIR" "$APP_PREFIX/share/applications" \
               "$HOME/.local/share/applications" /usr/local/share/applications \
               /usr/share/applications; do
        [ -d "$d" ] || continue
        for n in alomato-resolve.desktop io.alomato.ResolveMcpManager.desktop; do
          f="$d/$n"
          [ -f "$f" ] && grep -qE '^(Exec|TryExec)=[^=]*alomato' "$f" && \
            COUNT=$((COUNT + 1))
        done
      done
      [ "$COUNT" -gt 1 ] && warn "$COUNT menu entries found — expected 1 (run: alomato-resolve doctor)"
      if [ -n "$found" ]; then
        ok "menu entry: $found"
        # Best-effort cache refresh; absent on minimal systems, and not required.
        command -v update-desktop-database >/dev/null 2>&1 \
          && update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
        command -v gtk-update-icon-cache >/dev/null 2>&1 \
          && gtk-update-icon-cache -q -t \
             "${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor" >/dev/null 2>&1 || true
      else
        warn "the menu entry is missing after install"
        err "run:  ${LAUNCHER:-alomato-resolve} doctor"
        FAILED=1
      fi
    else
      warn "the menu app installer reported a problem (log: $INSTALL_DIR/install-app.log)"
      tail -5 "$INSTALL_DIR/install-app.log" 2>/dev/null | sed 's/^/       /' || true
      err "the MCP integration is installed, but there is no menu entry."
      FAILED=1
    fi
  fi
fi

# =============================================================================
step "9/9 · What you need to do next"
# =============================================================================
cat <<EOF

  ${B}In DaVinci Resolve${R}
    1. Use ${B}DaVinci Resolve Studio${R} — the Free edition cannot run external
       scripts (only its internal console). This is a Blackmagic limitation.
    2. Preferences → System → General → ${B}External scripting using = Local${R}
    3. Open or create a project, and leave Resolve running.

  ${B}Verify${R}
    "$SERVER_CMD" "$MCP_DIR/server.py"
    # then in your MCP client, call:  resolve_status

  ${B}Restart your MCP client${R} so it picks up the new server entry.

  ${B}Manage everything from the app${R}
    Open ${B}Alomato Resolve MCP Manager${R} from your application menu
    (or run ${B}${LAUNCHER:-alomato-resolve}${R}). Credentials, client wiring,
    services and uninstall all live in that window — no terminal needed again.
    If the menu is empty, run:  ${B}${LAUNCHER:-alomato-resolve} doctor${R}
EOF
if [ -z "$RESOLVE_ROOT" ]; then
  cat <<EOF

  ${WARN}Resolve was not found on this machine.${R}
    Install DaVinci Resolve Studio, then re-run ./install.sh — it is idempotent.
    Everything except the Resolve connection is already in place.
EOF
fi
cat <<EOF

  ${DIM}Uninstall:  open Alomato Resolve MCP Manager → Uninstall   (or ./uninstall.sh)
  Log:        $LOG_FILE${R}
EOF

if [ "$FAILED" = 1 ]; then
  err "Validation failed — see the log above."
  exit 1
fi
printf "\n${OKC}Done.${R}\n"
