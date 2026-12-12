#!/usr/bin/env bash
# =============================================================================
# Alomato Edit Kit — uninstaller
#
# Removes ONLY what install.sh created. Safe to run repeatedly, safe to run when
# nothing is installed, and safe to run when the install was interrupted.
#
#   ./uninstall.sh              # remove the integration, keep your projects
#   ./uninstall.sh --dry-run    # show what would be removed
#   ./uninstall.sh --purge      # also remove cached logs and the install dir
#
# SCOPE — this removes the MCP integration ONLY. It is not a Resolve uninstaller.
# It never removes DaVinci Resolve itself, its application directory
# (/opt/resolve or /home/resolve), its project database, or any media.
#
# What it will NOT do:
#   * uninstall or downgrade DaVinci Resolve in any way
#   * delete your Resolve projects, media, or the mySQL/postgres project library
#   * delete a client config file that contains other MCP servers — it restores
#     the timestamped backup instead, or surgically removes only our entry
#   * touch anything outside $HOME and the paths it names
# =============================================================================
set -euo pipefail

# ---------------------------------------------------------------------------
# Hard guard: nothing this script does may ever name Resolve's own install or a
# media/database directory as a deletion target. A comment is not a guarantee.
# ---------------------------------------------------------------------------
refuse_target() {
  case "$1" in
    /opt/resolve|/opt/resolve/*|/home/resolve|/home/resolve/*|/opt/*resolve*|/Applications/*)
      printf '  Refusing to delete %s — that is DaVinci Resolve, not this kit.\n' "$1" >&2
      exit 1 ;;
    *.db|*.sqlite|*.drp|*.drt|*.rbd|*/Resolve\ Project*|*/Media|*/media|*[Rr]esolve*[Mm]edia*)
      printf '  Refusing to delete %s — that looks like project or media data.\n' "$1" >&2
      exit 1 ;;
  esac
}

INSTALL_DIR="${ALO_RESOLVE_HOME:-$HOME/.local/share/alomato-resolve}"
CONFIG_DIR="${XDG_CONFIG_HOME:-$HOME/.config}"
STATE_FILE="$INSTALL_DIR/install-state.json"
PURGE=0
DRY_RUN=0

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  B=$'\033[1m'; DIM=$'\033[2m'; R=$'\033[0m'
  OKC=$'\033[32m'; WARN=$'\033[33m'; ACC=$'\033[36m'
else
  B=""; DIM=""; R=""; OKC=""; WARN=""; ACC=""
fi
step() { printf "\n${B}%s${R}\n" "$*"; }
ok()   { printf "  ${OKC}✓${R} %s\n" "$*"; }
warn() { printf "  ${WARN}!${R} %s\n" "$*"; }
info() { printf "  ${DIM}%s${R}\n" "$*"; }
act()  { if [ "$DRY_RUN" = 1 ]; then printf "  ${ACC}would:${R} %s\n" "$*"; else "$@"; fi; }

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY_RUN=1 ;;
    --purge) PURGE=1 ;;
    --help|-h) sed -n '2,22p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) printf "Unknown option: %s\n" "$1" >&2; exit 2 ;;
  esac
  shift
done

printf "${B}Alomato Edit Kit${R} — uninstaller\n"
info "install dir: $INSTALL_DIR"
[ "$DRY_RUN" = 1 ] && warn "DRY RUN — nothing will be removed"

PYTHON="$(command -v python3 || true)"

# ---------------------------------------------------------------------------
step "1/5 · Restoring MCP client configurations"
# ---------------------------------------------------------------------------
restore_json_client() {
  local name="$1" path="$2"
  [ -f "$path" ] || { info "$name: no config, nothing to restore"; return; }
  if ! grep -q "alomato-resolve" "$path" 2>/dev/null; then
    info "$name: our entry is not present"
  else
    local backup
    backup="$(ls -1t "$path".alomato-backup-* 2>/dev/null | head -1 || true)"
    if [ -n "$backup" ] && [ -f "$backup" ]; then
      act cp "$backup" "$path"
      ok "$name: restored from $(basename "$backup")"
    elif [ -n "$PYTHON" ]; then
      # Surgical removal: delete only our key, keep every other server.
      if [ "$DRY_RUN" = 1 ]; then
        info "would remove the alomato-resolve entry from $name"
      else
        "$PYTHON" - "$path" <<'PY'
import json, sys
path = sys.argv[1]
with open(path, encoding="utf-8") as fh:
    data = json.load(fh)
servers = data.get("mcpServers") or {}
if "alomato-resolve" in servers:
    del servers["alomato-resolve"]
    data["mcpServers"] = servers
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2)
PY
        ok "$name: removed our entry, kept the others"
      fi
    else
      warn "$name: contains our entry but no python to edit it safely."
      warn "Remove the 'alomato-resolve' key from $path by hand."
    fi
  fi
}

restore_toml_client() {
  local name="$1" path="$2"
  [ -f "$path" ] || { info "$name: no config"; return; }
  if ! grep -q "alomato-resolve" "$path" 2>/dev/null; then
    info "$name: our entry is not present"; return
  fi
  local backup
  backup="$(ls -1t "$path".alomato-backup-* 2>/dev/null | head -1 || true)"
  if [ -n "$backup" ]; then
    act cp "$backup" "$path"
    ok "$name: restored from $(basename "$backup")"
  else
    # Remove our table and its env sub-table; leave everything else untouched.
    if [ "$DRY_RUN" = 1 ]; then
      info "would strip the [mcp_servers.alomato-resolve] table from $name"
    else
      awk '
        /^\[mcp_servers\.alomato-resolve\]$/ {skip=1; next}
        /^\[mcp_servers\.alomato-resolve\.env\]$/ {skip=1; next}
        /^\[/ {skip=0}
        !skip {print}
      ' "$path" > "$path.alomato-tmp" && mv "$path.alomato-tmp" "$path"
      ok "$name: removed our table, kept the rest"
    fi
  fi
}

restore_json_client "Claude Desktop" "$CONFIG_DIR/Claude/claude_desktop_config.json"
restore_json_client "Cursor" "$HOME/.cursor/mcp.json"
restore_toml_client "Codex" "$HOME/.codex/config.toml"

# ---------------------------------------------------------------------------
step "2/5 · Removing the Resolve Scripts symlink"
# ---------------------------------------------------------------------------
LINK="$HOME/.local/share/DaVinciResolve/Fusion/Scripts/Comp/alomato"
if [ -L "$LINK" ]; then
  act rm -f "$LINK"
  ok "removed $LINK"
else
  info "no symlink to remove"
fi

# ---------------------------------------------------------------------------
step "3/5 · Removing installed files"
# ---------------------------------------------------------------------------
# Name the real reason first: a Resolve path is refused because it is Resolve,
# not merely because it sits outside $HOME.
refuse_target "$INSTALL_DIR"
case "$INSTALL_DIR" in
  "$HOME"/*) ;;  # never operate outside the home directory
  *) printf "  Refusing to delete %s — outside \$HOME.\n" "$INSTALL_DIR" >&2; exit 1 ;;
esac
if [ -d "$INSTALL_DIR" ]; then
  if [ "$PURGE" = 1 ]; then
    act rm -rf "$INSTALL_DIR"
    ok "removed $INSTALL_DIR (purge)"
  else
    # Keep the log; remove everything else.
    for item in "$INSTALL_DIR"/*; do
      [ -e "$item" ] || continue
      case "$(basename "$item")" in
        install.log) info "keeping install.log (use --purge to remove)" ;;
        *) act rm -rf "$item" ;;
      esac
    done
    ok "removed installed files from $INSTALL_DIR"
  fi
else
  info "nothing installed at $INSTALL_DIR"
fi

# ---------------------------------------------------------------------------
step "4/5 · Removing the menu entry and launcher"
# ---------------------------------------------------------------------------
# install.sh creates these; uninstall must take them away, or "uninstall" leaves
# a menu icon that opens nothing. Only ever this app's own files.
APPS_DIRS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
ICONS_ROOT="${XDG_DATA_HOME:-$HOME/.local/share}/icons/hicolor"
for f in "$APPS_DIRS/alomato-resolve.desktop" \
         "$APPS_DIRS/io.alomato.ResolveMcpManager.desktop"; do   # legacy twin
  if [ -f "$f" ]; then
    act rm -f "$f"; ok "removed $(basename "$f")"
  fi
done
for size in 16x16 22x22 24x24 32x32 48x48 64x64 128x128 256x256 512x512 scalable; do
  f="$ICONS_ROOT/$size/apps/alomato-resolve.png"
  [ -f "$f" ] && { act rm -f "$f"; ok "removed icon $size"; }
done
for f in "$HOME/.local/bin/alomato-resolve" "/usr/local/bin/alomato-resolve" \
         "$HOME/.local/share/pixmaps/alomato-resolve.png"; do
  [ -f "$f" ] && { act rm -f "$f"; ok "removed $f"; }
done
if [ "$DRY_RUN" != 1 ]; then
  command -v update-desktop-database >/dev/null 2>&1 \
    && update-desktop-database "$APPS_DIRS" >/dev/null 2>&1 || true
fi

# ---------------------------------------------------------------------------
step "5/5 · Checking for leftovers"
# ---------------------------------------------------------------------------
LEFTOVER=0
for f in "$CONFIG_DIR/Claude/claude_desktop_config.json" "$HOME/.cursor/mcp.json" \
         "$HOME/.codex/config.toml"; do
  if [ -f "$f" ] && grep -q "alomato-resolve" "$f" 2>/dev/null; then
    warn "still references alomato-resolve: $f"; LEFTOVER=1
  fi
done
[ -d "$INSTALL_DIR" ] && \
  [ -n "$(find "$INSTALL_DIR" -mindepth 1 -not -name install.log -print -quit 2>/dev/null)" ] && {
    warn "files remain in $INSTALL_DIR"; LEFTOVER=1;
  }

cat <<EOF

  ${B}Not touched, deliberately${R}
    · DaVinci Resolve projects, media and databases
    · your project folders (projects/, out/) inside the kit
    · any .alomato-backup-* files created by install.sh — delete them yourself
      once you are sure you do not need them

EOF
if [ "$LEFTOVER" = 1 ]; then
  warn "Some items need attention — see above."
  exit 1
fi
printf "${OKC}Uninstalled cleanly.${R}\n"
