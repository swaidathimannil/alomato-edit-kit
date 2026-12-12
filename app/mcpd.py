#!/usr/bin/env python3
"""Alomato MCP daemon — puts the stdio MCP server on a local HTTP port.

WHY THIS EXISTS
---------------
`resolve/mcp/server.py` speaks JSON-RPC over stdin/stdout. That is the correct
transport for a client that spawns it (Claude Desktop, Cursor, Code — all of
which do), but it is not something you can "start" and watch, and it is not
reachable by an agent that only speaks HTTP.

This daemon spawns the real server once, keeps it alive, and republishes the same
JSON-RPC on http://127.0.0.1:8799/mcp. Same server process, same 35 tools, one
extra door. Nothing about the server's behaviour changes.

  python3 app/mcpd.py [--port 8799]        # run in the foreground
  python3 app/mcpd.py --ping               # is it up, and what does it answer?
  python3 app/mcpd.py --stop               # stop it

SECURITY
--------
Binds 127.0.0.1 only. There is no authentication on this endpoint — it is a
loopback door, exactly like the manager's own bridge. To reach it from another
machine, use a tunnel with an identity check in front (docs/REMOTE-AGENT.md),
never by rebinding this to 0.0.0.0.
"""

from __future__ import annotations

import argparse
import json
import os
import signal
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOME = os.environ.get("ALO_RESOLVE_HOME") or os.path.expanduser(
    "~/.local/share/alomato-resolve")
SERVER = os.path.join(HOME, "mcp", "server.py")
RUN_DIR = os.path.join(HOME, "run")
PID_FILE = os.path.join(RUN_DIR, "mcpd.pid")
LOG_FILE = os.path.join(RUN_DIR, "mcpd.log")
DEFAULT_PORT = 8799


# --------------------------------------------------------------------------
# The stdio child
# --------------------------------------------------------------------------
class McpChild:
    """One long-lived MCP server process, driven synchronously under a lock."""

    def __init__(self) -> None:
        self.proc: subprocess.Popen | None = None
        # Re-entrant: _spawn() runs inside call() and performs the initialize
        # handshake, which is itself a call(). A plain Lock deadlocks here.
        self.lock = threading.RLock()
        self.next_id = 0

    def _spawn(self) -> None:
        if not os.path.exists(SERVER):
            raise RuntimeError(f"MCP server not installed at {SERVER} — run Install first")
        os.makedirs(RUN_DIR, exist_ok=True)
        self.proc = subprocess.Popen(
            [sys.executable, SERVER],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=open(LOG_FILE, "a"), text=True, bufsize=1,
            cwd=os.path.dirname(SERVER),
            env={**os.environ},
        )
        self._handshake()

    def _handshake(self) -> None:
        self.call({"jsonrpc": "2.0", "id": self._id(), "method": "initialize",
                   "params": {"protocolVersion": "2024-11-05", "capabilities": {},
                              "clientInfo": {"name": "alomato-mcpd", "version": "1"}}})
        self._write({"jsonrpc": "2.0", "method": "notifications/initialized"})

    def _id(self) -> int:
        self.next_id += 1
        return self.next_id

    def _write(self, msg: dict) -> None:
        assert self.proc and self.proc.stdin
        self.proc.stdin.write(json.dumps(msg) + "\n")
        self.proc.stdin.flush()

    def alive(self) -> bool:
        return bool(self.proc and self.proc.poll() is None)

    def call(self, msg: dict) -> dict:
        """Send one request, read until the matching id comes back."""
        with self.lock:
            if not self.alive():
                self._spawn()
            want = msg.get("id")
            self._write(msg)
            assert self.proc and self.proc.stdout
            deadline = time.time() + 60
            while time.time() < deadline:
                line = self.proc.stdout.readline()
                if not line:
                    raise RuntimeError("MCP server closed the connection")
                line = line.strip()
                if not line:
                    continue
                try:
                    got = json.loads(line)
                except ValueError:
                    continue
                if got.get("id") == want and ("result" in got or "error" in got):
                    return got
            raise TimeoutError("no reply from the MCP server within 60s")

    def stop(self) -> None:
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()


CHILD = McpChild()


# --------------------------------------------------------------------------
# HTTP surface
# --------------------------------------------------------------------------
class Handler(BaseHTTPRequestHandler):
    server_version = "alomato-mcpd/1"

    def log_message(self, *a):          # keep the console quiet
        pass

    def _json(self, code: int, obj) -> None:
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path in ("/health", "/"):
            tools = 0
            try:
                r = CHILD.call({"jsonrpc": "2.0", "id": CHILD._id(), "method": "tools/list"})
                tools = len((r.get("result") or {}).get("tools") or [])
            except Exception:                      # noqa: BLE001 - status must not 500
                pass
            return self._json(200, {"ok": CHILD.alive(), "endpoint": "/mcp",
                                    "pid": CHILD.proc.pid if CHILD.alive() else None,
                                    "tools": tools})
        return self._json(404, {"error": "not found — POST JSON-RPC to /mcp"})

    def do_POST(self):
        if self.path not in ("/mcp", "/"):
            return self._json(404, {"error": "not found — POST JSON-RPC to /mcp"})
        try:
            n = int(self.headers.get("content-length") or 0)
            msg = json.loads(self.rfile.read(n) or b"{}")
        except (ValueError, OSError):
            return self._json(400, {"jsonrpc": "2.0", "id": None,
                                    "error": {"code": -32700, "message": "parse error"}})
        try:
            if isinstance(msg, list):                       # batch
                return self._json(200, [CHILD.call(m) for m in msg])
            if "id" not in msg:                             # notification
                CHILD._write(msg)
                return self._json(202, {"ok": True})
            return self._json(200, CHILD.call(msg))
        except Exception as exc:                            # noqa: BLE001
            return self._json(200, {"jsonrpc": "2.0", "id": msg.get("id"),
                                    "error": {"code": -32603, "message": str(exc)}})


# --------------------------------------------------------------------------
# Lifecycle
# --------------------------------------------------------------------------
def read_pid() -> int | None:
    try:
        with open(PID_FILE, encoding="utf-8") as fh:
            return int(fh.read().strip())
    except (OSError, ValueError):
        return None


def is_running(port: int = DEFAULT_PORT) -> bool:
    """A daemon is running only if its port actually answers.

    A pid can outlive its process (and a zombie pid answers kill(0) happily), so
    trusting the pid file alone makes "start" silently no-op after a hard stop.
    """
    import socket
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=1.5):
            return True
    except OSError:
        return False


def stop_daemon() -> bool:
    pid = read_pid()
    if not pid:
        return False
    try:
        os.kill(pid, signal.SIGTERM)
    except OSError:
        pass
    for _ in range(50):
        if not is_running():
            break
        time.sleep(0.1)
    try:
        os.unlink(PID_FILE)
    except OSError:
        pass
    return True


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    ap.add_argument("--stop", action="store_true", help="stop a running daemon")
    ap.add_argument("--ping", action="store_true", help="report status and exit")
    args = ap.parse_args(argv)

    if args.stop:
        print("stopped" if stop_daemon() else "not running")
        return 0

    if args.ping:
        print(json.dumps({"running": is_running(args.port), "pid": read_pid(),
                          "server": SERVER, "serverInstalled": os.path.exists(SERVER)}))
        return 0

    if is_running(args.port):
        print(json.dumps({"already": True, "pid": read_pid(), "port": args.port}))
        return 0

    os.makedirs(RUN_DIR, exist_ok=True)
    httpd = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    httpd.daemon_threads = True
    with open(PID_FILE, "w", encoding="utf-8") as fh:
        fh.write(str(os.getpid()))

    def bye(*_):
        CHILD.stop()
        try:
            os.unlink(PID_FILE)
        except OSError:
            pass
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, bye)
    signal.signal(signal.SIGINT, bye)

    print(json.dumps({"daemon": f"http://127.0.0.1:{args.port}/mcp",
                      "pid": os.getpid(), "server": SERVER}), flush=True)
    try:
        httpd.serve_forever()
    finally:
        CHILD.stop()
        try:
            os.unlink(PID_FILE)
        except OSError:
            pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
