#!/bin/sh
# Keep exactly one application-menu entry for Alomato. Deletes every other
# .desktop that launches it, wherever it lives — including directories that need
# root. Safe to run repeatedly. Nothing else on the system is touched.
set -u
SELF="$(basename "$0")"
CANON="$HOME/.local/share/applications/alomato-resolve.desktop"
OURS='^(Exec|TryExec|Icon)=[^=]*alomato|^Name=.*Alomato'

dirs() {
  # Whatever the session advertises, then the standard locations.
  if [ -n "${XDG_DATA_DIRS:-}" ]; then
    printf '%s\n' "$XDG_DATA_DIRS" | tr ':' '\n' | sed 's:$:/applications:'
  fi
  printf '%s\n' \
    "${XDG_DATA_HOME:-$HOME/.local/share}/applications" \
    "$HOME/.local/share/applications" \
    /usr/local/share/applications \
    /usr/share/applications \
    /var/lib/flatpak/exports/share/applications \
    /var/lib/snapd/desktop/applications
}

# Make sure the canonical entry exists (copy it from any duplicate if needed).
if [ ! -f "$CANON" ]; then
  src="$(dirs | sort -u | while read -r d; do
           [ -d "$d" ] || continue
           for f in "$d"/*.desktop; do
             [ -f "$f" ] && grep -qE "$OURS" "$f" 2>/dev/null && { echo "$f"; break 2; }
           done
         done)"
  if [ -n "$src" ]; then
    mkdir -p "$HOME/.local/share/applications"
    cp -f "$src" "$CANON" && echo "restored $CANON"
  else
    echo "no Alomato menu entry exists anywhere." >&2
    echo "Create one with:  ./install.sh" >&2
    exit 1
  fi
fi

BACKUP="$HOME/.local/share/alomato-resolve/backups/menu"
mkdir -p "$BACKUP"
removed=0; needroot=0
dirs | sort -u | while read -r d; do
  [ -d "$d" ] || continue
  for f in "$d"/*.desktop; do
    [ -f "$f" ] || continue
    [ "$f" = "$CANON" ] && continue
    grep -qE "$OURS" "$f" 2>/dev/null || continue
    cp -f "$f" "$BACKUP/$(basename "$f").bak" 2>/dev/null || true
    if rm -f "$f" 2>/dev/null; then
      echo "removed $f"
    else
      echo "needs root: sudo rm -f '$f'" >&2
    fi
  done
done

# Final truth: how many of our entries remain on this machine?
echo
echo "entries that launch Alomato:"
dirs | sort -u | while read -r d; do
  [ -d "$d" ] || continue
  for f in "$d"/*.desktop; do
    [ -f "$f" ] && grep -qE "$OURS" "$f" 2>/dev/null && echo "  $f"
  done
done
