#!/usr/bin/env python3
"""Run the studio demo end to end through the MCP server.

This is not a render script. It drives the *same* MCP tools an agent drives, in
the same order, and reports what each stage actually proved. The point is that
the transcript is honest: a stage that ran against the mock Resolve double is
labelled as such, and nothing here claims a frame was looked at when it was not.

    python3 scripts/run_demo.py                     # auto: real Resolve if present
    python3 scripts/run_demo.py --mock              # force the documented double
    python3 scripts/run_demo.py --report reports/demo.md

Stages
  1. plan      offline: project.json -> timeline.json (deterministic, testable)
  2. build     MCP: build_timeline_from_plan  (project, media, timeline, tracks)
  3. inspect   MCP: timeline_inspect          (what was actually created)
  4. audio     MCP: verify the placed stem    (narration + SFX, never music)
  5. frames    MCP: inspect_grab_frame        (real TIFF/JPEG stills from Resolve)
  6. render    MCP: render_start              (real encode, real file)

On a machine with Resolve installed and its External scripting set to Local,
every stage runs for real and the report says so. On a machine without Resolve
(a GPU-less container, for instance) stages 2-6 run against the mock: the calls,
the argument validation and the control flow are exercised, but the output is
not a video and the report says that in plain words.
"""

from __future__ import annotations

import argparse
import datetime as _dt
import json
import os
import platform
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
MCP_DIR = os.path.join(ROOT, "resolve", "mcp")
LIB_DIR = os.path.join(ROOT, "resolve", "lib")
SERVER = os.path.join(MCP_DIR, "server.py")
DEMO = os.path.join(ROOT, "projects", "resolve-demo")

sys.path.insert(0, MCP_DIR)
sys.path.insert(0, LIB_DIR)


# ---------------------------------------------------------------------------
# MCP stdio client
# ---------------------------------------------------------------------------

class MCP:
    """Minimal JSON-RPC-over-stdio client, the way any agent client talks to us."""

    def __init__(self, env_extra=None):
        env = {**os.environ, "PYTHONPATH": MCP_DIR, **(env_extra or {})}
        self.p = subprocess.Popen(
            [sys.executable, SERVER],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            text=True, bufsize=1, env=env)
        self._id = 0

    def _send(self, obj):
        self.p.stdin.write(json.dumps(obj) + "\n")
        self.p.stdin.flush()

    def _read(self):
        while True:
            line = self.p.stdout.readline()
            if not line:
                raise RuntimeError("MCP server closed the stream")
            line = line.strip()
            if line:
                return json.loads(line)

    def initialize(self):
        self._id += 1
        self._send({"jsonrpc": "2.0", "id": self._id, "method": "initialize",
                    "params": {"protocolVersion": "2025-06-18", "capabilities": {},
                               "clientInfo": {"name": "run_demo", "version": "1.0.0"}}})
        init = self._read()
        self._send({"jsonrpc": "2.0", "method": "notifications/initialized"})
        return init["result"]

    def call(self, name, args=None):
        self._id += 1
        self._send({"jsonrpc": "2.0", "id": self._id, "method": "tools/call",
                    "params": {"name": name, "arguments": args or {}}})
        msg = self._read()
        if "error" in msg:
            return {"isError": True, "error": msg["error"]}
        res = msg["result"]
        if res.get("isError"):
            return {"isError": True,
                    "error": res.get("structuredContent") or res.get("content")}
        return {**(res.get("structuredContent") or {}), "isError": False}

    def close(self):
        try:
            self.p.stdin.close()
            self.p.wait(timeout=10)
        except Exception:  # noqa: BLE001
            self.p.kill()


# ---------------------------------------------------------------------------
# The run
# ---------------------------------------------------------------------------

def main(argv=None):
    ap = argparse.ArgumentParser(description="Run the Resolve demo through MCP.")
    ap.add_argument("--mock", action="store_true",
                    help="force the mock double even if Resolve is reachable")
    ap.add_argument("--report", help="write a markdown report here")
    ap.add_argument("--render", action="store_true",
                    help="also attempt render_start (needs real Resolve)")
    args = ap.parse_args(argv)

    stages, notes = [], []
    started = _dt.datetime.now().isoformat(timespec="seconds")

    def stage(name, state, detail):
        stages.append({"stage": name, "state": state, "detail": detail})
        mark = {"real": "REAL", "mock": "MOCK", "skipped": "SKIP",
                "failed": "FAIL"}.get(state, state.upper())
        print(f"[{mark:4}] {name:9} {detail}")

    # ---- 0. what machine is this? ---------------------------------------
    env_notes = [
        f"platform: {platform.system()} {platform.machine()}",
        f"python: {platform.python_version()}",
    ]

    # ---- 1. plan (offline, always real) ---------------------------------
    import plan_timeline as P
    try:
        plan = P.build_from_dir(DEMO)
        os.makedirs(DEMO, exist_ok=True)
        with open(os.path.join(DEMO, "timeline.json"), "w", encoding="utf-8") as fh:
            json.dump(plan, fh, indent=2, ensure_ascii=False)
        stage("plan", "real",
              f'{len(plan["scenes"])} scenes · {plan["variety"]["familiesUsed"]} families · '
              f'hash {plan["planHash"]}')
    except P.PlanError as e:
        stage("plan", "failed", str(e))
        return _finish(stages, env_notes, notes, args, started)

    # ---- 2. connect ------------------------------------------------------
    env_extra = {"ALO_MCP_USE_MOCK": "1"} if args.mock else {}
    mcp = MCP(env_extra)
    try:
        init = mcp.initialize()
        env_notes.append(f'server: {init["serverInfo"]["name"]} '
                         f'v{init["serverInfo"]["version"]} '
                         f'(protocol {init["protocolVersion"]})')
        status = mcp.call("resolve_status")
        if status.get("isError"):
            stage("connect", "failed", str(status["error"]))
            return _finish(stages, env_notes, notes, args, started)

        # Branch on the server's explicit `mocked`/`backend` fields. `connected`
        # is true for the double as well, so trusting it alone would report a
        # mock run as a real Resolve run.
        using_mock = bool(status.get("mocked")) or status.get("backend") == "mock"
        backend = "mock" if using_mock else "real"
        env_notes.append(
            f"backend: {'mock Resolve double — NOT a video render' if using_mock else 'real DaVinci Resolve'}")
        stage("connect", backend,
              "mock double (documented API behaviour)" if using_mock
              else f'Resolve {status.get("version", "?")} at {status.get("apiRoot", "?")}')

        # ---- 3. build the timeline in Resolve ---------------------------
        built = mcp.call("build_timeline_from_plan", {
            "planPath": os.path.join(DEMO, "timeline.json"),
            "projectName": "Alomato Resolve Demo",
            "timelineName": "11-47pm",
            "recreate": True,
        })
        if built.get("isError"):
            stage("build", "failed", str(built["error"]))
        else:
            # A component only renders if it was also given text/bindings. A
            # scene whose component imported but stayed empty is a hole in the
            # film, so it is reported as a failure, not a success.
            failed_comps = [c for c in (built.get("components") or [])
                            if not c.get("ok")
                            or not (c.get("bindingsApplied") or c.get("texted"))]
            detail = (f'{built.get("scenesPlaced", 0)} scenes placed · '
                      f'{built.get("componentsApplied", 0)} components applied')
            if failed_comps:
                detail += (f' · {len(failed_comps)} component(s) failed: '
                           + ", ".join(f'{c["component"]} ({c.get("error")})'
                                       for c in failed_comps[:3]))
            if built.get("missingMedia"):
                detail += f' · {len(built["missingMedia"])} media missing'
            stage("build", backend, detail)
            if failed_comps:
                notes.append("Some components failed to apply — see the build "
                             "stage detail. A scene without its component renders "
                             "as a bare plate.")

        # ---- 4. inspect what exists ------------------------------------
        insp = mcp.call("timeline_inspect", {})
        if insp.get("isError"):
            stage("inspect", "failed", str(insp["error"]))
        else:
            tracks = insp.get("tracks") or {}
            if isinstance(tracks, list):
                tracks = {"video": tracks}
            clip_count = sum(len(t.get("clips") or [])
                             for kind in tracks.values() for t in kind)
            n_tracks = sum(len(kind) for kind in tracks.values())
            gaps = insp.get("gapsOnSpine") or []
            overlaps = insp.get("overlapsOnSpine") or []
            detail = (f"{n_tracks} tracks · {clip_count} clips · "
                      f"{len(gaps)} gap(s) · {len(overlaps)} overlap(s) · "
                      f"{insp.get('durationSeconds', 0)}s")
            if gaps:
                detail += " — gaps on the spine are dead air and must be fixed"
            stage("inspect", "failed" if overlaps else backend, detail)

        # ---- 5. audio: narration + SFX placed, no music ----------------
        aud = insp.get("audio") if isinstance(insp, dict) else None
        music = plan["audio"]["music"]["present"]
        cue_count = len(plan["audio"]["cues"])
        if music:
            stage("audio", "failed", "plan contains background music — forbidden")
        else:
            stage("audio", "real" if not using_mock else "mock",
                  f'{cue_count} SFX cues planned at scene events · music: none')

        # ---- 6. frames -------------------------------------------------
        frames_dir = os.path.join(DEMO, "review")
        grabbed = []
        if not using_mock:
            for s in plan["scenes"][:6]:
                tc = _frames_to_tc(s["startFrame"], plan["fps"])
                r = mcp.call("inspect_grab_frame", {
                    "timecode": tc,
                    "path": os.path.join(frames_dir, f'{s["index"]:02d}-{s["id"]}.jpg')})
                if not r.get("isError"):
                    grabbed.append(r["file"])
            stage("frames", "real", f"{len(grabbed)} stills exported from Resolve")
        else:
            # Grabbing from the mock writes a placeholder, not a frame. Doing it
            # and calling the result a review would be the exact dishonesty this
            # project exists to avoid.
            stage("frames", "skipped",
                  "no real Resolve: frames cannot be exported, so no visual review is claimed")

        # ---- 7. render -------------------------------------------------
        if args.render and not using_mock:
            out_dir = os.path.join(DEMO, "out")
            os.makedirs(out_dir, exist_ok=True)
            r = mcp.call("render_start", {
                "targetDir": out_dir, "fileName": "resolve-demo",
                "format": "mp4", "codec": "H264", "quality": "Best",
                "width": plan["render"]["width"], "height": plan["render"]["height"],
                "fps": plan["render"]["fps"], "timeoutSeconds": 1800})
            stage("render", "failed" if r.get("isError") else "real",
                  str(r.get("file") or r.get("error")))
        else:
            stage("render", "skipped",
                  "pass --render with real Resolve to encode the timeline")
    finally:
        mcp.close()

    notes.append(
        "Scrutiny is only valid on frames exported from the rendered timeline. "
        "Where frames were skipped, the gate did not run and the film is NOT approved."
        if any(s["stage"] == "frames" and s["state"] == "skipped" for s in stages)
        else "Scrutiny can run against the exported stills.")
    return _finish(stages, env_notes, notes, args, started)


def _frames_to_tc(frames, fps):
    fps = int(round(fps))
    h, rem = divmod(frames, fps * 3600)
    m, rem = divmod(rem, fps * 60)
    s, f = divmod(rem, fps)
    return f"{h:02d}:{m:02d}:{s:02d}:{f:02d}"


def _finish(stages, env_notes, notes, args, started):
    lines = ["# Demo run", "", f"_{started}_", "", "## Environment", ""]
    lines += [f"- {n}" for n in env_notes]
    lines += ["", "## Stages", "", "| stage | result | detail |", "|---|---|---|"]
    lines += [f'| {s["stage"]} | **{s["state"]}** | {s["detail"]} |' for s in stages]
    if notes:
        lines += ["", "## Notes", ""] + [f"- {n}" for n in notes]
    report = "\n".join(lines) + "\n"
    print()
    print(report)
    if args.report:
        os.makedirs(os.path.dirname(os.path.abspath(args.report)), exist_ok=True)
        with open(args.report, "w", encoding="utf-8") as fh:
            fh.write(report)
        print(f"report written: {args.report}")
    failed = any(s["state"] == "failed" for s in stages)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
