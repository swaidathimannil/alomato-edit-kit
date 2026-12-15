#!/usr/bin/env python3
"""Alomato Resolve Bridge — HTTP server for the app window.

    python3 app/server.py            # serve on 127.0.0.1:8760 and open a browser
    python3 app/server.py --no-open  # serve only (for tests / an agent)
    python3 app/server.py --port 0   # pick a free port and print it

Local only by default. It binds 127.0.0.1 unless --lan is passed, because a
credential manager reachable from the network is a liability, not a feature.
If you need remote reach, use the tunnel route in docs/REMOTE-AGENT.md — that
is authenticated, and this is not.

API (all JSON, all local):
    GET  /api/health
    GET  /api/summary?reveal=masked|last4|full
    POST /api/credentials        {name, value}      -> save + verify
    POST /api/credentials/rotate {name, value}      -> same, records rotation time
    POST /api/credentials/revert                    -> restore the .bak file
    POST /api/credentials/verify {name}             -> re-verify the stored value
    POST /api/credentials/reveal {name, mode}       -> full value, local only
    POST /api/clients            {client, action}   -> wire | unwire
    GET  /api/log
    POST /api/selftest
    POST /api/install                               -> run install.sh
    POST /api/uninstall                             -> run uninstall.sh
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

HERE = os.path.dirname(os.path.abspath(__file__))
KIT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

import bridge  # noqa: E402

INDEX = os.path.join(HERE, "index.html")
MAX_BODY = 8192


class Handler(BaseHTTPRequestHandler):
    server_version = "AlomatoBridge/1.0"

    def log_message(self, *a):  # quiet the default access log
        pass

    # ---- helpers ---------------------------------------------------------
    def _send(self, code, body, ctype="application/json"):
        raw = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        # The window is same-origin; no framing, no external anything.
        self.send_header("X-Frame-Options", "SAMEORIGIN")
        self.end_headers()
        self.wfile.write(raw)

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > MAX_BODY:
            return {}
        try:
            return json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return {}

    # ---- routes ----------------------------------------------------------
    def do_GET(self):
        u = urlparse(self.path)
        q = parse_qs(u.query)
        if u.path in ("/", "/index.html"):
            try:
                with open(INDEX, "rb") as fh:
                    return self._send(200, fh.read(), "text/html; charset=utf-8")
            except OSError:
                return self._send(500, {"error": "index.html missing"})
        if u.path == "/api/health":
            return self._send(200, {"ok": True, "home": bridge.RESOLVE_HOME})
        if u.path == "/api/summary":
            reveal = (q.get("reveal") or ["masked"])[0]
            if reveal not in bridge.REVEAL_MODES:
                reveal = "masked"
            return self._send(200, bridge.summary(reveal=reveal))
        if u.path == "/api/health-check":
            return self._send(200, bridge.health())

        if u.path == "/api/menu/dedupe":
            return self._send(200, bridge.dedupe_menu())

        if u.path == "/api/services":
            return self._send(200, {"services": bridge.service_status()})

        if u.path == "/api/handoff":
            return self._send(200, bridge.handoff())

        if u.path == "/api/log":
            return self._send(200, {"lines": bridge.tail_log()})
        return self._send(404, {"error": "not found"})

    def do_POST(self):
        u = urlparse(self.path)
        b = self._body()
        path = u.path

        if path == "/api/menu/dedupe":
            return self._send(200, bridge.dedupe_menu())

        if path in ("/api/credentials", "/api/credentials/rotate"):
            name = b.get("name")
            value = (b.get("value") or "").strip()
            if name not in bridge.CREDENTIALS:
                return self._send(400, {"ok": False, "error": "unknown credential"})
            creds = bridge.read_credentials()
            if not value:
                # An empty value is a deliberate clear, not a silent no-op.
                creds.pop(name, None)
                bridge.write_credentials(creds)
                bridge.log(f"credential {name} cleared")
                return self._send(200, {"ok": True, "cleared": True})
            ok, msg = bridge.verify(name, value)
            if not ok:
                # Do NOT store a value the provider rejected: a broken key that
                # looks set is worse than an obvious gap.
                bridge.log(f"credential {name} rejected: {msg}")
                return self._send(200, {"ok": False, "verified": False, "message": msg})
            creds[name] = value
            bridge.write_credentials(creds)
            bridge.stamp_rotation(name)
            bridge.log(f"credential {name} saved ({msg})")
            return self._send(200, {"ok": True, "verified": True, "message": msg})

        if path == "/api/credentials/revert":
            if not os.path.exists(bridge.CRED_BACKUP):
                return self._send(200, {"ok": False, "message": "no backup to revert to"})
            import shutil
            shutil.copy2(bridge.CRED_BACKUP, bridge.CRED_PATH)
            os.chmod(bridge.CRED_PATH, 0o600)
            bridge.log("credentials reverted from backup")
            return self._send(200, {"ok": True, "message": "reverted from backup"})

        if path == "/api/credentials/verify":
            name = b.get("name")
            if name not in bridge.CREDENTIALS:
                return self._send(400, {"ok": False, "error": "unknown credential"})
            value = bridge.read_credentials().get(name, "")
            if not value:
                return self._send(200, {"ok": False, "message": "not set"})
            ok, msg = bridge.verify(name, value)
            return self._send(200, {"ok": ok, "message": msg})

        if path == "/api/credentials/reveal":
            name = b.get("name")
            if name not in bridge.CREDENTIALS:
                return self._send(400, {"ok": False, "error": "unknown credential"})
            # Reveal is local-only by construction: the server binds 127.0.0.1.
            value = bridge.read_credentials().get(name, "")
            bridge.log(f"credential {name} revealed locally")
            return self._send(200, {"ok": True, "value": value,
                                    "mode": b.get("mode", "full")})

        if path == "/api/clients":
            client = b.get("client")
            action = b.get("action")
            fn = bridge.wire_client if action == "wire" else bridge.unwire_client
            ok, msg = fn(client)
            bridge.log(f"client {client} {action}: {ok} {msg}")
            return self._send(200, {"ok": ok, "message": msg,
                                    "clients": bridge.client_status()})

        if path == "/api/services/start-all":
            res = bridge.start_all()
            bridge.log("services start-all: " +
                       ", ".join(f"{r['name']}={'ok' if r['ok'] else 'fail'}" for r in res))
            return self._send(200, {"ok": all(r["ok"] for r in res), "results": res,
                                    "services": bridge.service_status()})

        if path == "/api/services/stop-all":
            res = bridge.stop_all()
            bridge.log("services stop-all")
            return self._send(200, {"ok": all(r["ok"] for r in res), "results": res,
                                    "services": bridge.service_status()})

        if path == "/api/services/start":
            ok, msg = bridge.start_service(b.get("name", ""))
            return self._send(200, {"ok": ok, "message": msg,
                                    "services": bridge.service_status()})

        if path == "/api/services/stop":
            ok, msg = bridge.stop_service(b.get("name", ""))
            return self._send(200, {"ok": ok, "message": msg,
                                    "services": bridge.service_status()})

        if path == "/api/rotate-all":
            # Verify every optional key that is already set. Rotating a value
            # cannot be automated — only the user has the new key — so this is
            # the honest maximum: re-check them all and report per key.
            out = []
            creds = bridge.read_credentials()
            for name in bridge.CREDENTIALS:
                val = creds.get(name, "")
                if not val:
                    out.append({"name": name, "ok": None, "message": "not set — skipped"})
                    continue
                ok, msg = bridge.verify(name, val)
                out.append({"name": name, "ok": ok, "message": msg})
                bridge.stamp_rotation(name) if ok else None
            bridge.log("rotate-all: re-verified every set credential")
            return self._send(200, {"ok": all(r["ok"] is not False for r in out),
                                    "results": out})

        if path == "/api/selftest":
            res = bridge.selftest()
            bridge.log(f"selftest: {res}")
            return self._send(200, res)

        if path in ("/api/install", "/api/uninstall"):
            # NB: never use endswith("install") here — "/api/uninstall" matches it.
            script = os.path.join(KIT, "install.sh" if path == "/api/install" else "uninstall.sh")
            if not os.path.exists(script):
                return self._send(404, {"ok": False, "error": f"{os.path.basename(script)} not found"})
            try:
                # install.sh takes --unattended; uninstall.sh takes no flag here.
                # (--purge would also wipe logs, which the window must not do silently.)
                args = ["bash", script, "--unattended"] if path == "/api/install" else ["bash", script]
                p = subprocess.run(args, capture_output=True,
                                   text=True, timeout=600, cwd=KIT)
                out = (p.stdout or "") + (p.stderr or "")
                bridge.log(f"{os.path.basename(script)} exit {p.returncode}")
                return self._send(200, {"ok": p.returncode == 0, "exit": p.returncode,
                                        "output": out[-4000:]})
            except subprocess.TimeoutExpired:
                return self._send(200, {"ok": False, "error": "timed out after 10 minutes"})

        return self._send(404, {"error": "not found"})


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=8760)
    ap.add_argument("--no-open", action="store_true")
    ap.add_argument("--lan", action="store_true",
                    help="bind 0.0.0.0 (NOT recommended: this API has no auth)")
    args = ap.parse_args(argv)

    host = "0.0.0.0" if args.lan else "127.0.0.1"
    # Opening the app once is enough to repair a duplicated menu entry: every
    # launch reconciles the applications directories before serving anything.
    try:
        _dedupe = bridge.dedupe_menu()
        if _dedupe.get("removed"):
            print(json.dumps({"menu": "removed duplicate entries",
                              "removed": _dedupe["removed"]}), flush=True)
    except Exception as exc:                        # never block startup on this
        print(json.dumps({"menu": "dedupe skipped", "error": str(exc)}), flush=True)

    httpd = ThreadingHTTPServer((host, args.port), Handler)
    port = httpd.server_address[1]
    url = f"http://127.0.0.1:{port}/"
    print(json.dumps({"bridge": url, "bind": host, "home": bridge.RESOLVE_HOME}), flush=True)
    if not args.no_open:
        threading.Timer(0.4, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
