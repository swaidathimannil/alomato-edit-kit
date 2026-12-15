#!/usr/bin/env python3
"""alomato-resolve doctor — why is the app not where I expect it to be?

Run it from a terminal, and preferably from the *same session* as your desktop
menu (some launchers inherit a different environment than a shell).

It checks, in the order things actually go wrong:

  1. payload      are the files the launcher needs on disk?
  2. interpreter  does the absolute python path in the launcher exist and run?
  3. launcher     is `alomato-resolve` on $PATH, and does it start?
  4. desktop file is an entry present in every applications dir we expect,
                  is it valid, does its Exec resolve, is its Icon present?
  5. databases    were the menu caches refreshed?
  6. session      which XDG dirs this session will actually read?

Each failure prints the exact command that fixes it. Exit code 0 means "this
install is healthy"; 1 means at least one hard problem was found.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys

LIB = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # .../lib/alomato-resolve
PREFIX = os.path.dirname(os.path.dirname(LIB))                     # .../.local or /usr/local
BIN = os.path.join(PREFIX, "bin", "alomato-resolve")
APPS_DIRS = [
    os.path.join(PREFIX, "share", "applications"),
    os.path.expanduser("~/.local/share/applications"),
]
if os.environ.get("XDG_DATA_HOME"):
    APPS_DIRS.append(os.path.join(os.environ["XDG_DATA_HOME"], "applications"))
# de-duplicate while keeping order — the home prefix often appears twice
_seen = set()
_uniq = []
for _d in APPS_DIRS:
    if _d not in _seen:
        _seen.add(_d)
        _uniq.append(_d)
APPS_DIRS = _uniq

FAIL = 0


def head(title: str) -> None:
    print(f"\n\033[1m{title}\033[0m" if sys.stdout.isatty() else f"\n{title}")


def ok(msg: str) -> None:
    print(f"  \033[32m✓\033[0m {msg}" if sys.stdout.isatty() else f"  ok    {msg}")


def bad(msg: str, fix: str = "") -> None:
    global FAIL
    FAIL = 1
    print(f"  \033[31m✗\033[0m {msg}" if sys.stdout.isatty() else f"  FAIL  {msg}")
    if fix:
        print(f"        fix: {fix}")


def note(msg: str) -> None:
    print(f"  · {msg}")


# ---------------------------------------------------------------------------
head("1 · payload")
for rel in ("app/server.py", "app/index.html", "app/bridge.py", "app/doctor.py"):
    p = os.path.join(LIB, rel)
    ok(p) if os.path.exists(p) else bad(f"missing {p}", "re-run packaging/install-app.sh")

launcher = ""
if os.path.exists(BIN):
    with open(BIN, encoding="utf-8") as fh:
        launcher = fh.read()
else:
    bad(f"no launcher at {BIN}", "re-run packaging/install-app.sh")

# ---------------------------------------------------------------------------
head("2 · interpreter")
py = ""
for line in launcher.splitlines():
    if line.startswith("PY="):
        py = line.split("=", 1)[1].strip().strip('"')
        break
if not py:
    bad("the launcher has no absolute PY= line", "re-run packaging/install-app.sh")
elif not os.path.exists(py):
    bad(f"launcher points at {py}, which does not exist",
        "re-run packaging/install-app.sh (it re-detects python)")
else:
    try:
        v = subprocess.run([py, "-c", "import sys;print(sys.version.split()[0])"],
                           capture_output=True, text=True, timeout=10)
        (ok if v.returncode == 0 else bad)(f"python {py} → {v.stdout.strip() or v.stderr.strip()}")
    except Exception as exc:                                     # noqa: BLE001
        bad(f"python {py} will not run: {exc}", "install python and re-run the installer")

# ---------------------------------------------------------------------------
head("3 · launcher on $PATH")
on_path = shutil.which("alomato-resolve")
if on_path:
    ok(f"found at {on_path}")
elif PREFIX.startswith(os.path.expanduser("~")):
    note("`alomato-resolve` is not on $PATH")
    note(f"this prefix ({PREFIX}) is unusual — it normally installs to ~/.local")
    note(f"the MENU ENTRY does not need PATH; use the menu, or run {BIN} directly")
elif PREFIX != "/usr/local":
    note(f"`alomato-resolve` not on $PATH (prefix {PREFIX}) — the menu entry "
         f"uses the absolute path, so this is fine")
else:
    bad("`alomato-resolve` is not on $PATH",
        f'add {PREFIX}/bin to PATH, or run {BIN} directly')

# ---------------------------------------------------------------------------
head("4 · menu entry")
# Every desktop-file ID that could render as this app. Two ids = two icons in
# the launcher, which is user-visible, not cosmetic.
OUR_NAMES = ("alomato-resolve.desktop", "io.alomato.ResolveMcpManager.desktop")
_ours = []
for _d in APPS_DIRS:
    for _n in OUR_NAMES:
        _f = os.path.join(_d, _n)
        if os.path.exists(_f):
            try:
                _b = open(_f, encoding="utf-8").read()
            except OSError:
                continue
            if re.search(r"^(Exec|TryExec)=[^=]*alomato", _b, re.M):
                _ours.append(_f)
if len(_ours) > 1:
    bad(f"{len(_ours)} menu entries for one app — the launcher will show "
        f"duplicates", "re-run packaging/install-app.sh (it removes stale copies)")
    for _f in _ours:
        note(f"  duplicate: {_f}")

want = [os.path.join(d, "alomato-resolve.desktop") for d in APPS_DIRS]
found_any = False
for f in want:
    if os.path.exists(f):
        found_any = True
        ok(f)
        body = open(f, encoding="utf-8").read()
        exe = next((l.split("=", 1)[1].strip() for l in body.splitlines()
                    if l.startswith("Exec=")), "")
        ico = next((l.split("=", 1)[1].strip() for l in body.splitlines()
                    if l.startswith("Icon=")), "")
        prog = exe.split(" ")[0]
        if os.access(prog, os.X_OK):
            ok(f"Exec resolves: {exe}")
        else:
            bad(f"Exec does not exist: {prog}", "re-run packaging/install-app.sh")
        if ico in ("", "applications-development"):
            note(f"Icon={ico} (generic — some menus hide entries with no icon)")
        else:
            have = any(os.path.exists(os.path.join(PREFIX, "share", "icons", "hicolor", s, "apps",
                                                   ico + ".png"))
                       for s in ("256x256", "128x128", "64x64", "48x48", "32x32"))
            if have:
                ok(f"Icon {ico} present")
            else:
                bad(f"Icon {ico} not installed", "re-run packaging/install-app.sh")
        if shutil.which("desktop-file-validate"):
            v = subprocess.run(["desktop-file-validate", f], capture_output=True, text=True)
            if v.returncode == 0:
                ok("passes desktop-file-validate")
            else:
                bad("desktop-file-validate: " + (v.stdout.strip() + v.stderr.strip()))
        else:
            note("desktop-file-validate not installed; skipped")
    else:
        note(f"no entry at {f}")
if not found_any:
    bad("no desktop entry in any applications directory",
        "re-run packaging/install-app.sh")

# ---------------------------------------------------------------------------
head("5 · menu caches & desktop session")
for tool, arg in (("update-desktop-database", None), ("gtk-update-icon-cache", "-f")):
    if shutil.which(tool):
        ok(f"{tool} available")
    else:
        note(f"{tool} not installed (optional; most desktops refresh on their own)")

# Which session is this? The refresh advice differs, and it should not suggest
# another distro's package manager.
_desktop = (os.environ.get("XDG_CURRENT_DESKTOP")
            or os.environ.get("DESKTOP_SESSION") or "")
if _desktop:
    ok(f"session: {_desktop}")
else:
    note("session: not set (running outside a desktop session?)")

_is_hypr = "hyprland" in _desktop.lower() or bool(os.environ.get("HYPRLAND_INSTANCE_SIGNATURE"))
_is_arch = os.path.exists("/etc/arch-release") or shutil.which("pacman")
if _is_hypr:
    ok("Hyprland detected — it indexes XDG entries itself")
    note("if the entry is missing from your launcher, Hyprland caches on start:")
    note("  hyprctl dispatch exec 'killall -SIGUSR1 waybar'  (waybar menus)")
    note("  or just open a new terminal and run:  alomato-resolve")
    note("Hyprland has no global menu database to rebuild — nothing is cached")
    note("outside the running compositor session, so a reload is enough.")
if _is_arch and not shutil.which("desktop-file-validate"):
    note("Arch: desktop-file-validate comes from the `desktop-file-utils` package")
    note("      only needed to VALIDATE entries, not to display them")


# ---------------------------------------------------------------------------
head("6 · this session")
for var in ("XDG_DATA_DIRS", "XDG_DATA_HOME", "XDG_CURRENT_DESKTOP", "DESKTOP_SESSION",
            "PATH"):
    note(f"{var}={os.environ.get(var, '(unset)')}")
dirs = os.environ.get("XDG_DATA_DIRS", "/usr/local/share:/usr/share")
home_share = os.path.expanduser("~/.local/share")
# Only a problem when the entry lives in a prefix the session does not scan.
if not os.path.exists(os.path.join(home_share, "applications", "alomato-resolve.desktop")):
    if not any(d.startswith(str(PREFIX)) or d == "/usr/local/share" for d in dirs.split(":")):
        note("this prefix is not in XDG_DATA_DIRS — the menu may not read it")
else:
    note("entry is in ~/.local/share/applications (read by every desktop)")

# ---------------------------------------------------------------------------
print()
if FAIL:
    print("At least one hard problem found — see the fix lines above.")
    print("Raw state for a bug report:")
    print(json.dumps({"lib": LIB, "prefix": PREFIX, "bin": BIN, "python": py,
                      "appsDirs": APPS_DIRS, "onPath": on_path}, indent=2))
    sys.exit(1)
print("Everything checks out. If your menu still shows nothing, log out and back in,")
print("or use:  alomato-resolve   (it is the same window).")
