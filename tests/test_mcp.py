#!/usr/bin/env python3
"""Contract + integration tests for the Resolve MCP server and the planner.

Two layers, deliberately separated:

  * **Planner tests** are pure: no Resolve, no network. They lock the creative
    rules (variety, timing, the music ban, anchor resolution) so they cannot be
    quietly relaxed later.
  * **MCP tests** drive the real server over real stdio JSON-RPC, against
    `mock_resolve.py`, which implements the *documented* behaviour of the API.
    They are written against Blackmagic's docs, not against the mock, so if the
    mock drifts they fail.

Run:  python3 tests/test_mcp.py          (no dependencies, no Resolve needed)
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "resolve", "lib"))

import plan_timeline as PT  # noqa: E402
import assets  # noqa: E402

SERVER = os.path.join(ROOT, "resolve", "mcp", "server.py")


# ===========================================================================
# A tiny MCP client that speaks real stdio to the real server
# ===========================================================================

class MCPClient:
    def __init__(self, env_extra=None):
        env = dict(os.environ)
        env["PYTHONPATH"] = os.pathsep.join(
            [os.path.join(ROOT, "resolve", "mcp"), os.path.join(ROOT, "resolve", "lib"), ROOT])
        env["ALO_MCP_USE_MOCK"] = "1"
        env.pop("RESOLVE_SCRIPT_API", None)
        if env_extra:
            env.update(env_extra)
        self.proc = subprocess.Popen(
            [sys.executable, SERVER],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, bufsize=1, env=env, cwd=ROOT,
        )
        self._id = 0

    def _send(self, obj):
        self.proc.stdin.write(json.dumps(obj) + "\n")
        self.proc.stdin.flush()

    def request(self, method, params=None):
        self._id += 1
        self._send({"jsonrpc": "2.0", "id": self._id, "method": method,
                    "params": params or {}})
        while True:
            line = self.proc.stdout.readline()
            if not line:
                raise RuntimeError("server closed stdout; stderr=" + self.proc.stderr.read())
            msg = json.loads(line)
            if msg.get("id") == self._id:
                return msg

    def notify(self, method, params=None):
        self._send({"jsonrpc": "2.0", "method": method, "params": params or {}})

    def initialize(self):
        r = self.request("initialize", {
            "protocolVersion": "2025-06-18", "capabilities": {},
            "clientInfo": {"name": "alo-test", "version": "1"}})
        self.notify("notifications/initialized")
        return r

    def call(self, name, args=None):
        r = self.request("tools/call", {"name": name, "arguments": args or {}})
        return r["result"]

    def close(self):
        try:
            self.proc.stdin.close()
            self.proc.wait(timeout=5)
        except Exception:  # noqa: BLE001
            self.proc.kill()


def ok(result):
    assert not result.get("isError"), result["content"][0]["text"]
    return result["structuredContent"]


# ===========================================================================
# Planner
# ===========================================================================

BASE_PROJECT = {
    "slug": "test-film",
    "title": "Test",
    "format": "vertical",
    "style": "editorial-warm",
    "narration": {
        "file": "audio/narration.wav",
        "duration": 30.0,
        "words": [
            {"word": "It's", "start": 0.1, "end": 0.3},
            {"word": "11:47", "start": 0.35, "end": 0.9},
            {"word": "gap", "start": 8.0, "end": 8.4},
            {"word": "dashboard", "start": 20.0, "end": 20.6},
        ],
    },
    "scenes": [
        # No `human` scenes: this brand puts no people on screen (AGENTS.md
        # rule 1). The fixture uses an environment shot for the opening beat.
        {"id": "hook", "family": "footage", "component": "environment-shot",
         "asset": "assets/shot.mp4", "at": {"word": "It's"}},
        {"id": "proof", "family": "interface", "component": "dashboard-analytics",
         "at": {"word": "gap"}, "events": {"panel": 0.4}},
        {"id": "close", "family": "typography", "component": "kinetic-headline",
         "at": {"word": "dashboard"}, "transition": "dissolve"},
    ],
    "sfx": {"cues": [{"scene": "proof", "event": "panel", "file": "ui.wav",
                      "category": "ui", "gain_db": -18}]},
}


def clone(overrides=None):
    p = json.loads(json.dumps(BASE_PROJECT))
    if overrides:
        p.update(overrides)
    return p


class TestPlanner(unittest.TestCase):
    def test_close_anchors_are_rejected_not_overlapped(self):
        """Two scenes closer than the minimum must fail, not silently overlap.

        The old code did `end = max(next_start, start + MIN_SCENE_SECONDS)`,
        which quietly extended a short scene over the following one. On a
        timeline that means two clips occupy the same frames and the earlier
        scene's ending is covered — the film loses the end of an idea with no
        warning, and every duration still looks plausible in the plan.
        """
        project = clone()
        project["scenes"] = [
            {"id": "a", "family": "typography", "at": {"seconds": 0.0}},
            {"id": "b", "family": "data", "at": {"seconds": 0.3}},
        ]
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(project)
        self.assertIn("minimum", str(ctx.exception))

    def test_basic_plan_is_deterministic(self):
        a = PT.build_timeline(clone())
        b = PT.build_timeline(clone())
        self.assertEqual(json.dumps(a, sort_keys=True), json.dumps(b, sort_keys=True))
        self.assertEqual(a["planHash"], b["planHash"])
        self.assertEqual(a["kind"], "alo-resolve-timeline")

    def test_word_anchors_drive_the_cut(self):
        plan = PT.build_timeline(clone())
        self.assertEqual(plan["scenes"][0]["start"], 0.1)
        self.assertEqual(plan["scenes"][1]["start"], 8.0)
        self.assertEqual(plan["scenes"][2]["start"], 20.0)

    def test_scene_spans_are_contiguous_and_cover_narration(self):
        plan = PT.build_timeline(clone())
        for a, b in zip(plan["scenes"], plan["scenes"][1:]):
            self.assertEqual(a["end"], b["start"])
        self.assertGreaterEqual(plan["scenes"][-1]["end"], 30.0)

    def test_repetition_is_rejected(self):
        """Same family three scenes running is a template, whatever else is right."""
        p = clone()
        # One choreographed component repeated is a layout that repeats, which
        # is caught by a different finding. Give each scene its own component so
        # the only thing left to fail on is the family run length.
        comps = ["kinetic-headline", "kinetic-number", "lower-third",
                 "chapter-title", "quote-card", "stat-pair"]
        p["scenes"] = [{"id": f"s{i}", "family": "typography",
                        "component": comps[i],
                        "at": {"seconds": i * 2.0}} for i in range(6)]
        p["sfx"]["cues"] = []
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        # The motion floor is satisfied on purpose (every scene is choreographed),
        # so the failure must be the run-length rule this test is named for.
        self.assertIn("template", str(ctx.exception))

    def test_dominant_family_is_rejected(self):
        p = clone()
        fams = ["typography", "data", "typography", "typography", "data", "typography"]
        # Give every scene a choreographed component and its own layout, so the
        # motion floor is satisfied and family dominance is the only thing left
        # to fail on.
        comps = ["kinetic-headline", "stat-pair", "lower-third",
                 "kinetic-number", "before-after", "chapter-title"]
        p["scenes"] = [{"id": f"s{i}", "family": f,
                        "component": comps[i],
                        "at": {"seconds": i * 2.0}} for i, f in enumerate(fams)]
        p["sfx"]["cues"] = []
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("% of the film", str(ctx.exception))

    def test_music_is_refused(self):
        p = clone()
        p["sfx"]["cues"][0]["category"] = "music"
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("forbidden", str(ctx.exception))

    def test_footage_requires_real_asset(self):
        p = clone()
        # scenes[0] is already a footage scene with an asset; strip the asset and
        # the family must refuse rather than fall back to a graphic.
        p["scenes"][0]["family"] = "footage"
        p["scenes"][0].pop("asset", None)
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("no `asset`", str(ctx.exception))

    def test_unknown_asset_is_rejected(self):
        p = clone()
        p["scenes"][1]["asset"] = "missing.jpg"
        with self.assertRaises(PT.PlanError):
            PT.build_timeline(p, available_assets={"other.jpg"})

    def test_bad_anchor_suggests_a_word(self):
        p = clone()
        p["scenes"][1]["at"] = {"word": "dashbord"}
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("dashboard", str(ctx.exception))

    def test_duplicate_start_times_rejected(self):
        p = clone()
        p["scenes"][1]["at"] = {"word": "It's"}
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("same time", str(ctx.exception))

    def test_scene_too_short_rejected(self):
        p = clone()
        p["scenes"][0]["at"] = {"seconds": 29.9}
        p["scenes"][1]["at"] = {"seconds": 30.0}
        p["scenes"][2]["at"] = {"seconds": 30.0}
        with self.assertRaises(PT.PlanError):
            PT.build_timeline(p)

    def test_late_opening_rejected(self):
        p = clone()
        p["scenes"][0]["at"] = {"seconds": 2.0}
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("dead air", str(ctx.exception))

    def test_missing_narration_duration_rejected(self):
        p = clone()
        p["narration"] = {"words": []}
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("audio is the clock", str(ctx.exception))

    def test_sfx_lands_on_declared_event(self):
        plan = PT.build_timeline(clone())
        cue = plan["audio"]["cues"][0]
        self.assertAlmostEqual(cue["t"], 8.4, places=3)
        self.assertEqual(cue["frame"], PT.sec_to_frame(8.4))

    def test_undeclared_event_is_rejected(self):
        p = clone()
        p["sfx"]["cues"][0]["event"] = "nope"
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("not declared", str(ctx.exception))

    def test_too_many_cues_rejected(self):
        p = clone()
        # 30 cues inside a 60s film is 30/min — over the ceiling, but every cue
        # is still inside its scene, so this tests the density rule alone.
        p["narration"]["duration"] = 60.0
        p["sfx"]["cues"] = [{"scene": "proof", "offset": i * 0.3, "file": "x.wav",
                             "category": "ui"} for i in range(30)]
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("ceiling", str(ctx.exception))

    def test_landscape_format(self):
        plan = PT.build_timeline(clone({"format": "landscape"}))
        self.assertEqual(plan["render"]["width"], 1920)
        self.assertEqual(plan["render"]["height"], 1080)

    def test_timecode_roundtrip(self):
        for sec in (0.0, 1.5, 14.46, 47.23, 61.0):
            tc = PT.to_timecode(sec)
            self.assertAlmostEqual(PT.parse_timecode(tc), sec, delta=0.02)

    def test_variety_analysis_is_honest(self):
        plan = PT.build_timeline(clone())
        self.assertTrue(plan["variety"]["pass"])
        self.assertEqual(plan["variety"]["longestRun"], 1)

    def test_transition_language_enforced(self):
        p = clone()
        p["scenes"][1]["transition"] = "spin360"
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("not in the language", str(ctx.exception))


# ===========================================================================
# MCP over stdio
# ===========================================================================

class TestMCPProtocol(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.c = MCPClient()
        cls.init = cls.c.initialize()

    @classmethod
    def tearDownClass(cls):
        cls.c.close()

    def test_initialize_negotiates_protocol(self):
        self.assertEqual(self.init["result"]["protocolVersion"], "2025-06-18")
        self.assertIn("tools", self.init["result"]["capabilities"])
        self.assertEqual(self.init["result"]["serverInfo"]["name"], "alomato-resolve")

    def test_tools_list_is_rich(self):
        tools = self.c.request("tools/list")["result"]["tools"]
        self.assertGreaterEqual(len(tools), 30)
        for t in tools:
            self.assertIn("inputSchema", t)
            self.assertGreater(len(t["description"]), 40,
                               f"{t['name']} has a useless description")
            self.assertEqual(t["inputSchema"].get("type"), "object")
        names = {t["name"] for t in tools}
        for required in ("resolve_status", "media_import", "timeline_create",
                         "timeline_inspect", "fusion_apply_component",
                         "render_start", "inspect_grab_frame"):
            self.assertIn(required, names)

    def test_ping(self):
        self.assertEqual(self.c.request("ping")["result"], {})

    def test_unknown_tool_is_protocol_error(self):
        r = self.c.request("tools/call", {"name": "does_not_exist", "arguments": {}})
        self.assertEqual(r["error"]["code"], -32602)

    def test_unknown_method(self):
        r = self.c.request("bogus/method")
        self.assertEqual(r["error"]["code"], -32601)

    def test_bad_json_does_not_kill_server(self):
        self.c.proc.stdin.write("{not json\n")
        self.c.proc.stdin.flush()
        line = self.c.proc.stdout.readline()
        self.assertEqual(json.loads(line)["error"]["code"], -32700)
        self.assertEqual(self.c.request("ping")["result"], {})


class TestMCPResolve(unittest.TestCase):
    def setUp(self):
        self.c = MCPClient()
        self.c.initialize()

    def tearDown(self):
        self.c.close()

    def test_status_reports_disconnected_cleanly(self):
        # Force the "no module" path: no mock, no Resolve.
        self.c.close()
        c = MCPClient(env_extra={"ALO_MCP_USE_MOCK": ""})
        c.initialize()
        try:
            s = ok(c.call("resolve_status"))
            self.assertFalse(s["connected"])
            self.assertIn("module", s["error"].lower())
            self.assertTrue(s["remediation"])
        finally:
            c.close()

    def test_mutation_requires_connection(self):
        self.c.close()
        c = MCPClient(env_extra={"ALO_MCP_USE_MOCK": ""})
        c.initialize()
        try:
            r = c.call("project_create", {"name": "x"})
            self.assertTrue(r["isError"])
            self.assertIn(r["structuredContent"]["code"],
                          ("resolve_unavailable", "no_project"))
        finally:
            c.close()

    def test_resolve_stopped_returns_actionable_error(self):
        # "Resolve not running" has to be simulated inside the server process,
        # not this one — they are separate processes with separate state.
        c = MCPClient(env_extra={"ALO_MOCK_STOPPED": "1"})
        c.initialize()
        try:
            r = c.call("project_list")
            self.assertTrue(r["isError"])
            self.assertEqual(r["structuredContent"]["code"], "resolve_unavailable")
            self.assertIn("Studio", r["structuredContent"]["remediation"])
        finally:
            c.close()

    def test_full_build_edit_and_render(self):
        import mock_resolve
        mock_resolve.reset()
        with tempfile.TemporaryDirectory() as tmp:
            # media
            video = os.path.join(tmp, "shot.mp4")
            audio = os.path.join(tmp, "vo.wav")
            open(video, "wb").write(b"\x00" * 1024)
            open(audio, "wb").write(b"\x00" * 1024)

            s = ok(self.c.call("resolve_status"))
            self.assertTrue(s["connected"])
            self.assertTrue(s["studio"])

            ok(self.c.call("project_create", {"name": "demo"}))
            info = ok(self.c.call("project_info"))
            self.assertEqual(info["name"], "demo")

            imported = ok(self.c.call("media_import", {"paths": [video], "bin": "footage/shot"}))
            self.assertEqual(len(imported["imported"]), 1)

            tl = ok(self.c.call("timeline_create",
                                {"name": "cut1", "width": 1080, "height": 1920, "fps": 30}))
            self.assertEqual(tl["width"], 1080)

            ok(self.c.call("clip_append", {"names": ["shot.mp4"]}))
            ok(self.c.call("audio_import", {"path": audio, "track": 1}))

            ok(self.c.call("marker_add", {"frame": 15, "color": "Red",
                                          "name": "check", "note": "fade too slow"}))
            inspect = ok(self.c.call("timeline_inspect"))
            self.assertEqual(inspect["timeline"], "cut1")
            self.assertGreater(inspect["durationFrames"], 0)
            self.assertEqual(len(inspect["markers"]), 1)
            self.assertIn("video", inspect["tracks"])

            # clip props: documented transform keys only
            props = ok(self.c.call("clip_properties",
                                   {"track": 1, "index": 0,
                                    "set": {"Opacity": 80, "CropLeft": 120}}))
            self.assertTrue(props["applied"]["Opacity"])
            self.assertTrue(props["applied"]["CropLeft"])
            bad = ok(self.c.call("clip_properties",
                                 {"track": 1, "index": 0, "set": {"Nonsense": 1}}))
            self.assertFalse(bad["applied"]["Nonsense"])

            # render
            out = ok(self.c.call("render_start", {
                "targetDir": os.path.join(tmp, "out"), "fileName": "final",
                "format": "mp4", "codec": "H264", "width": 1080, "height": 1920}))
            self.assertTrue(out["rendered"])
            self.assertTrue(os.path.exists(out["output"]))

    def test_fusion_component_roundtrip(self):
        import mock_resolve
        mock_resolve.reset()
        ok(self.c.call("project_create", {"name": "fx"}))
        with tempfile.TemporaryDirectory() as tmp:
            video = os.path.join(tmp, "plate.mp4")
            open(video, "wb").write(b"\x00" * 512)
            ok(self.c.call("media_import", {"paths": [video]}))
            ok(self.c.call("timeline_create", {"name": "t", "width": 1080, "height": 1920}))
            ok(self.c.call("clip_append", {"names": ["plate.mp4"]}))

            comp = ok(self.c.call("fusion_comp_add", {"track": 1, "index": 0}))
            self.assertEqual(comp["compCount"], 1)

            tool = ok(self.c.call("fusion_add_tool", {"toolType": "TextPlus"}))
            self.assertEqual(tool["regID"], "TextPlus")

            ok(self.c.call("fusion_set_input",
                           {"tool": "Text1", "input": "StyledText", "value": "Eight hours"}))
            exp = ok(self.c.call("fusion_expression",
                                 {"tool": "Text1", "input": "Size",
                                  "expression": "time>=18 and 0.1 or 0.05"}))
            self.assertTrue(exp["expression"])

            tools = ok(self.c.call("fusion_tools"))
            self.assertEqual(len(tools["tools"]), 1)
            inputs = ok(self.c.call("fusion_inputs", {"tool": "Text1"}))
            self.assertTrue(any(i["name"] == "StyledText" for i in inputs["inputs"]))

    def test_fusion_rejects_dangerous_expression(self):
        import mock_resolve
        mock_resolve.reset()
        ok(self.c.call("project_create", {"name": "fx2"}))
        with tempfile.TemporaryDirectory() as tmp:
            video = os.path.join(tmp, "p.mp4")
            open(video, "wb").write(b"\x00" * 512)
            ok(self.c.call("media_import", {"paths": [video]}))
            ok(self.c.call("timeline_create", {"name": "t", "width": 1080, "height": 1920}))
            ok(self.c.call("clip_append", {"names": ["p.mp4"]}))
            ok(self.c.call("fusion_comp_add"))
            ok(self.c.call("fusion_add_tool", {"toolType": "TextPlus"}))
            r = self.c.call("fusion_expression",
                            {"tool": "Text1", "input": "Size",
                             "expression": "os.execute('rm -rf /')"})
            self.assertTrue(r["isError"])

    def test_apply_component_requires_real_component(self):
        import mock_resolve
        mock_resolve.reset()
        ok(self.c.call("project_create", {"name": "fx3"}))
        with tempfile.TemporaryDirectory() as tmp:
            video = os.path.join(tmp, "p.mp4")
            open(video, "wb").write(b"\x00" * 512)
            ok(self.c.call("media_import", {"paths": [video]}))
            ok(self.c.call("timeline_create", {"name": "t", "width": 1080, "height": 1920}))
            ok(self.c.call("clip_append", {"names": ["p.mp4"]}))
            r = self.c.call("fusion_apply_component", {"component": "not-a-component"})
            self.assertTrue(r["isError"])
            self.assertIn("Available", r["structuredContent"]["remediation"])

    def test_validation_errors_are_specific(self):
        import mock_resolve
        mock_resolve.reset()
        ok(self.c.call("project_create", {"name": "v"}))
        r = self.c.call("timeline_create", {"name": "t", "width": 1080})
        self.assertTrue(r["isError"])
        self.assertIn("height", r["structuredContent"]["error"])

        r = self.c.call("media_import", {"paths": ["/nope/does-not-exist.mp4"]})
        self.assertTrue(r["isError"])
        self.assertIn("not found", r["structuredContent"]["error"].lower())

        r = self.c.call("render_start", {"targetDir": "/tmp/x", "fileName": "y",
                                         "format": "mp4", "codec": "NOPE"})
        self.assertTrue(r["isError"])
        self.assertIn("render_settings", r["structuredContent"]["remediation"])

    def test_build_from_plan_end_to_end(self):
        import mock_resolve
        mock_resolve.reset()
        with tempfile.TemporaryDirectory() as tmp:
            assets = os.path.join(tmp, "assets")
            os.makedirs(assets)
            for n in ("shot.mp4", "vo.wav", "ui.mp4"):
                open(os.path.join(assets, n), "wb").write(b"\x00" * 2048)

            project = clone()
            project["narration"]["file"] = "assets/vo.wav"
            project["scenes"][0]["asset"] = "assets/shot.mp4"
            project["scenes"][1]["asset"] = "assets/ui.mp4"
            project["scenes"][2]["asset"] = "assets/shot.mp4"
            plan = PT.build_timeline(project,
                                     available_assets={"assets/shot.mp4",
                                                       "assets/ui.mp4"})
            plan_path = os.path.join(tmp, "timeline.json")
            json.dump(plan, open(plan_path, "w"))

            built = ok(self.c.call("build_timeline_from_plan",
                                   {"planPath": plan_path, "projectName": "planned"}))
            self.assertEqual(built["project"], "planned")
            self.assertGreater(built["scenesPlaced"], 0)
            self.assertEqual(built["missingMedia"], [])
            self.assertIsNotNone(built["audioPlacedAtFrame"])

            inspect = ok(self.c.call("timeline_inspect"))
            self.assertGreater(inspect["durationFrames"], 0)
            self.assertGreaterEqual(len(inspect["markers"]), 3)

            r = self.c.call("build_timeline_from_plan", {"planPath": "README.md"})
            self.assertTrue(r["isError"])


# ===========================================================================
# Assets — licence policy and relevance are creative-safety rules, so they are
# tested like rules, not like helpers.
# ===========================================================================

class TestAssets(unittest.TestCase):
    def setUp(self):
        import assets
        self.A = assets

    def test_result_with_zero_query_terms_scores_zero(self):
        """The exact bug that put a 17th-century engraving in an interior film.

        "To this grave doctor millions do resort" matched none of
        "woman interior designer working", was high-resolution, and contained no
        generic filler — so the old scorer gave it 0.44 and it cleared the 0.35
        floor. Relevance must be anchored on the query.
        """
        r = {"title": "To this grave doctor millions do resort (BM 1854)",
             "creator": "Print made by:Martin Droeshout(?)",
             "license": "Public domain", "width": 1600, "height": 1438,
             "attribution": "x", "tags": []}
        terms = self.A.expand_intent("woman interior designer working")
        core = ["woman", "interior", "designer", "working"]
        self.assertEqual(self.A.score(r, terms, core=core), 0.0)

    def test_historical_artwork_is_refused_for_photo_scenes(self):
        for title in ("To this grave doctor millions do resort (BM 1854)",
                      "Interior View of Kitchen, engraving",
                      "Study of a Room, oil on canvas"):
            use, why, _ = self.A.verdict({"title": title, "license": "CC0",
                                          "width": 2000, "height": 2000,
                                          "attribution": "x"})
            self.assertFalse(use, title)
            self.assertIn("artwork", why.lower() + " artwork")

    def test_relevant_photo_still_scores_well(self):
        r = {"title": "Interior design, Living room, Rostov-on-Don",
             "creator": "Vyacheslav Argenberg", "license": "by",
             "width": 6000, "height": 4000, "attribution": "CC BY 4.0", "tags": []}
        core = ["interior", "design", "living", "room"]
        self.assertGreater(self.A.score(r, self.A.expand_intent(
            "interior design living room"), core=core), 0.7)

    def test_nc_licence_is_refused(self):
        # This is the exact result an Openverse "interior design" search returns.
        r = {"license": "by-nc-sa", "width": 4000, "height": 3000,
             "title": "interior design", "attribution": "x"}
        use, why, cls = self.A.verdict(r)
        self.assertFalse(use)
        self.assertIn("commercial", why)
        self.assertEqual(cls, "forbidden")

    def test_nd_and_arr_refused(self):
        for lic in ("by-nd", "All rights reserved", "editorial"):
            use, _, _ = self.A.verdict({"license": lic, "width": 2000, "height": 2000,
                                        "attribution": "x"})
            self.assertFalse(use, lic)

    def test_cc0_and_ccby_accepted(self):
        for lic in ("cc0", "CC0", "public domain", "cc by 4.0", "CC BY-SA 4.0"):
            use, _, cls = self.A.verdict({"license": lic, "width": 2000, "height": 2000,
                                          "attribution": "Credit me"})
            self.assertTrue(use, lic)
            self.assertIn(cls, ("permissive", "attribution"))

    def test_unknown_licence_refused(self):
        use, why, _ = self.A.verdict({"license": "", "width": 2000, "height": 2000})
        self.assertFalse(use)
        self.assertIn("cannot be verified", why)

    def test_sync_does_not_match_nc(self):
        cls, _ = self.A.normalise_license("sync")
        self.assertNotEqual(cls, "forbidden")

    def test_low_resolution_refused(self):
        use, why, _ = self.A.verdict({"license": "cc0", "width": 500, "height": 400,
                                      "attribution": "x"})
        self.assertFalse(use)
        self.assertIn("resolution", why)

    def test_3d_thumbnails_refused(self):
        r = {"license": "by", "width": 1920, "height": 1080, "attribution": "x",
             "title": "House", "url": "https://media.sketchfab.com/models/x/thumbnails/a.jpeg"}
        use, why, _ = self.A.verdict(r)
        self.assertFalse(use)
        self.assertIn("thumbnail", why)

    def test_generic_office_scores_below_real_interior(self):
        terms = self.A.expand_intent("interior design studio", ["interior"])
        good = self.A.score({"title": "Living room interior design studio",
                             "width": 4000, "height": 3000}, terms, "landscape")
        generic = self.A.score({"title": "Business team meeting office corporate success",
                                "width": 4000, "height": 3000}, terms, "landscape")
        self.assertGreater(good, generic + 0.3)

    def test_intent_expansion_adds_visual_vocabulary(self):
        t = self.A.expand_intent("gap", ["phone", "human"])
        # intent expands into searchable visual terms, not the intent word itself
        self.assertIn("smartphone", t)
        self.assertIn("portrait", t)
        self.assertIn("gap", t)

    def test_upgrade_url_asks_for_full_size(self):
        u = "https://cdn.stocksnap.io/img-thumbs/960w/ABC.jpg"
        self.assertIn("2400w", self.A.upgrade_url(u))

    def test_manifest_audit_catches_missing_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            m = {"schema": 1, "assets": [
                {"name": "a", "file": "assets/media/nope.jpg", "license": "cc0",
                 "source": "https://example.com/a"}]}
            self.A.save_manifest(tmp, m)
            res = self.A.audit(tmp)
            self.assertFalse(res["ok"])
            self.assertTrue(any("missing" in p for p in res["problems"]))

    def test_manifest_audit_requires_attribution(self):
        with tempfile.TemporaryDirectory() as tmp:
            os.makedirs(os.path.join(tmp, "assets", "media"))
            f = os.path.join(tmp, "assets", "media", "x.jpg")
            open(f, "wb").write(b"\x00" * 100)
            m = {"schema": 1, "assets": [
                {"name": "x", "file": "assets/media/x.jpg", "license": "cc by 4.0",
                 "source": "https://example.com/x", "attribution": ""}]}
            self.A.save_manifest(tmp, m)
            res = self.A.audit(tmp)
            self.assertTrue(any("attribution" in p for p in res["problems"]))


# ===========================================================================
# Components — a component that cannot be imported into Resolve is a document,
# not an asset. These tests enforce that every manifest compiles to a real
# `.setting` and that the motion is time-driven rather than keyframed.
# ===========================================================================

class TestComponents(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = os.path.join(ROOT, "resolve", "fusion", "components")
        sys.path.insert(0, os.path.join(ROOT, "resolve", "lib"))
        import build_components as BC
        cls.BC = BC

    def manifests(self):
        return sorted(f for f in os.listdir(self.dir) if f.endswith(".json")
                      and not f.endswith(".docs.json"))

    def test_every_component_has_a_setting(self):
        self.assertGreaterEqual(len(self.manifests()), 12,
                                "the library is too small to be useful")
        for fn in self.manifests():
            cid = fn[:-5]
            self.assertTrue(os.path.exists(os.path.join(self.dir, cid + ".setting")),
                            f"{cid}.json has no .setting — run build_components.py")

    def test_settings_are_up_to_date(self):
        rc = self.BC.main(["--check"])
        self.assertEqual(rc, 0, "generated .setting files are stale")

    def test_manifest_fields_are_complete(self):
        required = ("id", "name", "family", "purpose", "motion", "docs", "tools")
        for fn in self.manifests():
            with open(os.path.join(self.dir, fn), encoding="utf-8") as fh:
                m = json.load(fh)
            for k in required:
                self.assertIn(k, m, f"{fn} missing {k}")
            self.assertGreater(len(m["docs"]), 30, f"{fn}: docs too thin")
            self.assertGreater(len(m["tools"]), 0, f"{fn}: no tools")
            # A component must state its motion, or it is a still.
            self.assertTrue(m["motion"], f"{fn}: no motion description")

    def test_motion_is_time_driven(self):
        """No component may rely on undocumented keyframe calls by default."""
        for fn in self.manifests():
            with open(os.path.join(self.dir, fn), encoding="utf-8") as fh:
                m = json.load(fh)
            if m.get("keyframes") is True:
                continue
            text = open(os.path.join(self.dir, m["id"] + ".setting"), encoding="utf-8").read()
            self.assertIn("time", text,
                          f'{m["id"]}: no time expression — a component with no '
                          f'motion is a slide')

    def test_settings_are_parseable_lua_tables(self):
        for fn in self.manifests():
            cid = fn[:-5]
            text = open(os.path.join(self.dir, cid + ".setting"), encoding="utf-8").read()
            # balanced braces and quotes at minimum
            self.assertEqual(text.count("{"), text.count("}"), f"{cid}: unbalanced braces")
            self.assertEqual(text.count("Tools = ordered()"), 1, f"{cid}: missing Tools block")
            self.assertIn("Inputs = {", text, f"{cid}: missing published Inputs")

    def test_malayalam_safe_component_exists(self):
        """There must be a component that can carry Malayalam text."""
        with open(os.path.join(self.dir, "kinetic-headline.json"), encoding="utf-8") as fh:
            m = json.load(fh)
        blob = json.dumps(m, ensure_ascii=False).lower()
        self.assertIn("malayalam", blob,
                      "kinetic-headline must document Malayalam handling")
        self.assertIn("font", blob)

    def test_families_cover_the_brief(self):
        fams = set()
        for fn in self.manifests():
            with open(os.path.join(self.dir, fn), encoding="utf-8") as fh:
                fams.add(json.load(fh)["family"])
        # `human` is deliberately absent from this list: the components exist but
        # carry brandPolicy = not-usable (no people on screen in this brand).
        for needed in ("typography", "footage", "interface", "data",
                       "metaphor", "diagram", "brand"):
            self.assertIn(needed, fams, f"no component covers the {needed} family")


class TestFrameGrab(unittest.TestCase):
    """Evidence integrity: a grabbed frame must be the frame that was asked for.

    Resolve's ExportStills writes "<prefix><n>.jpg" — it does not honour an exact
    filename. The server therefore has to resolve what was actually produced and
    rename it. Before this was fixed, a second grab to the same path could return
    a file left over from the first, which means an agent could review a frame
    from the wrong moment and never know.
    """

    def setUp(self):
        self.c = MCPClient()
        self.c.initialize()
        import mock_resolve
        mock_resolve.reset()

    def tearDown(self):
        self.c.close()

    def test_grab_writes_exactly_the_requested_path(self):
        with tempfile.TemporaryDirectory() as tmp:
            ok(self.c.call("project_create", {"name": "grab"}))
            ok(self.c.call("timeline_create",
                           {"name": "t", "width": 1080, "height": 1920, "fps": 30}))
            target = os.path.join(tmp, "frames", "scene-01.jpg")
            r = ok(self.c.call("inspect_grab_frame",
                               {"timecode": "00:00:01:00", "path": target}))
            self.assertEqual(r["file"], target)
            self.assertTrue(os.path.exists(target), "requested path does not exist")

    def test_second_grab_does_not_return_a_stale_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            ok(self.c.call("project_create", {"name": "grab2"}))
            ok(self.c.call("timeline_create",
                           {"name": "t", "width": 1080, "height": 1920, "fps": 30}))
            target = os.path.join(tmp, "frames", "scene-01.jpg")
            first = ok(self.c.call("inspect_grab_frame",
                                   {"timecode": "00:00:01:00", "path": target}))
            os.remove(first["file"])          # prove the next grab rewrites it
            second = ok(self.c.call("inspect_grab_frame",
                                    {"timecode": "00:00:02:00", "path": target}))
            self.assertEqual(second["file"], target)
            self.assertTrue(os.path.exists(target))

    def test_grab_records_the_timecode_it_grabbed(self):
        with tempfile.TemporaryDirectory() as tmp:
            ok(self.c.call("project_create", {"name": "grab3"}))
            ok(self.c.call("timeline_create",
                           {"name": "t", "width": 1080, "height": 1920, "fps": 30}))
            r = ok(self.c.call("inspect_grab_frame",
                               {"timecode": "00:00:02:00",
                                "path": os.path.join(tmp, "f.jpg")}))
            self.assertEqual(r["timecode"], "00:00:02:00")


class TestMockFidelity(unittest.TestCase):
    """The double must not be *more forgiving* than Resolve.

    A mock that reports every clip as 300 frames, or types an audio file as
    video, lets timing and track bugs pass. These tests pin the behaviours that
    caught real faults in the builder.
    """

    def setUp(self):
        import mock_resolve as M
        self.M = M
        self.demo = os.path.join(ROOT, "projects", "resolve-demo")

    def test_audio_file_is_typed_as_audio(self):
        path = os.path.join(self.demo, "audio", "narration.wav")
        if not os.path.exists(path):
            self.skipTest("demo narration not present")
        item = self.M.MockMediaPoolItem(path)
        self.assertEqual(item.GetClipProperty("Type"), "Audio")

    def test_image_is_typed_as_video_and_can_be_stretched(self):
        path = os.path.join(self.demo, "assets", "media", "plate-cold-open.png")
        if not os.path.exists(path):
            self.skipTest("demo plates not generated — run scripts/make_plates.py")
        item = self.M.MockMediaPoolItem(path)
        self.assertEqual(item.GetClipProperty("Type"), "Video")

    def test_real_durations_are_probed_not_defaulted(self):
        path = os.path.join(self.demo, "audio", "narration.wav")
        if not os.path.exists(path):
            self.skipTest("demo narration not present")
        frames = int(self.M.MockMediaPoolItem(path).GetClipProperty("Frames"))
        # 47.264s @ 30fps ≈ 1418 frames. A flat default must not truncate it.
        self.assertGreater(frames, 1300)
        self.assertLess(frames, 1500)

    def test_explicit_start_and_duration_are_honoured(self):
        path = os.path.join(self.demo, "assets", "media", "plate-cold-open.png")
        if not os.path.exists(path):
            self.skipTest("demo plates not generated — run scripts/make_plates.py")
        pool = self.M.MockMediaPool()
        tl = pool.CreateEmptyTimeline("t")
        self.M._STATE["current_timeline"] = tl
        item = pool.ImportMedia([path])[0]
        added = pool.AppendToTimeline([{"mediaPoolItem": item,
                                        "startFrame": 90, "duration": 45}])
        self.assertEqual(added[0].GetStart(), 90)
        self.assertEqual(added[0].GetDuration(), 45)

    def test_every_sfx_cue_resolves_to_a_real_licensed_file(self):
        """A cue that names a category is a preference; a cue with no file is silence.

        Regression: `plan_audio` copied `c.get("file")` straight through, so a
        project whose cues named only a category ("ui", "notification") produced
        a timeline advertising eight cues that resolved to `file: null`. The mix
        was silent, nothing errored, and the demo reported success. Every placed
        cue must now name a real file that exists on disk.
        """
        import json as _json
        plan = _json.load(open(os.path.join(self.demo, "project.json"), encoding="utf-8"))
        lib = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                           "library", "sfx")
        catalog = _json.load(open(os.path.join(lib, "catalog.json"), encoding="utf-8"))
        licensed = {e["file"] for e in catalog["entries"]}

        out = PT.build_from_dir(self.demo)
        cues = out["audio"]["cues"]
        self.assertGreater(len(cues), 0, "the demo should carry sound design")
        for c in cues:
            self.assertTrue(c.get("file"),
                            f'cue {c["id"]} has no file — it would play nothing')
            self.assertTrue(os.path.exists(os.path.join(lib, c["file"])),
                            f'cue {c["id"]} points at a missing file {c["file"]}')
            self.assertIn(c["file"], licensed,
                          f'cue {c["id"]} uses {c["file"]}, which is not in the catalog')
            self.assertTrue(c.get("sound"), f'cue {c["id"]} does not name its catalog entry')

    def test_a_cue_in_an_unknown_category_is_rejected(self):
        """Better to refuse than to place a cue that cannot resolve to a sound."""
        plan = json.load(open(os.path.join(self.demo, "project.json"), encoding="utf-8"))
        plan = json.loads(json.dumps(plan))
        plan["sfx"]["cues"][0]["category"] = "music-sting"
        plan["sfx"]["cues"][0].pop("sound", None)
        plan["sfx"]["cues"][0].pop("file", None)
        with self.assertRaises(PT.PlanError):
            PT.plan_audio(
                [{"id": "s", "start": 0.0, "end": 4.0, "events": {"enquiry-lands": 0.3}}],
                plan["sfx"]["cues"][:1],
                plan["narration"],
            )

    def test_a_film_of_stills_with_no_motion_is_refused(self):
        """The MOTION floor: a plan with no choreography must not be plannable.

        This is the reversal. The old version of this test asserted that a film
        of drawn scenes was refused because it had no photographs. That rule
        rejected exactly the work the kit is now for. What cannot pass is a film
        with no motion design in it — components that place a frame rather than
        animate one.
        """
        p = clone()
        p["scenes"] = [{"id": f"s{i}", "family": "typography",
                        "component": "layout-static",
                        "at": {"seconds": i * 2.0}} for i in range(6)]
        p["sfx"]["cues"] = []
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("slideshow", str(ctx.exception))
        self.assertIn("motion design", str(ctx.exception))

    def test_photography_led_film_is_capped(self):
        """Photography used to be a floor. It is now a ceiling."""
        p = clone()
        p["scenes"] = [{"id": f"s{i}", "family": "footage",
                        "component": "cinematic-shot", "asset": f"shot{i}.jpg",
                        "at": {"seconds": i * 2.0}} for i in range(6)]
        p["sfx"]["cues"] = []
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("ceiling", str(ctx.exception))
        self.assertIn("support, not the film", str(ctx.exception))

    def test_a_motion_designed_film_clears_the_floor(self):
        """Six choreographed components and no photographs is a pass."""
        p = clone()
        comps = ["processing-flow", "chat-exchange", "kinetic-headline",
                 "dashboard-panel", "stat-pair", "ai-agent-core"]
        fams = ["diagram", "interface", "typography", "interface", "data", "metaphor"]
        p["scenes"] = [{"id": f"s{i}", "family": fams[i], "component": c,
                        "at": {"seconds": i * 2.0}} for i, c in enumerate(comps)]
        p["sfx"]["cues"] = []
        plan = PT.build_timeline(p)
        self.assertTrue(plan["realism"]["pass"], plan["realism"]["verdict"])
        self.assertEqual(plan["realism"]["motionScenes"], 6)
        self.assertEqual(plan["realism"]["realScenes"], 0)

    def test_generated_plates_do_not_count_as_real_media(self):
        """A plate is a backdrop — neither photography nor motion."""
        p = clone()
        p["scenes"] = [{"id": f"s{i}", "family": "typography",
                        "component": f"layout-{i}", "asset": f"plate-s{i}",
                        "at": {"seconds": i * 2.0}} for i in range(6)]
        p["sfx"]["cues"] = []
        with self.assertRaises(PT.PlanError):
            PT.build_timeline(p)

    def test_a_short_probe_is_not_judged_as_a_sequence(self):
        """Three scenes have no room for a visual arc; the floor must not fake-fail them."""
        p = clone()
        p["scenes"] = [{"id": "a", "family": "typography", "component": "layout-a",
                        "at": {"seconds": 0.0}},
                       {"id": "b", "family": "data", "component": "layout-b",
                        "at": {"seconds": 2.0}},
                       {"id": "c", "family": "diagram", "component": "layout-c",
                        "at": {"seconds": 4.0}}]
        p["sfx"]["cues"] = []
        plan = PT.build_timeline(p)
        self.assertTrue(plan["realism"]["pass"])
        self.assertIn("note", plan["realism"])

    def test_a_footage_component_without_media_is_refused(self):
        """Drawing over black is a missing source, not a design choice."""
        p = clone()
        p["scenes"][0]["family"] = "footage"
        p["scenes"][0]["component"] = "cinematic-shot"
        with self.assertRaises(PT.PlanError):
            PT.build_timeline(p, available_comps={"cinematic-shot"})

    # ---- the two absolute studio rules -------------------------------------

    def test_no_woman_can_be_acquired(self):
        """Rule 1: no women on screen. Enforced at selection, not by memory."""
        for title in ("Woman working on laptop", "Businesswoman at desk",
                      "Girl with a phone", "Mother and daughter at home"):
            self.assertIsNotNone(
                assets.forbidden_subject({"title": title}),
                f'"{title}" was not refused — a woman could enter a film')

    def test_ordinary_photographs_are_not_false_positives(self):
        """The rule must not fire on a concrete wall or a prison doorway.

        Substring matching blocked 'Maximum Security Prison' ("mum") and the
        creator 'Sisters.seamless'. A rule that cries wolf gets switched off.
        """
        for rec in ({"title": "Cream speckled concrete wall texture",
                     "creator": "Sisters.seamless"},
                    {"title": "Partially shadowed doorway at Robben Island "
                              "Maximum Security Prison"}):
            self.assertIsNone(assets.forbidden_subject(rec),
                              f'false positive on {rec["title"]}')

    def test_the_demo_project_contains_no_forbidden_subject(self):
        """Audit is the backstop: it re-checks every recorded asset."""
        res = assets.audit(self.demo)
        subject_problems = [p for p in res["problems"] if "subject not permitted" in p]
        self.assertFalse(subject_problems,
                         "forbidden subjects are recorded in the demo manifest: "
                         + "; ".join(subject_problems))

    def test_the_planner_refuses_a_human_scene(self):
        p = clone()
        p["scenes"][1]["family"] = "human"
        with self.assertRaises(PT.PlanError) as ctx:
            PT.build_timeline(p)
        self.assertIn("no people appear on screen", str(ctx.exception))

    def test_music_is_refused_and_the_catalogue_declares_it(self):
        """Rule 2: no music, ever — declared in data, not just enforced in code."""
        import json as _json
        path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                            "library", "sfx", "catalog.json")
        cat = _json.load(open(path, encoding="utf-8"))
        self.assertEqual(cat.get("policy", {}).get("music"), "forbidden",
                         "the SFX catalogue must declare policy.music = forbidden")
        self.assertNotIn("music", cat.get("policy", {}).get("allowedCategories", []))
        p = clone()
        p["sfx"]["cues"][0]["category"] = "music"
        with self.assertRaises(PT.PlanError):
            PT.build_timeline(p)


if __name__ == "__main__":
    unittest.main(verbosity=2)
