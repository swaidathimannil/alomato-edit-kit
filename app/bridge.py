#!/usr/bin/env python3
"""Alomato Resolve Bridge — the local control API behind the app window.

WHAT THIS IS
------------
A small HTTP server on 127.0.0.1 that the app window (and the AI agent) talk to.
It exists because the alternative — editing JSON config by hand in a terminal —
is exactly the thing that makes an MCP install feel broken.

It manages:
  * server status (running? mock or real? which Resolve did it find?)
  * configuration (env vars, client wiring) — readable and editable
  * credential ROTATION for the optional providers, with a real verify call
  * the MCP client wiring for Claude / Cursor / VS Code / Gemini / generic
  * a live activity log, so "is it working?" has an answer

CREDENTIALS — the honest position
---------------------------------
The core kit needs NO credentials. DaVinci Resolve is driven through its own
local scripting API, unauthenticated, on the same machine. Nothing is sent to a
cloud, and there is no Alomato account.

Credentials are OPTIONAL and only for asset acquisition breadth:
  PEXELS_API_KEY     — stock footage/stills (free key)
  PIXABAY_API_KEY    — stock footage/stills (free key)
  HF_TOKEN           — higher-rate word alignment (free token)
  CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID — optional tunnel so a remote
                       agent can reach this machine (see docs/REMOTE-AGENT.md)

Rotation = replace the value, verify it with a real request, keep the old one in
a restricted backup so a bad rotation can be undone.

Storage: RESOLVE_HOME/credentials.env, mode 0600. Values are NEVER sent to any
Alomato service (there isn't one) and never written into client configs except
the ones the user chose.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import signal
import stat
import subprocess
import sys
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
KIT = os.path.dirname(HERE)

RESOLVE_HOME = os.environ.get("ALO_RESOLVE_HOME") or os.path.expanduser(
    "~/.local/share/alomato-resolve")
CRED_PATH = os.path.join(RESOLVE_HOME, "credentials.env")
CRED_BACKUP = os.path.join(RESOLVE_HOME, "credentials.env.bak")
STATE_PATH = os.path.join(RESOLVE_HOME, "state.json")
LOG_PATH = os.path.join(RESOLVE_HOME, "bridge.log")

#: Every credential the kit understands. `verify` is a real network call to the
#: provider so "saved" never means "I wrote a string to a file".
CREDENTIALS = {
    "PEXELS_API_KEY": {
        "label": "Pexels API key",
        "why": "Stock footage and photography. Free key, instant approval.",
        "where": "https://www.pexels.com/api/new/",
        "required": False,
        "verify": "pexels",
    },
    "PIXABAY_API_KEY": {
        "label": "Pixabay API key",
        "why": "Second stock source; wider coverage of interiors and workspaces.",
        "where": "https://pixabay.com/api/docs/",
        "required": False,
        "verify": "pixabay",
    },
    "HF_TOKEN": {
        "label": "Hugging Face token",
        "why": "Exact word timings via faster-whisper. Optional; alignment works without it.",
        "where": "https://huggingface.co/settings/tokens",
        "required": False,
        "verify": "huggingface",
    },
    "CLOUDFLARE_API_TOKEN": {
        "label": "Cloudflare API token",
        "why": "Optional: exposes this machine's MCP server to a remote agent via a tunnel. "
               "Without it everything is local-only.",
        "where": "https://dash.cloudflare.com/profile/api-tokens",
        "required": False,
        "verify": "cloudflare",
    },
    "CLOUDFLARE_ACCOUNT_ID": {
        "label": "Cloudflare account ID",
        "why": "Paired with the token above for named tunnels.",
        "where": "Cloudflare dashboard, right-hand column of the overview page.",
        "required": False,
        "verify": "cloudflare_account",
    },
}

REVEAL_MODES = ("masked", "last4", "full")


# ---------------------------------------------------------------------------
# Credential file
# ---------------------------------------------------------------------------
def read_credentials() -> dict:
    out = {}
    if not os.path.exists(CRED_PATH):
        return out
    with open(CRED_PATH, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, _, v = line.partition("=")
            v = v.strip().strip('"').strip("'")
            out[k.strip()] = v
    return out


def write_credentials(values: dict) -> None:
    os.makedirs(RESOLVE_HOME, exist_ok=True)
    if os.path.exists(CRED_PATH):
        shutil.copy2(CRED_PATH, CRED_BACKUP)
        os.chmod(CRED_BACKUP, stat.S_IRUSR | stat.S_IWUSR)
    lines = [
        "# Alomato Resolve Bridge — optional provider credentials.",
        "# Mode 0600. Never sent anywhere except the provider it belongs to.",
        "# Core functionality needs none of these: Resolve is local.",
        "",
    ]
    for k in sorted(values):
        v = values[k]
        if v:
            lines.append(f'{k}="{v}"')
    with open(CRED_PATH, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    os.chmod(CRED_PATH, stat.S_IRUSR | stat.S_IWUSR)


def mask(value: str, mode: str = "masked") -> str:
    if not value:
        return ""
    if mode == "full":
        return value
    if mode == "last4":
        return "•" * max(0, len(value) - 4) + value[-4:]
    return "•" * min(12, max(4, len(value)))


def stamp_rotation(name: str) -> None:
    state = read_state()
    state.setdefault("rotated", {})[name] = time.strftime("%Y-%m-%d %H:%M:%S")
    write_state(state)


def rotated_at() -> dict:
    return read_state().get("rotated", {})


def read_state() -> dict:
    try:
        with open(STATE_PATH, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return {}


def write_state(state: dict) -> None:
    os.makedirs(RESOLVE_HOME, exist_ok=True)
    with open(STATE_PATH, "w", encoding="utf-8") as fh:
        json.dump(state, fh, indent=1)


# ---------------------------------------------------------------------------
# Verification — a real request, not a format check
# ---------------------------------------------------------------------------
def _get(url, headers=None, timeout=12):
    req = urllib.request.Request(url, headers=headers or {})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.status, r.read(4000)


def verify(name: str, value: str) -> tuple[bool, str]:
    """Return (ok, message). Never raises; a dead network is a message, not a crash."""
    if not value:
        return False, "empty"
    kind = CREDENTIALS.get(name, {}).get("verify")
    try:
        if kind == "pexels":
            code, body = _get("https://api.pexels.com/v1/search?query=office&per_page=1",
                              {"Authorization": value})
            if code == 200:
                n = json.loads(body).get("total_results")
                return True, f"valid — {n:,} results for a test query"
            return False, f"HTTP {code}"
        if kind == "pixabay":
            code, body = _get(f"https://pixabay.com/api/?key={value}&q=office&per_page=3")
            if code == 200:
                return True, f"valid — {json.loads(body).get('totalHits', 0):,} hits"
            return False, f"HTTP {code}"
        if kind == "huggingface":
            code, body = _get("https://huggingface.co/api/whoami-v2",
                              {"Authorization": f"Bearer {value}"})
            if code == 200:
                return True, f"valid — {json.loads(body).get('name', 'account')}"
            return False, f"HTTP {code}"
        if kind == "cloudflare":
            code, body = _get("https://api.cloudflare.com/client/v4/user/tokens/verify",
                              {"Authorization": f"Bearer {value}"})
            if code == 200 and json.loads(body).get("success"):
                return True, "token active"
            return False, f"HTTP {code}"
        if kind == "cloudflare_account":
            # An account id is not a secret and has no verify endpoint of its own.
            ok = bool(re.fullmatch(r"[0-9a-f]{32}", value.strip()))
            return (True, "format ok") if ok else (False, "expected 32 hex characters")
    except urllib.error.HTTPError as e:
        return False, f"HTTP {e.code} — {'key rejected' if e.code in (401, 403) else 'request failed'}"
    except Exception as e:  # noqa: BLE001
        return False, f"could not verify: {type(e).__name__}"
    return True, "no verification available for this field"


# ---------------------------------------------------------------------------
# Status
# ---------------------------------------------------------------------------
def resolve_status() -> dict:
    """Where is Resolve, and would the server connect to a real one?"""
    candidates = [
        os.environ.get("RESOLVE_SCRIPT_API"),
        "/opt/resolve/Developer/Scripting",
        "/opt/resolve/libs/Fusion/Developer/Scripting",
        os.path.expanduser("~/DaVinci Resolve/Developer/Scripting"),
    ]
    found = next((c for c in candidates if c and os.path.isdir(c)), None)
    mock = os.environ.get("ALO_MCP_USE_MOCK") == "1"
    return {
        "installed": bool(found),
        "scriptApi": found,
        "mode": "mock" if mock else ("resolve" if found else "not-connected"),
        "note": ("Running against the mock double — the tool surface is real, "
                 "the picture is not." if mock else
                 "No Resolve install detected; the server will report "
                 "disconnected rather than pretend." if not found else
                 "Resolve scripting API found."),
    }


def server_installed() -> bool:
    return os.path.exists(os.path.join(RESOLVE_HOME, "mcp", "server.py"))


def tool_count() -> int:
    try:
        sys.path.insert(0, os.path.join(RESOLVE_HOME, "mcp"))
        import server  # noqa: F401
        return len(getattr(server, "TOOLS", {}))
    except Exception:  # noqa: BLE001
        return 0


# ---------------------------------------------------------------------------
# Client wiring
# ---------------------------------------------------------------------------
CLIENTS = {
    "claude-desktop": os.path.expanduser("~/.config/Claude/claude_desktop_config.json"),
    "claude-code": os.path.expanduser("~/.claude.json"),
    "cursor": os.path.expanduser("~/.cursor/mcp.json"),
    "vscode": os.path.expanduser("~/.config/Code/User/mcp.json"),
    "gemini": os.path.expanduser("~/.gemini/settings.json"),
    "generic": os.path.join(RESOLVE_HOME, "mcp-client-config.json"),
}
SERVER_KEY = "alomato-resolve"


def client_entry() -> dict:
    py = sys.executable
    bundled = os.environ.get("ALO_BUNDLED_PYTHON")
    if bundled and os.path.exists(bundled):
        py = bundled
    entry = {"command": py, "args": [os.path.join(RESOLVE_HOME, "mcp", "server.py")]}
    creds = read_credentials()
    env = {"ALO_RESOLVE_HOME": RESOLVE_HOME}
    api = resolve_status().get("scriptApi")
    if api:
        env["RESOLVE_SCRIPT_API"] = api
        env["PYTHONPATH"] = os.path.join(api, "Modules")
    if creds.get("PEXELS_API_KEY"):
        env["PEXELS_API_KEY"] = creds["PEXELS_API_KEY"]
    if creds.get("PIXABAY_API_KEY"):
        env["PIXABAY_API_KEY"] = creds["PIXABAY_API_KEY"]
    if creds.get("HF_TOKEN"):
        env["HF_TOKEN"] = creds["HF_TOKEN"]
    entry["env"] = env
    return entry


def wire_client(name: str) -> tuple[bool, str]:
    path = CLIENTS.get(name)
    if not path:
        return False, f"unknown client {name}"
    try:
        data = {}
        if os.path.exists(path):
            with open(path, encoding="utf-8") as fh:
                data = json.load(fh) or {}
            backup = f"{path}.alomato-backup-{time.strftime('%Y%m%d%H%M%S')}"
            shutil.copy2(path, backup)
        if name == "vscode":
            servers = data.setdefault("servers", {})
        else:
            servers = data.setdefault("mcpServers", {})
        servers[SERVER_KEY] = client_entry()
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=2)
        return True, path
    except Exception as e:  # noqa: BLE001
        return False, f"{type(e).__name__}: {e}"


def unwire_client(name: str) -> tuple[bool, str]:
    path = CLIENTS.get(name)
    if not path or not os.path.exists(path):
        return False, "no config to clean"
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh) or {}
        for key in ("mcpServers", "servers"):
            if isinstance(data.get(key), dict):
                data[key].pop(SERVER_KEY, None)
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(data, fh, indent=2)
        return True, path
    except Exception as e:  # noqa: BLE001
        return False, f"{type(e).__name__}: {e}"


def client_status() -> list:
    out = []
    entry = client_entry()
    for name, path in CLIENTS.items():
        wired = False
        if os.path.exists(path):
            try:
                with open(path, encoding="utf-8") as fh:
                    data = json.load(fh) or {}
                servers = data.get("servers") if name == "vscode" else data.get("mcpServers")
                wired = isinstance(servers, dict) and SERVER_KEY in servers
            except (OSError, ValueError):
                wired = False
        out.append({"name": name, "path": path, "wired": wired, "exists": os.path.exists(path),
                    "entry": entry if wired else None})
    return out


# ---------------------------------------------------------------------------
# Log
# ---------------------------------------------------------------------------
def tail_log(lines=120) -> list:
    if not os.path.exists(LOG_PATH):
        return []
    with open(LOG_PATH, encoding="utf-8", errors="replace") as fh:
        return fh.readlines()[-lines:]


def log(msg: str) -> None:
    os.makedirs(RESOLVE_HOME, exist_ok=True)
    with open(LOG_PATH, "a", encoding="utf-8") as fh:
        fh.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')}  {msg}\n")


# ---------------------------------------------------------------------------
# Self-test: a real MCP handshake against the installed server
# ---------------------------------------------------------------------------
def selftest() -> dict:
    server = os.path.join(RESOLVE_HOME, "mcp", "server.py")
    if not os.path.exists(server):
        return {"ok": False, "why": "server not installed — run the app's Install step"}
    req = {"jsonrpc": "2.0", "id": 1, "method": "initialize",
           "params": {"protocolVersion": "2024-11-05", "capabilities": {},
                      "clientInfo": {"name": "bridge", "version": "1"}}}
    try:
        p = subprocess.run([sys.executable, server], input=json.dumps(req) + "\n",
                           capture_output=True, text=True, timeout=25,
                           env={**os.environ, "ALO_MCP_USE_MOCK": "1"})
        for line in p.stdout.splitlines():
            try:
                msg = json.loads(line)
            except ValueError:
                continue
            if msg.get("id") == 1 and "result" in msg:
                info = msg["result"].get("serverInfo", {})
                return {"ok": True, "server": info.get("name"),
                        "version": info.get("version"), "tools": tool_count()}
        return {"ok": False, "why": (p.stderr or p.stdout or "no response").strip()[:400]}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "why": f"{type(e).__name__}: {e}"}


def summary(reveal="masked") -> dict:
    creds = read_credentials()
    rot = rotated_at()
    items = []
    for name, meta in CREDENTIALS.items():
        val = creds.get(name, "")
        items.append({
            "name": name,
            "label": meta["label"],
            "why": meta["why"],
            "where": meta["where"],
            "required": meta["required"],
            "set": bool(val),
            "value": mask(val, reveal),
            "rotatedAt": rot.get(name),
        })
    return {
        "installed": server_installed(),
        "resolve": resolve_status(),
        "tools": tool_count(),
        "credentials": items,
        "credentialFile": CRED_PATH,
        "credentialFileMode": (oct(os.stat(CRED_PATH).st_mode & 0o777)
                               if os.path.exists(CRED_PATH) else None),
        "home": RESOLVE_HOME,
        "clients": client_status(),
        "backupExists": os.path.exists(CRED_BACKUP),
    }


# ---------------------------------------------------------------------------
# Services — the thing "Start all" actually starts
# ---------------------------------------------------------------------------
# There are exactly two, and neither is decoration:
#   mcpd    the real MCP server, republished on http://127.0.0.1:8799/mcp
#   tunnel  cloudflared, only if this machine has it AND the user asked for it
MCPD = os.path.join(HERE, "mcpd.py")
MCPD_PORT = int(os.environ.get("ALO_MCPD_PORT") or 8799)
RUN_DIR = os.path.join(RESOLVE_HOME, "run")


def _pid_alive(pid: int) -> bool:
    """Alive means alive — a reaped-but-unwaited child answers kill(0) as a
    zombie, which made Stop all report failure after a successful stop."""
    try:
        with open(f"/proc/{pid}/stat", encoding="utf-8") as fh:
            fields = fh.read().split(") ", 1)[1].split(" ")
        return fields[0] != "Z"          # Z = zombie, effectively dead
    except (OSError, IndexError):
        try:
            os.kill(pid, 0)
            return True
        except OSError:
            return False


def _port_open(port: int) -> bool:
    import socket
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=1.0):
            return True
    except OSError:
        return False


def _read_pid(name: str) -> int | None:
    try:
        with open(os.path.join(RUN_DIR, name), encoding="utf-8") as fh:
            pid = int(fh.read().strip())
        return pid if _pid_alive(pid) else None
    except (OSError, ValueError):
        return None


def mcpd_status() -> dict:
    pid = _read_pid("mcpd.pid")
    reachable = False
    tools = 0
    if pid:
        try:
            import urllib.request
            with urllib.request.urlopen(
                    f"http://127.0.0.1:{MCPD_PORT}/health", timeout=3) as r:
                data = json.loads(r.read().decode())
            reachable, tools = bool(data.get("ok")), int(data.get("tools") or 0)
        except Exception:                            # noqa: BLE001
            reachable = False
    return {"name": "mcpd", "label": "MCP server (HTTP)",
            "running": bool(pid) and reachable, "pid": pid,
            "endpoint": f"http://127.0.0.1:{MCPD_PORT}/mcp",
            "tools": tools,
            "detail": ("serving tools over loopback" if reachable else
                       "process up, endpoint not answering" if pid else "stopped")}


def tunnel_status() -> dict:
    exe = shutil.which("cloudflared")
    pid = _read_pid("cloudflared.pid")
    return {"name": "tunnel", "label": "Cloudflare tunnel",
            "running": bool(pid), "pid": pid,
            "installed": bool(exe), "exe": exe,
            "endpoint": "", "tools": 0,
            "detail": ("running" if pid else
                       "cloudflared found — startable" if exe else
                       "cloudflared not installed on this machine")}


def service_status() -> list:
    return [mcpd_status(), tunnel_status()]


def start_service(name: str) -> tuple[bool, str]:
    if name == "mcpd":
        if mcpd_status()["running"]:
            return True, "already running"
        # A pid file with nothing behind it must not block a fresh start.
        try:
            os.unlink(os.path.join(RUN_DIR, "mcpd.pid"))
        except OSError:
            pass
        if not os.path.exists(os.path.join(RESOLVE_HOME, "mcp", "server.py")):
            return False, "MCP server is not installed — run Install first"
        os.makedirs(RUN_DIR, exist_ok=True)
        argv = [sys.executable, MCPD, "--port", str(MCPD_PORT)]
    elif name == "tunnel":
        exe = shutil.which("cloudflared")
        if not exe:
            return False, ("cloudflared is not installed on this machine. "
                           "See docs/REMOTE-AGENT.md for the one-line install.")
        cfg = os.path.expanduser("~/.cloudflared/config.yml")
        if not os.path.exists(cfg):
            return False, ("no ~/.cloudflared/config.yml yet — create a named tunnel "
                           "first (docs/REMOTE-AGENT.md §4.2)")
        argv = [exe, "tunnel", "--config", cfg, "run"]
    else:
        return False, f"unknown service {name}"

    os.makedirs(RUN_DIR, exist_ok=True)
    out = open(os.path.join(RUN_DIR, f"{name}.log"), "a", encoding="utf-8")
    proc = subprocess.Popen(argv, stdout=out, stderr=out, stdin=subprocess.DEVNULL,
                            start_new_session=True, close_fds=True)
    with open(os.path.join(RUN_DIR, f"{name}.pid"), "w", encoding="utf-8") as fh:
        fh.write(str(proc.pid))
    time.sleep(2.0 if name == "mcpd" else 1.0)
    ok = (mcpd_status()["running"] if name == "mcpd" else _pid_alive(proc.pid))
    log(f"service {name} start -> {ok} (pid {proc.pid})")
    return ok, (f"started, pid {proc.pid}" if ok else
                f"process exited — see {os.path.join(RUN_DIR, name + '.log')}")


def stop_service(name: str) -> tuple[bool, str]:
    pid = _read_pid(f"{name}.pid")
    if not pid:
        return True, "not running"
    for sig in (signal.SIGTERM, signal.SIGKILL):
        try:
            os.kill(pid, sig)
        except OSError:
            break
        for _ in range(40):
            if not _pid_alive(pid):
                break
            time.sleep(0.1)
        if not _pid_alive(pid):
            break
    # The port is the ground truth for mcpd: a process can linger a moment after
    # SIGTERM while the socket is already closed.
    if name == "mcpd":
        for _ in range(40):
            if not _port_open(MCPD_PORT):
                break
            time.sleep(0.1)
    gone = not _pid_alive(pid) or (name == "mcpd" and not _port_open(MCPD_PORT))
    if gone:
        try:
            os.unlink(os.path.join(RUN_DIR, f"{name}.pid"))
        except OSError:
            pass
    log(f"service {name} stopped (pid {pid})")
    return gone, ("stopped" if gone else "did not stop — see the run log")


def start_all() -> list:
    out = []
    for svc in service_status():
        if svc["name"] == "tunnel" and not svc["installed"]:
            out.append({"name": "tunnel", "ok": True, "skipped": True,
                        "message": "cloudflared not installed — skipped"})
            continue
        ok, msg = start_service(svc["name"])
        out.append({"name": svc["name"], "ok": ok, "message": msg})
    return out


def stop_all() -> list:
    out = []
    for svc in service_status():
        ok, msg = stop_service(svc["name"])
        out.append({"name": svc["name"], "ok": ok, "message": msg})
    return out


# ---------------------------------------------------------------------------
# Handoff — copy-pasteable for a fresh agent session
# ---------------------------------------------------------------------------
AGENT_PROMPT = """You are working with Alomato Resolve MCP — an MCP server that drives DaVinci
Resolve Studio on this machine.

WHAT IT IS
  {tools} tools over the Model Context Protocol. It creates and edits projects,
  bins and media, timelines and clip placement/transform, Fusion comps and
  components, audio, renders, and inspects the result from real exported frames.
  The editing library is opinionated: a component library, a style system, a
  planner that refuses bad plans, and a stock-asset gate.

HOW TO CONNECT
  Endpoint (already running): {endpoint}
  Config for a client:        {config}
  Wire it automatically:      open Alomato Resolve MCP Manager -> Clients -> Wire
  Test it before anything else: call the tool `resolve_status`.

WHAT YOU MUST KNOW BEFORE EDITING
  1. DaVinci Resolve must be RUNNING with
     Preferences -> System -> General -> External scripting using = Local.
     Only Resolve STUDIO runs external scripts; the Free edition cannot. If
     `resolve_status` says not connected, stop and say so — do not guess.
  2. NO WOMEN OR CHILDREN ON SCREEN. Absolute, every video this system makes.
     Not as subject, not as silhouette, not as a hand in frame.
     The asset policy refuses such clips before download and the planner raises
     on a `human` scene. Do not work around either.
  3. NO MUSIC. Absolute. No bed, loop, sting, score or jingle, ever.
     `library/sfx/catalog.json` declares policy.music = "forbidden" and the
     loader throws without it.
  4. Prefer real footage and photographs before typography. A skip is never
     recorded as a pass.

HOW TO WORK
  * Inspect before you change: resolve_status -> project_list -> project_info.
  * Plan first, then build; the planner validates a plan before any timeline is
    touched, and it is cheaper to fix a plan than a timeline.
  * Read back what you did from real exported frames, not from your intent.
  * Never report success you have not verified.

WHAT NOT TO DO
  * Do not add music, and do not add people, even to "warm up" a cut.
  * Do not edit credentials or client configs — those live in the manager app
    on loopback and are deliberately out of the agent's reach.
  * Do not run install or uninstall.

First action: call `resolve_status` and report exactly what it says.
"""


def _wrap_prompt(text: str, width: int = 76) -> str:
    """Reflow to a fixed width so a monospace preview is not a ragged mess.

    Lines that are deliberately shaped (indented bullets, numbered items) keep
    their indent; everything else is re-wrapped.
    """
    import textwrap
    out = []
    for para in text.split("\n"):
        if not para.strip():
            out.append("")
            continue
        indent = len(para) - len(para.lstrip(" "))
        lead = " " * indent
        body = para.strip()
        wrapped = textwrap.wrap(body, width=width - indent,
                                break_long_words=False, break_on_hyphens=False)
        out.append("\n".join(lead + (w if i == 0 else w) for i, w in enumerate(wrapped)))
    return "\n".join(out) + "\n"


def health() -> dict:
    """Is the installed integration intact? Checks files, not intent.

    This exists because a permanent "Re-run install" button is noise: install is
    idempotent, so re-running it changes nothing when everything is fine. The
    honest UI is "check", and a repair button only when a check fails.
    """
    checks = []

    def add(name, ok, detail, fix=""):
        checks.append({"name": name, "ok": bool(ok), "detail": detail, "fix": fix})

    server = os.path.join(RESOLVE_HOME, "mcp", "server.py")
    add("MCP server files", os.path.exists(server),
        server if os.path.exists(server) else "not staged",
        "The server is not staged in ~/.local/share/alomato-resolve/mcp. Repair re-stages it.")

    for part in ("lib", "fusion", "styles"):
        d = os.path.join(RESOLVE_HOME, "mcp", part)
        add(f"{part}/ library", os.path.isdir(d),
            d if os.path.isdir(d) else "missing",
            f"The {part}/ library the server imports is missing. Repair re-stages it.")
    tools = tool_count()
    add("Tool surface", tools > 0, f"{tools} tools advertise over MCP",
        "The server did not answer a handshake. Repair, then use Run self-test.")

    st = mcpd_status()
    add("Service", True, "running" if st["running"] else "stopped",
        "")  # stopped is a valid state, not a fault — the Start button covers it

    # Menu entries: one is correct, zero means no way in, two shows the app twice.
    entries = menu_entries()
    if len(entries) == 1:
        add("Menu entry", True, entries[0], "")
    elif not entries:
        add("Menu entry", False, "no desktop entry found",
            "This does not need a repair — re-running the installer creates it.")
    else:
        rep = menu_report()
        if rep["blocked"]:
            where = ", ".join(os.path.dirname(b) for b in rep["blocked"])
            add("Menu entry", False,
                f"{len(entries)} menu entries for one app — it will show "
                f"{len(entries)} times in your launcher (duplicate in {where}, "
                f"not writable without root)",
                "Needs root: " + " && ".join(f"sudo rm -f '{b}'" for b in rep["blocked"]))
        else:
            add("Menu entry", False,
                f"{len(entries)} menu entries for one app — it will show "
                f"{len(entries)} times in your launcher",
                "Keep one menu entry.")

    wired = [c["name"] for c in client_status() if c["wired"]]
    add("At least one client wired", bool(wired),
        ", ".join(wired) if wired else "none yet",
        "No MCP client has the server entry. Wire one from the Clients tab — "
        "this does not need a repair.")

    bad = [c for c in checks if not c["ok"]]
    repairable = [c for c in bad if "Repair" in (c["fix"] or "")]
    return {
        "ok": not bad,
        "needsRepair": bool(repairable),
        "checks": checks,
        "note": ("Everything the manager installed is present."
                 if not bad else
                 f"{len(bad)} check{'' if len(bad) == 1 else 's'} "
                 f"{'needs' if len(bad) == 1 else 'need'} attention."),
    }


def handoff() -> dict:
    """Everything a fresh session needs, in one paste-able block."""
    endpoint = f"http://127.0.0.1:{MCPD_PORT}/mcp"
    generic = os.path.join(RESOLVE_HOME, "mcp-client-config.json")
    tools = tool_count()
    prompt = _wrap_prompt(AGENT_PROMPT.format(tools=tools, endpoint=endpoint,
                                              config=generic))
    return {
        "endpoint": endpoint,
        "running": mcpd_status()["running"],
        "tools": tools,
        "config": generic,
        "prompt": prompt,
        "snippet": client_entry(),
    }


if __name__ == "__main__":
    print(json.dumps(summary(reveal="last4"), indent=2))

# ---------------------------------------------------------------------------
# Menu-entry hygiene
#
# A menu indexes by desktop-file ID, so two .desktop files that launch the same
# app render as two icons. The installer enforces one entry on every run, and
# the app can do it too: someone looking at two icons should not have to open a
# terminal to fix it.
_OURS_RE = r"(Exec|TryExec|Icon)=[^=]*alomato|^Name=[^\n]*Alomato"


def applications_dirs():
    """Every applications directory this session could read an entry from.

    Not just the three obvious ones. A copy can live in a root-owned system
    directory, in a flatpak/snap export, or anywhere a symlinked XDG path points
    - and any one of those renders as a second icon. So: the XDG_DATA_DIRS the
    session actually advertises, in order, then the standard fallbacks.
    """
    out, seen = [], set()

    def push(path):
        if not path:
            return
        try:
            path = os.path.abspath(os.path.expanduser(path))
        except Exception:
            return
        if path in seen or not os.path.isdir(path):
            return
        seen.add(path)
        out.append(path)

    home_share = os.path.join(os.environ.get("XDG_DATA_HOME",
                                             os.path.expanduser("~/.local/share")))
    push(os.path.join(home_share, "applications"))
    for base in os.environ.get("XDG_DATA_DIRS", "").split(":"):
        push(os.path.join(base, "applications"))
    for base in (os.path.expanduser("~/.local/share"), "/usr/local/share",
                 "/usr/share", "/var/lib/flatpak/exports/share",
                 "/var/lib/snapd/desktop"):
        push(os.path.join(base, "applications"))
    if os.environ.get("ALO_PREFIX"):
        push(os.path.join(os.environ["ALO_PREFIX"], "share", "applications"))
    return out


def menu_entries():
    """Our own desktop entries, wherever they are."""
    found = []
    for d in applications_dirs():
        try:
            names = sorted(os.listdir(d))
        except OSError:
            continue
        for name in names:
            if not name.endswith(".desktop"):
                continue
            path = os.path.join(d, name)
            try:
                body = open(path, encoding="utf-8", errors="replace").read()
            except OSError:
                continue
            if re.search(_OURS_RE, body):
                found.append(path)
    return found


def menu_report():
    """What the launcher will actually show, and what we can do about it.

    A duplicate in a root-owned directory cannot be deleted by a normal user.
    That is not something to hide: it needs one `sudo rm`, and the UI says so.
    """
    entries = menu_entries()
    removable, blocked = [], []
    for path in entries:
        parent = os.path.dirname(path)
        if os.access(parent, os.W_OK):
            removable.append(path)
        else:
            blocked.append(path)
    return {"entries": entries, "removable": removable, "blocked": blocked,
            "count": len(entries)}


def dedupe_menu():
    """Keep exactly one entry, delete the rest. Safe to call repeatedly."""
    keep = os.path.expanduser("~/.local/share/applications/alomato-resolve.desktop")
    prefix = os.environ.get("ALO_PREFIX")
    if prefix:
        keep = os.path.join(prefix, "share", "applications", "alomato-resolve.desktop")
    entries = menu_entries()
    if len(entries) <= 1:
        return {"ok": True, "removed": [], "kept": entries[0] if entries else None,
                "count": len(entries)}
    # Prefer keeping the canonical file if it exists among them.
    target = keep if keep in entries else entries[0]
    backup = os.path.join(RESOLVE_HOME, "backups", "menu")
    removed = []
    for path in entries:
        if path == target:
            continue
        try:
            os.makedirs(backup, exist_ok=True)
            shutil.copy2(path, os.path.join(backup, os.path.basename(path) + ".bak"))
            os.remove(path)
            removed.append(path)
        except OSError:
            pass
    left = menu_entries()
    blocked = [e for e in left if not os.access(os.path.dirname(e), os.W_OK)]
    payload = {"ok": len(left) == 1, "removed": removed,
               "kept": left[0] if left and len(left) == 1 else None,
               "count": len(left), "blocked": blocked}
    if blocked:
        payload["needsRoot"] = True
        payload["rootFix"] = " && ".join(f"sudo rm -f '{b}'" for b in blocked)
    return payload
