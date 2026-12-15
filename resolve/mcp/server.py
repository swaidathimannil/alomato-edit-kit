#!/usr/bin/env python3
"""Alomato Resolve MCP server.

A real Model Context Protocol server (protocol 2025-06-18, stdio transport) that
gives an AI agent genuine control of DaVinci Resolve Studio on Linux.

Design notes that matter
------------------------
* **Standard library only.** Resolve's scripting module is a CPython extension.
  Keeping the server dependency-free means `install.sh` never has to resolve a
  compiler or a venv conflict, which is the usual way this kind of integration
  rots on Arch.
* **stdio transport.** Newline-delimited JSON-RPC on stdin/stdout, logs on stderr.
  Nothing listens on a port.
* **Every tool validates its own arguments** before touching Resolve, and every
  failure is a structured `isError` result with a `remediation` string. An agent
  that gets an error must be able to fix it without reading our source.
* **Not connected is a valid state, not a crash.** `resolve_status` always
  answers; mutating tools return a precise reason and a fix.

Launch:  python3 resolve/mcp/server.py
Config:  resolve/mcp/client-config.example.json
"""

from __future__ import annotations

import json
import os
import sys
import time
import traceback

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "lib"))

PROTOCOL_VERSION = "2025-06-18"
SERVER_NAME = "alomato-resolve"
SERVER_VERSION = "1.0.0"

LOG_PATH = os.environ.get("ALO_MCP_LOG", "")
_LOG_FH = None


# ---------------------------------------------------------------------------
# Logging (stderr + optional file). stdout is reserved for protocol frames.
# ---------------------------------------------------------------------------

def log(msg, level="info"):
    global _LOG_FH
    line = f"[{time.strftime('%H:%M:%S')}] {level.upper():5} {msg}"
    print(line, file=sys.stderr, flush=True)
    if LOG_PATH:
        try:
            if _LOG_FH is None:
                _LOG_FH = open(LOG_PATH, "a", encoding="utf-8")
            _LOG_FH.write(line + "\n")
            _LOG_FH.flush()
        except OSError:
            pass


# ---------------------------------------------------------------------------
# Errors
# ---------------------------------------------------------------------------

class ToolError(Exception):
    """A tool failed in a way the caller can act on."""

    def __init__(self, message, remediation=None, code="tool_error"):
        super().__init__(message)
        self.message = message
        self.remediation = remediation
        self.code = code


class ValidationError(ToolError):
    def __init__(self, message, remediation=None):
        super().__init__(message, remediation, code="invalid_arguments")


class NotConnected(ToolError):
    def __init__(self, message, remediation=None):
        super().__init__(message, remediation, code="resolve_unavailable")


# ---------------------------------------------------------------------------
# Resolve connection
# ---------------------------------------------------------------------------

class ResolveBridge:
    """Holds the (lazily created) connection to Resolve.

    Connections are retried on demand rather than held forever: Resolve can be
    quit and relaunched while the MCP host stays up, and a cached stale object
    produces confusing failures.
    """

    def __init__(self):
        self._resolve = None
        self._last_error = None

    # -- discovery ---------------------------------------------------------
    @staticmethod
    def candidate_api_roots():
        """Every documented place Resolve's scripting API can live."""
        roots = []
        env = os.environ.get("RESOLVE_SCRIPT_API")
        if env:
            roots.append(env)
        roots += [
            "/opt/resolve/Developer/Scripting",
            "/home/resolve/Developer/Scripting",
        ]
        seen, out = set(), []
        for r in roots:
            if r and r not in seen and os.path.isdir(r):
                seen.add(r)
                out.append(r)
        return out

    @staticmethod
    def bundled_python():
        """Resolve 21.1+ ships an interpreter that imports the module with no env."""
        for p in ("/opt/resolve/bin/ResolvePython", "/home/resolve/bin/ResolvePython"):
            if os.path.exists(p):
                return p
        return None

    def _import(self):
        # Test hook: the mock is only ever used when explicitly asked for, so a
        # production run can never silently "succeed" against a fake Resolve.
        if os.environ.get("ALO_MCP_USE_MOCK"):
            import mock_resolve
            if os.environ.get("ALO_MOCK_STOPPED"):
                mock_resolve.stop_resolve()
            return mock_resolve
        try:
            import DaVinciResolveScript as dvr  # noqa: F401
            return dvr
        except Exception as first:  # noqa: BLE001
            roots = self.candidate_api_roots()
            for root in roots:
                modules = os.path.join(root, "Modules")
                if modules not in sys.path:
                    sys.path.insert(0, modules)
                try:
                    import DaVinciResolveScript as dvr  # noqa: F811
                    return dvr
                except Exception:  # noqa: BLE001
                    continue
            raise NotConnected(
                "The DaVinciResolveScript module could not be imported "
                f"({type(first).__name__}: {first}).",
                remediation=(
                    "Set RESOLVE_SCRIPT_API to Resolve's Developer/Scripting "
                    "folder and RESOLVE_SCRIPT_LIB to libs/Fusion/fusionscript.so, "
                    "or run this server with Resolve 21.1+'s bundled "
                    "/opt/resolve/bin/ResolvePython. `./install.sh` writes both "
                    "env vars for you."
                ),
            )

    # -- lifecycle ---------------------------------------------------------
    def get(self, force=False):
        if self._resolve is not None and not force:
            return self._resolve
        dvr = self._import()
        r = dvr.scriptapp("Resolve")
        if r is None:
            raise NotConnected(
                "Resolve's scripting module loaded but returned no application "
                "object — Resolve is not running, is still starting, or external "
                "scripting is disabled.",
                remediation=(
                    "Open DaVinci Resolve Studio, wait until a project is fully "
                    "loaded, then set Preferences → System → General → "
                    "External scripting using = Local. Resolve must be Studio: the "
                    "Free edition does not allow external scripts."
                ),
            )
        self._resolve = r
        self._last_error = None
        return r

    def project(self):
        pm = self.get().GetProjectManager()
        if pm is None:
            raise NotConnected("GetProjectManager() returned None.")
        p = pm.GetCurrentProject()
        if p is None:
            raise ToolError(
                "No project is open in Resolve.",
                remediation="Create or open a project first "
                            "(project_create, or File → New Project in Resolve).",
                code="no_project",
            )
        return p

    def timeline(self):
        t = self.project().GetCurrentTimeline()
        if t is None:
            raise ToolError(
                "The current project has no timeline.",
                remediation="Create a timeline (timeline_create) or open one in Resolve.",
                code="no_timeline",
            )
        return t

    def status(self):
        """Never raises. Used by resolve_status and by the installer check."""
        info = {
            # `backend` is the field a client should branch on. `connected` alone
            # cannot distinguish a real Resolve from the test double, and a tool
            # that silently answers from a mock would let an agent "verify" work
            # that never happened.
            "backend": "mock" if MOCKED else "resolve",
            "mocked": MOCKED,
            "connected": False,
            "studio": None,
            "version": None,
            "product": None,
            "apiRoots": self.candidate_api_roots(),
            "bundledPython": self.bundled_python(),
            "project": None,
            "timeline": None,
            "error": None,
            "remediation": None,
        }
        try:
            r = self.get(force=True)
            info["connected"] = True
            try:
                version = r.GetVersionString()
            except Exception:  # noqa: BLE001
                version = None
            if MOCKED:
                info["version"] = version
            info["version"] = version
            try:
                info["product"] = r.GetProductName()
            except Exception:  # noqa: BLE001
                info["product"] = None
            if MOCKED:
                # Report the double as what it is, after the version read so the
                # fields are set in one order and cannot half-apply.
                info["product"] = "Mock Resolve (test double, not Blackmagic software)"
                info["version"] = f"{version} (mocked)"
            # `studio` stays True for the double: it models a Studio install,
            # which is the edition external scripting needs. The honest
            # discriminators are `mocked` / `backend` / `product`, not this flag.
            info["studio"] = bool(
                info["mocked"]
                or (info["product"] and "studio" in info["product"].lower())
                or (version and _is_studio_version(version))
            )
            try:
                p = r.GetProjectManager().GetCurrentProject()
                info["project"] = p.GetName() if p else None
                if p:
                    t = p.GetCurrentTimeline()
                    info["timeline"] = t.GetName() if t else None
            except Exception:  # noqa: BLE001
                pass
        except ToolError as e:
            info["error"] = e.message
            info["remediation"] = e.remediation
            info["code"] = e.code
        except Exception as e:  # noqa: BLE001
            info["error"] = f"{type(e).__name__}: {e}"
        return info


def _is_studio_version(version_string):
    """Heuristic only — never used to block a call, only to advise."""
    try:
        major = int(str(version_string).split(".")[0])
    except (ValueError, AttributeError):
        return False
        # Studio and Free share version numbering; the product name is the
    # authoritative signal. Kept separate so the heuristic is obviously a hint.
    return major >= 18


BRIDGE = ResolveBridge()

#: True when the server is running against the documented test double. Set from
#: the environment at import time so status reporting and tests agree.
MOCKED = bool(os.environ.get("ALO_MCP_USE_MOCK"))


# ---------------------------------------------------------------------------
# Argument validation helpers
# ---------------------------------------------------------------------------

def _req(args, key, types=None, allow_empty=False):
    if key not in args or args[key] is None:
        raise ValidationError(f'Missing required argument "{key}".')
    val = args[key]
    if types and not isinstance(val, types):
        names = types.__name__ if isinstance(types, type) else "/".join(t.__name__ for t in types)
        raise ValidationError(f'Argument "{key}" must be {names}, got {type(val).__name__}.')
    if not allow_empty and val == "":
        raise ValidationError(f'Argument "{key}" cannot be empty.')
    return val


def _opt(args, key, default=None, types=None):
    val = args.get(key, default)
    if val is not None and types and not isinstance(val, types):
        names = types.__name__ if isinstance(types, type) else "/".join(t.__name__ for t in types)
        raise ValidationError(f'Argument "{key}" must be {names}, got {type(val).__name__}.')
    return val


def _number(args, key, default=None, lo=None, hi=None, required=False):
    val = args.get(key, default)
    if val is None:
        if required:
            raise ValidationError(f'Missing required argument "{key}".')
        return None
    try:
        val = float(val)
    except (TypeError, ValueError):
        raise ValidationError(f'Argument "{key}" must be a number, got {args.get(key)!r}.')
    if lo is not None and val < lo:
        raise ValidationError(f'Argument "{key}" must be >= {lo}, got {val}.')
    if hi is not None and val > hi:
        raise ValidationError(f'Argument "{key}" must be <= {hi}, got {val}.')
    return val


def _file_arg(args, key, must_exist=True, required=True):
    val = args.get(key)
    if val is None:
        if required:
            raise ValidationError(f'Missing required argument "{key}".')
        return None
    path = os.path.abspath(os.path.expanduser(str(val)))
    if must_exist and not os.path.exists(path):
        raise ValidationError(
            f'File not found: {path}',
            remediation="Paths must be absolute or ~-relative and must exist on "
                        "the machine running Resolve. Check the path and retry.",
        )
    return path


# ===========================================================================
# TOOLS
# ===========================================================================
# Every entry is (schema, handler). Schemas are deliberately explicit: the agent
# reads these descriptions, so they carry the constraints, not just the types.

TOOLS = {}


def tool(name, title, description, schema, **annotations):
    def deco(fn):
        TOOLS[name] = {
            "name": name,
            "title": title,
            "description": description,
            "inputSchema": schema,
            "annotations": {"title": title, **annotations},
            "handler": fn,
        }
        return fn
    return deco


def _ok(**payload):
    """Structured success. Always mirrored as text for hosts without
    structuredContent support (protocol requirement)."""
    payload.setdefault("ok", True)
    return {
        "content": [{"type": "text", "text": json.dumps(payload, ensure_ascii=False, indent=1)}],
        "structuredContent": payload,
        "isError": False,
    }


def _err(e, **extra):
    payload = {"ok": False, "error": str(e)}
    if isinstance(e, ToolError):
        payload["code"] = e.code
        if e.remediation:
            payload["remediation"] = e.remediation
    payload.update(extra)
    return {
        "content": [{"type": "text", "text": json.dumps(payload, ensure_ascii=False, indent=1)}],
        "structuredContent": payload,
        "isError": True,
    }


# ---------------------------------------------------------------------------
# 1. Connection / status
# ---------------------------------------------------------------------------

@tool(
    "resolve_status",
    "Resolve status",
    "Report whether this server can reach DaVinci Resolve, which API root it "
    "found, whether the install is Studio, and what project/timeline is open. "
    "Safe to call at any time; never raises. Call this first.",
    {"type": "object", "properties": {}, "additionalProperties": False},
    readOnlyHint=True,
    openWorldHint=False,
)
def t_resolve_status(args):
    info = BRIDGE.status()
    info["server"] = {"name": SERVER_NAME, "version": SERVER_VERSION, "protocol": PROTOCOL_VERSION}
    return _ok(**info)


@tool(
    "resolve_open_page",
    "Switch Resolve page",
    "Switch the Resolve UI to a page (media, cut, edit, fusion, color, fairlight, "
    "deliver). Useful so a human can see what the agent is doing.",
    {"type": "object",
     "properties": {"page": {"type": "string",
                             "enum": ["media", "cut", "edit", "fusion", "color", "fairlight", "deliver"]}},
     "required": ["page"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_resolve_open_page(args):
    page = _req(args, "page", str)
    ok = BRIDGE.get().OpenPage(page)
    if not ok:
        raise ToolError(f"Resolve refused to open page '{page}'.",
                        remediation="Check the page name; it must be one of "
                                    "media, cut, edit, fusion, color, fairlight, deliver.")
    return _ok(page=page)


# ---------------------------------------------------------------------------
# 2. Projects
# ---------------------------------------------------------------------------

@tool(
    "project_list",
    "List projects",
    "List project names in the current Resolve database folder.",
    {"type": "object", "properties": {}, "additionalProperties": False},
    readOnlyHint=True,
)
def t_project_list(args):
    pm = BRIDGE.get().GetProjectManager()
    names = pm.GetProjectListInCurrentFolder() or []
    return _ok(projects=list(names), folder=pm.GetCurrentFolder())


@tool(
    "project_create",
    "Create project",
    "Create a new Resolve project and make it current. Fails clearly if a "
    "project of that name already exists.",
    {"type": "object",
     "properties": {"name": {"type": "string", "minLength": 1, "maxLength": 120},
                    "overwrite": {"type": "boolean", "default": False,
                                  "description": "Delete an existing project of the same name first."}},
     "required": ["name"], "additionalProperties": False},
    readOnlyHint=False, destructiveHint=False,
)
def t_project_create(args):
    name = _req(args, "name", str)
    pm = BRIDGE.get().GetProjectManager()
    existing = pm.GetProjectListInCurrentFolder() or []
    if name in existing:
        if not _opt(args, "overwrite", False, bool):
            raise ToolError(
                f'A project named "{name}" already exists.',
                remediation="Pass overwrite=true to replace it, or choose another name.",
                code="project_exists",
            )
        pm.DeleteProject(name)
    proj = pm.CreateProject(name)
    if proj is None:
        raise ToolError(f'CreateProject("{name}") returned None.')
    return _ok(project=proj.GetName())


@tool(
    "project_open",
    "Open project",
    "Load an existing project by name and make it current. Fails with the list of available names if it does not exist.",
    {"type": "object", "properties": {"name": {"type": "string"}},
     "required": ["name"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_project_open(args):
    name = _req(args, "name", str)
    proj = BRIDGE.get().GetProjectManager().LoadProject(name)
    if proj is None:
        raise ToolError(f'No project named "{name}" in the current database folder.',
                        remediation="Call project_list to see available names.")
    return _ok(project=proj.GetName())


@tool(
    "project_info",
    "Inspect current project",
    "Name, timeline count, open timeline, frame rate and current render format.",
    {"type": "object", "properties": {}, "additionalProperties": False},
    readOnlyHint=True,
)
def t_project_info(args):
    proj = BRIDGE.project()
    info = {"name": proj.GetName(), "timelineCount": proj.GetTimelineCount()}
    tl = proj.GetCurrentTimeline()
    info["currentTimeline"] = tl.GetName() if tl else None
    for key in ("timelineFrameRate", "timelineResolutionWidth", "timelineResolutionHeight"):
        try:
            info[key] = proj.GetSetting(key)
        except Exception:  # noqa: BLE001
            pass
    try:
        info["renderFormatAndCodec"] = proj.GetCurrentRenderFormatAndCodec()
    except Exception:  # noqa: BLE001
        pass
    return _ok(**info)


@tool(
    "project_save",
    "Save project",
    "Save the current project to the Resolve database.",
    {"type": "object", "properties": {}, "additionalProperties": False},
    readOnlyHint=False,
)
def t_project_save(args):
    if not BRIDGE.get().GetProjectManager().SaveProject():
        raise ToolError("SaveProject() returned False.")
    return _ok(saved=True, project=BRIDGE.project().GetName())


@tool(
    "project_settings",
    "Read or set project settings",
    "Read all supported project settings, or set specific ones. Common keys: "
    "timelineResolutionWidth, timelineResolutionHeight, timelineFrameRate, "
    "timelinePlaybackFrameRate.",
    {"type": "object",
     "properties": {
         "keys": {"type": "array", "items": {"type": "string"},
                  "description": "Settings to read. Omit to read a standard set."},
         "set": {"type": "object", "additionalProperties": {"type": ["string", "number", "boolean"]},
                 "description": "{settingName: value} pairs to write before reading."}},
     "additionalProperties": False},
    readOnlyHint=False,
)
def t_project_settings(args):
    proj = BRIDGE.project()
    writes = _opt(args, "set", {}, dict) or {}
    applied = {}
    for k, v in writes.items():
        applied[k] = bool(proj.SetSetting(k, str(v)))
    keys = _opt(args, "keys", None, list) or [
        "timelineResolutionWidth", "timelineResolutionHeight", "timelineFrameRate",
        "timelinePlaybackFrameRate", "colorScienceMode",
    ]
    values = {}
    for k in keys:
        try:
            values[k] = proj.GetSetting(k)
        except Exception:  # noqa: BLE001
            values[k] = None
    return _ok(settings=values, applied=applied)


# ---------------------------------------------------------------------------
# 3. Media
# ---------------------------------------------------------------------------

def _mp():
    return BRIDGE.project().GetMediaPool()


def _walk_folder(folder, depth=0, out=None):
    out = out if out is not None else []
    if folder is None or depth > 8:
        return out
    name = folder.GetName()
    clips = folder.GetClipList() or []
    out.append({
        "name": name,
        "path": "/".join(folder_path_parts(folder)),
        "clipCount": len(clips),
        "clips": [{
            "name": c.GetName(),
            "file": (c.GetClipProperty("File Path") or ""),
            "duration": c.GetClipProperty("Frames"),
            "resolution": f'{c.GetClipProperty("Resolution") or ""}',
            "fps": c.GetClipProperty("FPS"),
        } for c in clips],
    })
    for sub in folder.GetSubFolderList() or []:
        _walk_folder(sub, depth + 1, out)
    return out


def folder_path_parts(folder):
    # The API gives no parent pointer; the caller supplies context. Kept simple
    # and honest rather than inventing a hierarchy.
    return [folder.GetName()]


@tool(
    "media_bins",
    "List media bins",
    "Show the media pool tree: bins, clip counts, and each clip's file path, "
    "duration and frame rate. Use this to find missing media.",
    {"type": "object", "properties": {}, "additionalProperties": False},
    readOnlyHint=True,
)
def t_media_bins(args):
    bins = _walk_folder(_mp().GetRootFolder())
    missing = []
    for b in bins:
        for c in b["clips"]:
            if c["file"] and not os.path.exists(c["file"]):
                missing.append({"bin": b["name"], "clip": c["name"], "file": c["file"]})
    return _ok(bins=bins, missingMedia=missing)


@tool(
    "media_import",
    "Import media",
    "Import files into a bin (creating the bin if needed). Returns the imported "
    "clips. Paths must exist on the machine running Resolve.",
    {"type": "object",
     "properties": {
         "paths": {"type": "array", "items": {"type": "string"}, "minItems": 1},
         "bin": {"type": "string", "default": "",
                 "description": "Dotted path of bins to create/enter, e.g. 'footage/interiors'."}},
     "required": ["paths"], "additionalProperties": False},
    readOnlyHint=False, destructiveHint=False,
)
def t_media_import(args):
    paths = _req(args, "paths", list)
    resolved = []
    for p in paths:
        ap = os.path.abspath(os.path.expanduser(str(p)))
        if not os.path.exists(ap):
            raise ValidationError(
                f"Media not found: {ap}",
                remediation="Import only files that exist locally. Acquire or "
                            "copy the file first; do not pass URLs.",
            )
        resolved.append(ap)
    mp = _mp()
    bin_name = _opt(args, "bin", "", str)
    if bin_name:
        folder = mp.GetRootFolder()
        for part in [p for p in bin_name.split("/") if p]:
            existing = {f.GetName(): f for f in (folder.GetSubFolderList() or [])}
            folder = mp.AddSubFolder(folder, part) or existing.get(part)
            if folder is None:
                raise ToolError(f"Could not create bin '{part}' under '{bin_name}'.")
        mp.SetCurrentFolder(folder)
    items = mp.ImportMedia(resolved)
    if items is None:
        raise ToolError(
            "ImportMedia returned None — Resolve rejected the files.",
            remediation="Check codec support (Resolve prefers ProRes/DNxHD/H.264), "
                        "file permissions, and that Resolve has finished starting up.",
        )
    return _ok(imported=[{"name": i.GetName(), "file": i.GetClipProperty("File Path")}
                         for i in items], bin=bin_name or None)


@tool(
    "media_metadata",
    "Inspect media metadata",
    "Full clip property dictionary for one clip in the current bin, by name.",
    {"type": "object", "properties": {"name": {"type": "string"}},
     "required": ["name"], "additionalProperties": False},
    readOnlyHint=True,
)
def t_media_metadata(args):
    name = _req(args, "name", str)
    for f in _walk_folder(_mp().GetRootFolder()):
        for c in f["clips"]:
            if c["name"] == name:
                item = _find_media_item(name)
                return _ok(name=name, properties=item.GetClipProperty() if item else c)
    raise ToolError(f'No clip named "{name}" in the media pool.',
                    remediation="Call media_bins to list available clips.")


def _find_media_item(name):
    def walk(folder):
        for c in folder.GetClipList() or []:
            if c.GetName() == name:
                return c
        for sub in folder.GetSubFolderList() or []:
            hit = walk(sub)
            if hit:
                return hit
        return None
    return walk(_mp().GetRootFolder())


# ---------------------------------------------------------------------------
# 4. Timelines + editing
# ---------------------------------------------------------------------------

@tool(
    "timeline_create",
    "Create timeline",
    "Create an empty timeline with explicit resolution and frame rate, and make "
    "it current. Build timelines at their true size — never at a proxy size.",
    {"type": "object",
     "properties": {
         "name": {"type": "string"},
         "width": {"type": "integer", "minimum": 16, "maximum": 16384},
         "height": {"type": "integer", "minimum": 16, "maximum": 16384},
         "fps": {"type": "number", "minimum": 1, "maximum": 120, "default": 30}},
     "required": ["name", "width", "height"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_timeline_create(args):
    name = _req(args, "name", str)
    width = int(_number(args, "width", required=True, lo=16, hi=16384))
    height = int(_number(args, "height", required=True, lo=16, hi=16384))
    fps = _number(args, "fps", 30, lo=1, hi=120)
    proj = BRIDGE.project()
    proj.SetSetting("timelineResolutionWidth", str(width))
    proj.SetSetting("timelineResolutionHeight", str(height))
    proj.SetSetting("timelineFrameRate", str(fps))
    tl = _mp().CreateEmptyTimeline(name)
    if tl is None:
        raise ToolError(f'CreateEmptyTimeline("{name}") returned None.',
                        remediation="A timeline with that name may already exist.")
    proj.SetCurrentTimeline(tl)
    return _ok(timeline=name, width=width, height=height, fps=fps,
               startFrame=tl.GetStartFrame(), endFrame=tl.GetEndFrame())


@tool(
    "timeline_list",
    "List timelines",
    "Every timeline in the project, with frame ranges.",
    {"type": "object", "properties": {}, "additionalProperties": False},
    readOnlyHint=True,
)
def t_timeline_list(args):
    proj = BRIDGE.project()
    out = []
    for i in range(1, (proj.GetTimelineCount() or 0) + 1):
        tl = proj.GetTimelineByIndex(i)
        if tl:
            out.append({"name": tl.GetName(), "startFrame": tl.GetStartFrame(),
                        "endFrame": tl.GetEndFrame()})
    cur = proj.GetCurrentTimeline()
    return _ok(timelines=out, current=cur.GetName() if cur else None)


@tool(
    "timeline_inspect",
    "Inspect timeline structure",
    "Structured description of the current timeline: tracks, every clip with its "
    "start/end/duration in frames and seconds, markers, and a gap analysis that "
    "flags dead air and overlaps. This is the main 'what did I actually build' "
    "view — use it before judging a cut.",
    {"type": "object",
     "properties": {"maxClipsPerTrack": {"type": "integer", "minimum": 1, "maximum": 5000, "default": 500}},
     "additionalProperties": False},
    readOnlyHint=True,
)
def t_timeline_inspect(args):
    tl = BRIDGE.timeline()
    limit = int(_opt(args, "maxClipsPerTrack", 500))
    fps = _fps()
    start = tl.GetStartFrame()
    tracks = {}
    for ttype in ("video", "audio", "subtitle"):
        count = tl.GetTrackCount(ttype) or 0
        if not count:
            continue
        tracks[ttype] = []
        for i in range(1, count + 1):
            items = (tl.GetItemListInTrack(ttype, i) or [])[:limit]
            tracks[ttype].append({
                "index": i,
                "name": tl.GetTrackName(ttype, i),
                "enabled": bool(tl.GetIsTrackEnabled(ttype, i)),
                "clips": [{
                    "name": it.GetName(),
                    "start": it.GetStart(),
                    "end": it.GetEnd(),
                    "duration": it.GetDuration(),
                    "startSec": round((it.GetStart() - start) / fps, 3),
                    "endSec": round((it.GetEnd() - start) / fps, 3),
                } for it in items],
            })

    # Gap analysis on video track 1 — the spine of the edit.
    gaps, overlaps = [], []
    spine = tracks.get("video", [{}])[0].get("clips", []) if tracks.get("video") else []
    for a, b in zip(spine, spine[1:]):
        if b["start"] > a["end"]:
            gaps.append({"from": a["end"], "to": b["start"],
                         "seconds": round((b["start"] - a["end"]) / fps, 3)})
        elif b["start"] < a["end"]:
            overlaps.append({"at": b["start"], "seconds": round((a["end"] - b["start"]) / fps, 3)})

    return _ok(
        timeline=tl.GetName(),
        startFrame=start,
        endFrame=tl.GetEndFrame(),
        durationFrames=(tl.GetEndFrame() - start),
        durationSeconds=round((tl.GetEndFrame() - start) / fps, 3),
        fps=fps,
        tracks=tracks,
        markers=tl.GetMarkers() or {},
        gapsOnSpine=gaps,
        overlapsOnSpine=overlaps,
    )


def _fps():
    try:
        base = BRIDGE.project().GetSetting("timelineFrameRate")
        return float(base) if base else 30.0
    except Exception:  # noqa: BLE001
        return 30.0


@tool(
    "clip_append",
    "Append clip to timeline",
    "Append clips to the current timeline end, in order, optionally on a "
    "specific track. Uses Resolve's own append so ripple behaviour is correct.",
    {"type": "object",
     "properties": {
         "names": {"type": "array", "items": {"type": "string"}, "minItems": 1},
         "track": {"type": "integer", "minimum": 1, "maximum": 99,
                   "description": "Video track index; omit for the default."}},
     "required": ["names"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_clip_append(args):
    names = _req(args, "names", list)
    items = []
    for n in names:
        it = _find_media_item(str(n))
        if it is None:
            raise ToolError(f'Clip "{n}" is not in the media pool.',
                            remediation="Import it first with media_import.")
        items.append(it)
    track = _opt(args, "track", None, int)
    info = [{"mediaPoolItem": it, **({"trackIndex": track} if track else {})} for it in items]
    appended = _mp().AppendToTimeline(info)
    if not appended:
        raise ToolError("AppendToTimeline returned nothing.",
                        remediation="Check the media pool item is valid video/audio "
                                    "and that a timeline is current.")
    return _ok(appended=[it.GetName() for it in appended],
               endFrame=BRIDGE.timeline().GetEndFrame())


@tool(
    "clip_place",
    "Place clip at a frame",
    "Place a media pool item on a track at an explicit start frame. Use when "
    "appending is wrong (overlays, inserts, deliberate gaps).",
    {"type": "object",
     "properties": {
         "name": {"type": "string"},
         "track": {"type": "integer", "minimum": 1, "maximum": 99, "default": 1},
         "startFrame": {"type": "integer", "minimum": 0},
         "sourceStartFrame": {"type": "integer", "minimum": 0, "default": 0}},
     "required": ["name", "startFrame"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_clip_place(args):
    name = _req(args, "name", str)
    start = int(_number(args, "startFrame", required=True, lo=0))
    track = int(_number(args, "track", 1, lo=1, hi=99))
    src = int(_number(args, "sourceStartFrame", 0, lo=0))
    it = _find_media_item(name)
    if it is None:
        raise ToolError(f'Clip "{name}" is not in the media pool.')
    added = _mp().AppendToTimeline([{
        "mediaPoolItem": it, "startFrame": src, "trackIndex": track,
    }])
    if not added:
        raise ToolError("Resolve refused to place the clip.")
    return _ok(clip=name, track=track, requestedStart=start,
               placedAt=added[0].GetStart(),
               note="Resolve appends; use timeline_inspect to confirm the final "
                    "position and adjust the plan rather than fighting ripple.")


@tool(
    "clip_properties",
    "Read/set clip properties",
    "Read all supported properties of a clip, or set transform/crop/opacity/"
    "composite keys. Supported keys include Pan, Tilt, ZoomX, ZoomY, "
    "RotationAngle, AnchorPointX/Y, Opacity, CropLeft/Right/Top/Bottom, "
    "CropSoftness, CompositeMode, Scaling, Distortion.",
    {"type": "object",
     "properties": {
         "track": {"type": "integer", "minimum": 1, "default": 1},
         "index": {"type": "integer", "minimum": 0, "default": 0,
                   "description": "0-based position of the clip within the track."},
         "trackType": {"type": "string", "enum": ["video", "audio"], "default": "video"},
         "set": {"type": "object", "additionalProperties": {"type": ["string", "number", "boolean"]}}},
     "additionalProperties": False},
    readOnlyHint=False,
)
def t_clip_properties(args):
    tl = BRIDGE.timeline()
    track = int(_opt(args, "track", 1))
    index = int(_opt(args, "index", 0))
    ttype = _opt(args, "trackType", "video", str)
    items = tl.GetItemListInTrack(ttype, track) or []
    if index >= len(items):
        raise ToolError(
            f"Track {ttype} {track} has {len(items)} clip(s); index {index} is out of range.",
            remediation="Call timeline_inspect to see the clip layout.")
    it = items[index]
    applied = {}
    for k, v in (_opt(args, "set", {}, dict) or {}).items():
        ok = it.SetProperty(k, v if isinstance(v, str) else float(v) if isinstance(v, (int, float)) else v)
        applied[k] = bool(ok)
    props = it.GetProperty()
    return _ok(clip=it.GetName(), trackType=ttype, track=track, index=index,
               properties=props if isinstance(props, dict) else {},
               applied=applied)


@tool(
    "clip_delete",
    "Delete clips",
    "Delete clips from the current timeline by track/index or by name.",
    {"type": "object",
     "properties": {
         "track": {"type": "integer", "minimum": 1, "default": 1},
         "trackType": {"type": "string", "enum": ["video", "audio"], "default": "video"},
         "indexes": {"type": "array", "items": {"type": "integer", "minimum": 0},
                     "description": "0-based indexes within the track. Omit to use `name`."},
         "name": {"type": "string"}},
     "additionalProperties": False},
    readOnlyHint=False, destructiveHint=True,
)
def t_clip_delete(args):
    tl = BRIDGE.timeline()
    track = int(_opt(args, "track", 1))
    ttype = _opt(args, "trackType", "video", str)
    items = tl.GetItemListInTrack(ttype, track) or []
    targets = []
    idxs = _opt(args, "indexes", None, list)
    if idxs:
        for i in idxs:
            if i >= len(items):
                raise ToolError(f"index {i} out of range (track has {len(items)} clips).")
            targets.append(items[i])
    elif _opt(args, "name", None, str):
        nm = args["name"]
        targets = [it for it in items if it.GetName() == nm]
        if not targets:
            raise ToolError(f'No clip named "{nm}" on {ttype} track {track}.')
    else:
        raise ValidationError("Pass either `indexes` or `name`.")
    if not tl.DeleteClips(targets, False):
        raise ToolError("DeleteClips returned False.")
    return _ok(deleted=len(targets), remaining=len(items) - len(targets))


@tool(
    "track_add",
    "Add track",
    "Add a video or audio track to the current timeline.",
    {"type": "object",
     "properties": {"type": {"type": "string", "enum": ["video", "audio", "subtitle"]},
                    "count": {"type": "integer", "minimum": 1, "maximum": 10, "default": 1}},
     "required": ["type"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_track_add(args):
    ttype = _req(args, "type", str)
    count = int(_opt(args, "count", 1))
    tl = BRIDGE.timeline()
    before = tl.GetTrackCount(ttype) or 0
    for _ in range(count):
        if not tl.AddTrack(ttype):
            raise ToolError(f"AddTrack('{ttype}') returned False.")
    return _ok(type=ttype, before=before, after=tl.GetTrackCount(ttype))


@tool(
    "marker_add",
    "Add timeline marker",
    "Add a marker with a colour, name and note. Markers are how the agent leaves "
    "evidence for itself between inspection passes.",
    {"type": "object",
     "properties": {
         "frame": {"type": "integer", "minimum": 0},
         "color": {"type": "string", "default": "Blue",
                   "enum": ["Blue", "Cyan", "Green", "Yellow", "Red", "Pink", "Purple", "Fuchsia", "Rose", "Lavender", "Sky", "Mint", "Lemon", "Sand", "Cocoa", "Cream"]},
         "name": {"type": "string", "default": ""},
         "note": {"type": "string", "default": ""},
         "duration": {"type": "integer", "minimum": 1, "default": 1},
         "customData": {"type": "string", "default": ""}},
     "required": ["frame"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_marker_add(args):
    tl = BRIDGE.timeline()
    frame = int(_number(args, "frame", required=True, lo=0))
    ok = tl.AddMarker(frame, _opt(args, "color", "Blue", str), _opt(args, "name", "", str),
                      _opt(args, "note", "", str), int(_opt(args, "duration", 1)),
                      _opt(args, "customData", "", str))
    if not ok:
        raise ToolError(f"AddMarker failed at frame {frame}.")
    return _ok(frame=frame, markers=len(tl.GetMarkers() or {}))


# ---------------------------------------------------------------------------
# 5. Fusion — motion, titles, reusable components
# ---------------------------------------------------------------------------

def _fusion_comp_for(track=1, index=0, create=True, name=None):
    """Resolve the Fusion comp to operate on.

    Order matters. A clip can already carry a comp, and in that case `create`
    must NOT try to add a second one — that was a real bug: every follow-up call
    (`fusion_set_input`, `fusion_add_tool`) would attempt `AddFusionComp()` on a
    clip that already had one, get None back, and fail while claiming the clip
    rejected a comp. Existing comps are reused unless a name is given.
    """
    tl = BRIDGE.timeline()
    items = tl.GetItemListInTrack("video", track) or []
    if index >= len(items):
        raise ToolError(
            f"No clip at video track {track}, index {index} (track has {len(items)}).",
            remediation="Place or append a clip first.")
    it = items[index]

    comp = None
    if name:
        comp = it.GetFusionCompByName(name)
        if comp is None:
            raise ToolError(f'No Fusion comp named "{name}" on this clip.',
                            remediation="Call fusion_comp_add to list comp names.")
    else:
        # Reuse what is already there (most recent first), else create.
        try:
            names = it.GetFusionCompNameList() or []
        except Exception:  # noqa: BLE001
            names = []
        if names:
            comp = it.GetFusionCompByName(names[-1])
        elif create:
            comp = it.AddFusionComp()

    if comp is None:
        raise ToolError(
            "Could not create or load a Fusion composition on that clip.",
            remediation="Some generators and titles own their comp and cannot take "
                        "a second one. Try a different clip, or create the comp "
                        "with fusion_comp_add first.",
            code="no_fusion_comp")
    return it, comp


@tool(
    "fusion_comp_add",
    "Add Fusion composition",
    "Create an empty Fusion comp on a timeline clip, or import an existing "
    "`.comp`/`.setting` file. Fusion is how motion actually happens here: the "
    "Resolve Python API has no keyframe calls.",
    {"type": "object",
     "properties": {
         "track": {"type": "integer", "minimum": 1, "default": 1},
         "index": {"type": "integer", "minimum": 0, "default": 0},
         "importPath": {"type": "string",
                        "description": "Optional .comp file to import instead of creating empty."},
         "name": {"type": "string", "description": "Comp name to import/select."}},
     "additionalProperties": False},
    readOnlyHint=False,
)
def t_fusion_comp_add(args):
    path = _opt(args, "importPath", None, str)
    if path:
        path = _file_arg({"importPath": path}, "importPath")
        it, _ = _fusion_comp_for(int(_opt(args, "track", 1)), int(_opt(args, "index", 0)), create=False)
        comp = it.ImportFusionComp(path)
        if comp is None:
            raise ToolError(f"ImportFusionComp failed for {path}.",
                            remediation="The file must be a Fusion .comp/.setting "
                                        "saved for this Resolve version.")
        return _ok(imported=path, names=it.GetFusionCompNameList())
    it, comp = _fusion_comp_for(int(_opt(args, "track", 1)), int(_opt(args, "index", 0)))
    return _ok(compCount=it.GetFusionCompCount(), names=it.GetFusionCompNameList())


@tool(
    "fusion_add_tool",
    "Add Fusion tool",
    "Add a tool to the clip's Fusion comp and return the updated tool list. "
    "Common tools: TextPlus, Background, Merge, RectangleMask, EllipseMask, "
    "Transform, Blur, Glow, ColorCorrector, MediaIn.",
    {"type": "object",
     "properties": {
         "toolType": {"type": "string"},
         "track": {"type": "integer", "minimum": 1, "default": 1},
         "index": {"type": "integer", "minimum": 0, "default": 0},
         "x": {"type": "number", "default": 0},
         "y": {"type": "number", "default": 0}},
     "required": ["toolType"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_fusion_add_tool(args):
    ttype = _req(args, "toolType", str)
    _, comp = _fusion_comp_for(int(_opt(args, "track", 1)), int(_opt(args, "index", 0)))
    tool_obj = comp.AddTool(ttype, float(_opt(args, "x", 0)), float(_opt(args, "y", 0)))
    if tool_obj is None:
        raise ToolError(
            f'Fusion refused to add tool "{ttype}".',
            remediation="Use a real Fusion regID (TextPlus, Background, Merge, "
                        "RectangleMask, Transform, Blur, Glow). Check the name case.")
    reg = None
    try:
        reg = tool_obj.ID
    except Exception:  # noqa: BLE001
        pass
    return _ok(tool=ttype, regID=reg, tools=_list_tools(comp))


def _list_tools(comp):
    out = []
    try:
        tools = comp.GetToolList(False) or {}
    except Exception:  # noqa: BLE001
        return out
    items = tools.values() if isinstance(tools, dict) else tools
    for t in items:
        try:
            out.append({"name": t.Name, "id": t.ID})
        except Exception:  # noqa: BLE001
            continue
    return out


@tool(
    "fusion_set_input",
    "Set Fusion tool input",
    "Set an input value on a Fusion tool. Inputs are typed by the tool: "
    "TextPlus.StyledText is a string, Size is a number, Red1..Blue4 are colours. "
    "Value may be a string, number or boolean.",
    {"type": "object",
     "properties": {
         "tool": {"type": "string", "description": "Tool name as shown in the flow, e.g. Text1."},
         "input": {"type": "string"},
         "value": {"type": ["string", "number", "boolean"]},
         "track": {"type": "integer", "minimum": 1, "default": 1},
         "index": {"type": "integer", "minimum": 0, "default": 0}},
     "required": ["tool", "input", "value"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_fusion_set_input(args):
    tool_name = _req(args, "tool", str)
    input_name = _req(args, "input", str)
    value = args.get("value")
    _, comp = _fusion_comp_for(int(_opt(args, "track", 1)), int(_opt(args, "index", 0)), create=False)
    try:
        tool_obj = comp.FindTool(tool_name)
    except Exception:  # noqa: BLE001
        tool_obj = None
    if tool_obj is None:
        raise ToolError(
            f'No tool named "{tool_name}" in this comp.',
            remediation="Use fusion_tools to list real tool names — Fusion renames "
                        "them Text1, Text2, Merge1 as they are added.")
    try:
        ok = tool_obj.SetInput(input_name, value)
    except Exception as e:  # noqa: BLE001
        raise ToolError(f'SetInput("{input_name}") raised: {e}',
                        remediation="Check the input name with fusion_inputs.")
    if not ok:
        raise ToolError(
            f'SetInput("{input_name}") returned False.',
            remediation="The input may be connected to another node, or the value "
                        "may be the wrong type for that input.")
    return _ok(tool=tool_name, input=input_name, value=value)


@tool(
    "fusion_inputs",
    "List Fusion tool inputs",
    "List every input on a Fusion tool with its current value. Read this before "
    "setting anything — it is the authoritative list for this Resolve version.",
    {"type": "object",
     "properties": {
         "tool": {"type": "string"},
         "track": {"type": "integer", "minimum": 1, "default": 1},
         "index": {"type": "integer", "minimum": 0, "default": 0}},
     "required": ["tool"], "additionalProperties": False},
    readOnlyHint=True,
)
def t_fusion_inputs(args):
    name = _req(args, "tool", str)
    _, comp = _fusion_comp_for(int(_opt(args, "track", 1)), int(_opt(args, "index", 0)), create=False)
    tool_obj = comp.FindTool(name)
    if tool_obj is None:
        raise ToolError(f'No tool named "{name}".', remediation="Call fusion_tools.")
    out = []
    try:
        inputs = tool_obj.GetInputList() or {}
    except Exception as e:  # noqa: BLE001
        raise ToolError(f"GetInputList failed: {e}")
    items = inputs.values() if isinstance(inputs, dict) else []
    for inp in items:
        try:
            out.append({"name": inp.Name, "id": getattr(inp, "ID", None),
                        "value": str(inp.GetData())})
        except Exception:  # noqa: BLE001
            continue
    return _ok(tool=name, inputs=out)


@tool(
    "fusion_expression",
    "Set a Fusion expression",
    "Make a tool input a function of comp time — this is how this kit animates "
    "without keyframes, because the Python API exposes none. `time` is the "
    "current frame. Example: a 0→1 fade over 18 frames.",
    {"type": "object",
     "properties": {
         "tool": {"type": "string"},
         "input": {"type": "string"},
         "expression": {"type": "string", "minLength": 1,
                        "description": "Lua expression using `time`, e.g. 'time>=18 and 1 or (time/18)'"},
         "track": {"type": "integer", "minimum": 1, "default": 1},
         "index": {"type": "integer", "minimum": 0, "default": 0}},
     "required": ["tool", "input", "expression"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_fusion_expression(args):
    tool_name = _req(args, "tool", str)
    input_name = _req(args, "input", str)
    expr = _req(args, "expression", str)
    # Guard against shell-ish gibberish and unbalanced quotes: Fusion accepts Lua
    # and fails opaquely, so catch the obvious cases here.
    if any(tok in expr for tok in ("os.", "io.", "require", "loadstring", "dofile")):
        raise ValidationError(
            "Expressions must be pure time functions; file/OS access is not allowed.",
            remediation="Use arithmetic on `time` only.")
    if expr.count("(") != expr.count(")"):
        raise ValidationError(f"Unbalanced parentheses in expression: {expr!r}")
    _, comp = _fusion_comp_for(int(_opt(args, "track", 1)), int(_opt(args, "index", 0)), create=False)
    tool_obj = comp.FindTool(tool_name)
    if tool_obj is None:
        raise ToolError(f'No tool named "{tool_name}".')
    try:
        setattr(tool_obj, input_name, expr)
    except Exception as e:  # noqa: BLE001
        raise ToolError(f'Could not set expression on {tool_name}.{input_name}: {e}',
                        remediation="Confirm the input accepts an expression "
                                    "(most numeric inputs do) via fusion_inputs.")
    return _ok(tool=tool_name, input=input_name, expression=expr)


@tool(
    "fusion_connect",
    "Wire Fusion nodes",
    "Connect an output of one tool to an input of another (e.g. Text1 → Merge1 "
    "Foreground).",
    {"type": "object",
     "properties": {
         "from": {"type": "string"},
         "to": {"type": "string"},
         "input": {"type": "string", "default": "Input"},
         "output": {"type": "integer", "minimum": 0, "default": 0},
         "track": {"type": "integer", "minimum": 1, "default": 1},
         "index": {"type": "integer", "minimum": 0, "default": 0}},
     "required": ["from", "to"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_fusion_connect(args):
    src = _req(args, "from", str)
    dst = _req(args, "to", str)
    port = _opt(args, "input", "Input", str)
    _, comp = _fusion_comp_for(int(_opt(args, "track", 1)), int(_opt(args, "index", 0)), create=False)
    a, b = comp.FindTool(src), comp.FindTool(dst)
    if a is None or b is None:
        raise ToolError(f"Missing tool: {src if a is None else dst}.",
                        remediation="Call fusion_tools for real names.")
    try:
        b.FindMainInput(1)
        b.ConnectInput(port, a, int(_opt(args, "output", 0)))
    except Exception as e:  # noqa: BLE001
        raise ToolError(f"ConnectInput failed: {e}",
                        remediation="Check the input name exists on the target, "
                                    "e.g. Background/Foreground on a Merge.")
    return _ok(connected=f"{src} → {dst}.{port}")


@tool(
    "fusion_tools",
    "List Fusion tools",
    "List every tool in a clip's Fusion comp, with its name and Fusion regID. Read this before wiring nodes or setting inputs.",
    {"type": "object",
     "properties": {"track": {"type": "integer", "minimum": 1, "default": 1},
                    "index": {"type": "integer", "minimum": 0, "default": 0}},
     "additionalProperties": False},
    readOnlyHint=True,
)
def t_fusion_tools(args):
    _, comp = _fusion_comp_for(int(_opt(args, "track", 1)), int(_opt(args, "index", 0)), create=False)
    return _ok(tools=_list_tools(comp))


@tool(
    "fusion_apply_component",
    "Apply a reusable component",
    "Apply one of this kit's reusable Fusion components to a clip: creates the "
    "comp if needed, imports the component's `.setting`, and binds its published "
    "text/colour inputs. Components live in resolve/fusion/components/.",
    {"type": "object",
     "properties": {
         "component": {"type": "string", "description": "Component id, e.g. kinetic-headline"},
         "track": {"type": "integer", "minimum": 1, "default": 1},
         "index": {"type": "integer", "minimum": 0, "default": 0},
         "text": {"type": "object", "additionalProperties": {"type": "string"},
                  "description": "{inputName: text} bindings, e.g. {\"Headline\": \"Eight hours of silence.\"}"},
         "colors": {"type": "object", "additionalProperties": {"type": "string"},
                    "description": "{inputName: '#RRGGBB'}"},
         "media": {"type": "string",
                   "description": "Path to a video/image, or a manifest asset name. "
                                  "Required by footage components "
                                  "(cinematic-shot, human-shot, device-shot, environment-shot)."}},
     "required": ["component"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_fusion_apply_component(args):
    cid = _req(args, "component", str)
    root = _components_root()
    # Validate before touching Resolve: asking for a component that does not
    # exist should not create a Fusion comp as a side effect.
    available = sorted(f[:-5] for f in os.listdir(root)
                       if f.endswith(".json") and not f.endswith(".docs.json")) \
        if os.path.isdir(root) else []
    if cid not in available:
        raise ToolError(
            f'Unknown component "{cid}".',
            remediation=f"Available: {', '.join(available) or 'none installed'}.")
    it, _ = _fusion_comp_for(int(_opt(args, "track", 1)), int(_opt(args, "index", 0)))
    return _ok(**_apply_component_to_item(
        cid, it, int(_opt(args, "track", 1)), int(_opt(args, "index", 0)),
        text=_opt(args, "text", {}, dict), colors=_opt(args, "colors", {}, dict),
        media=_opt(args, "media", None, str)))



def _component_takes_media(component_id):
    """True if the component composites a real shot (declares media in its manifest)."""
    try:
        with open(os.path.join(_components_root(), f"{component_id}.json"),
                  encoding="utf-8") as fh:
            return bool(json.load(fh).get("media"))
    except (OSError, ValueError):
        return False


def _component_text_bindings(component_id, scene):
    """Map a scene's text onto the component's published inputs.

    The text input names come from the component manifest, so a scene can say
    {"Headline": "..."} and it lands on the right field without the caller
    knowing Fusion tool names.
    """
    scene_text = scene.get("text")
    if not scene_text:
        return {}
    root = _components_root()
    manifest_path = os.path.join(root, f"{component_id}.json")
    try:
        with open(manifest_path, encoding="utf-8") as fh:
            manifest = json.load(fh)
    except (OSError, ValueError):
        return {}
    inputs = manifest.get("inputs") or {}
    text_inputs = [k for k, v in inputs.items()
                   if isinstance(v, dict) and v.get("type") == "text"] or ["Headline"]
    return {text_inputs[0]: scene_text}


def _component_colour_bindings(direction):
    """Bind the direction's own colours so components never render in a default.

    A film no longer picks a preset style: it carries its own creative
    direction (an object authored for this project). The direction's colour
    block is the authority on what a Fusion component should draw with.
    """
    if not isinstance(direction, dict):
        return {}
    col = direction.get("colour") or {}
    out = {}
    if col.get("ink"):
        out["Text1"] = col["ink"]
    if col.get("accent"):
        out["Accent"] = col["accent"]
    if col.get("ground"):
        out["Background"] = col["ground"]
    return out


def _components_root():
    return os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),
                                        "..", "fusion", "components"))


def _apply_component_to_item(cid, item, track, index, text=None, colors=None,
                             media=None):
    """Apply one component to one timeline item and bind its published inputs.

    Shared by the `fusion_apply_component` tool and by `build_timeline_from_plan`,
    so a timeline built from a plan gets exactly the same components an agent
    would get by calling the tool by hand. Two implementations would drift, and
    the plan-built film would quietly lose its graphics.
    """
    root = _components_root()
    setting = os.path.join(root, f"{cid}.setting")
    manifest_path = os.path.join(root, f"{cid}.json")
    if not os.path.exists(manifest_path):
        available = sorted(f[:-5] for f in os.listdir(root)
                           if f.endswith(".json") and not f.endswith(".docs.json")) \
            if os.path.isdir(root) else []
        raise ToolError(
            f'Unknown component "{cid}".',
            remediation=f"Available: {', '.join(available) or 'none installed'}.")
    if not os.path.exists(setting):
        raise ToolError(
            f'Component "{cid}" has a manifest but no .setting file.',
            remediation="Run `python3 resolve/lib/build_components.py` to generate "
                        "the Fusion settings from the manifests.")

    comp = item.ImportFusionComp(setting)
    if comp is None:
        raise ToolError(f'ImportFusionComp failed for {setting}.')

    with open(manifest_path, encoding="utf-8") as fh:
        manifest = json.load(fh)

    applied = {}

    # A footage-bearing component composites a real shot. The MediaIn tool has to
    # be pointed at something, or the component renders its graphics over black —
    # which looks like a design choice and is actually a missing source.
    if manifest.get("media"):
        media_inputs = [t["name"] for t in manifest.get("tools", [])
                        if t.get("tool") == "MediaIn"]
        if not media_inputs:
            raise ToolError(
                f'Component "{cid}" declares media but has no MediaIn tool.',
                remediation="Fix the manifest and rebuild with build_components.py.")
        if not media:
            raise ToolError(
                f'Component "{cid}" composites footage but no media was supplied.',
                remediation="Pass `media` (a path or a manifest asset name) when "
                            "applying a footage component, or choose a graphic "
                            "component for a scene that has no shot.")
        for tool_name in media_inputs:
            tool_obj = comp.FindTool(tool_name)
            if tool_obj is None:
                applied[tool_name] = "FAILED: tool missing from comp"
                continue
            ok_set = False
            # MediaIn accepts a path in Source (Resolve resolves it relative to
            # the project when it can); try the documented input first.
            for inp, val in (("Source", media), ("Filename", media)):
                try:
                    if tool_obj.SetInput(inp, str(val)):
                        applied[tool_name] = f"{inp}={media}"
                        ok_set = True
                        break
                except Exception:  # noqa: BLE001
                    continue
            if not ok_set:
                applied[tool_name] = "FAILED: could not set Source"

    for name, value in (text or {}).items():
        try:
            comp.FindTool(name).SetInput("StyledText", str(value))
            applied[name] = "StyledText"
        except Exception as e:  # noqa: BLE001
            applied[name] = f"FAILED: {e}"
    for name, colour in (colors or {}).items():
        rgb = _hex_to_rgb(colour)
        if rgb is None:
            raise ValidationError(f'Colour "{colour}" is not #RRGGBB.')
        tool = None
        try:
            tool = comp.FindTool(name)
        except Exception:  # noqa: BLE001
            tool = None
        if tool is None:
            applied[name] = f"FAILED: no tool named {name}"
            continue
        for i, v in enumerate(rgb, start=1):
            field = {1: f"Red{i}", 2: f"Green{i - 1}", 3: f"Blue{i - 2}"}[i]
            try:
                tool.SetInput(field, v)
            except Exception:  # noqa: BLE001
                pass
        applied[name] = colour

    return {"component": cid, "name": manifest.get("name"),
            "media": bool(manifest.get("media")),
            "tools": _list_tools(comp), "bindingsApplied": applied,
            "docs": manifest.get("docs", "")}


def _hex_to_rgb(h):
    h = str(h).lstrip("#")
    if len(h) != 6:
        return None
    try:
        return [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    except ValueError:
        return None


# ---------------------------------------------------------------------------
# 6. Audio
# ---------------------------------------------------------------------------

@tool(
    "audio_import",
    "Import narration / SFX / mix",
    "Import an audio file and place it on an audio track at a start frame. The "
    "kit's pipeline pre-mixes narration + SFX into ONE stem, because the API "
    "cannot set track levels or fades — placing one correct stem makes the mix "
    "provable from the file.",
    {"type": "object",
     "properties": {
         "path": {"type": "string"},
         "startFrame": {"type": "integer", "minimum": 0, "default": 0},
         "track": {"type": "integer", "minimum": 1, "maximum": 99, "default": 1},
         "bin": {"type": "string", "default": "audio"}},
     "required": ["path"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_audio_import(args):
    path = _file_arg(args, "path")
    start = int(_number(args, "startFrame", 0, lo=0))
    track = int(_number(args, "track", 1, lo=1, hi=99))
    bin_name = _opt(args, "bin", "audio", str)
    mp = _mp()
    folder = mp.GetRootFolder()
    for part in [p for p in bin_name.split("/") if p]:
        folder = mp.AddSubFolder(folder, part) or folder
    mp.SetCurrentFolder(folder)
    items = mp.ImportMedia([path])
    if not items:
        raise ToolError(f"Resolve could not import audio: {path}")
    tl = BRIDGE.timeline()
    if (tl.GetTrackCount("audio") or 0) < track:
        for _ in range(track - (tl.GetTrackCount("audio") or 0)):
            tl.AddTrack("audio")
    added = mp.AppendToTimeline([{"mediaPoolItem": items[0], "startFrame": start,
                                  "trackIndex": track}])
    if not added:
        raise ToolError("Could not place the audio clip.",
                        remediation="Ensure the audio file decodes (48 kHz WAV "
                                    "recommended) and the timeline is current.")
    return _ok(imported=os.path.basename(path), track=track,
               placedAt=added[0].GetStart(), duration=added[0].GetDuration())


# ---------------------------------------------------------------------------
# 7. Render
# ---------------------------------------------------------------------------

@tool(
    "render_settings",
    "Inspect render capabilities",
    "List available render formats, codecs and resolutions for this Resolve "
    "build, plus the current format/codec. Read this before configuring a render "
    "— supported names differ between versions.",
    {"type": "object",
     "properties": {"format": {"type": "string"},
                    "codec": {"type": "string"}},
     "additionalProperties": False},
    readOnlyHint=True,
)
def t_render_settings(args):
    proj = BRIDGE.project()
    out = {"current": proj.GetCurrentRenderFormatAndCodec()}
    try:
        out["formats"] = proj.GetRenderFormats()
    except Exception as e:  # noqa: BLE001
        out["formats"] = f"unavailable: {e}"
    fmt = _opt(args, "format", None, str)
    if fmt:
        try:
            out["codecs"] = proj.GetRenderCodecs(fmt)
        except Exception as e:  # noqa: BLE001
            out["codecs"] = f"unavailable: {e}"
    codec = _opt(args, "codec", None, str)
    if fmt and codec:
        try:
            out["resolutions"] = proj.GetRenderResolutions(fmt, codec)
        except Exception as e:  # noqa: BLE001
            out["resolutions"] = f"unavailable: {e}"
    return _ok(**out)


@tool(
    "render_start",
    "Render the timeline",
    "Configure render settings for the current timeline and render it to an "
    "explicit directory and name. Waits for completion (or a timeout) and "
    "returns the job status and the output path.",
    {"type": "object",
     "properties": {
         "targetDir": {"type": "string"},
         "fileName": {"type": "string"},
         "format": {"type": "string", "default": "mp4"},
         "codec": {"type": "string", "default": "H264"},
         "quality": {"type": "string", "enum": ["Least", "Low", "Medium", "High", "Best"], "default": "Best"},
         "width": {"type": "integer", "minimum": 16, "maximum": 16384},
         "height": {"type": "integer", "minimum": 16, "maximum": 16384},
         "fps": {"type": "number", "minimum": 1, "maximum": 120},
         "exportAudio": {"type": "boolean", "default": True},
         "timeoutSeconds": {"type": "integer", "minimum": 5, "maximum": 14400, "default": 1800},
         "dryRun": {"type": "boolean", "default": False,
                    "description": "Configure and queue but do not start rendering."}},
     "required": ["targetDir", "fileName"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_render_start(args):
    proj = BRIDGE.project()
    target = os.path.abspath(os.path.expanduser(_req(args, "targetDir", str)))
    name = _req(args, "fileName", str)
    os.makedirs(target, exist_ok=True)

    fmt = _opt(args, "format", "mp4", str)
    codec = _opt(args, "codec", "H264", str)
    if not proj.SetCurrentRenderFormatAndCodec(fmt, codec):
        raise ToolError(
            f'Resolve rejected format "{fmt}" / codec "{codec}".',
            remediation="Call render_settings to list what this build supports; "
                        "names are case-sensitive and differ between versions.")

    fps = _number(args, "fps", None, lo=1, hi=120)
    settings = {
        "SelectAllFrames": True,
        "TargetDir": target,
        "CustomName": name,
        "ExportVideo": True,
        "ExportAudio": bool(_opt(args, "exportAudio", True)),
        "VideoQuality": _opt(args, "quality", "Best", str),
    }
    w = _number(args, "width", None, lo=16, hi=16384)
    h = _number(args, "height", None, lo=16, hi=16384)
    if w:
        settings["FormatWidth"] = int(w)
    if h:
        settings["FormatHeight"] = int(h)
    if fps:
        settings["FrameRate"] = float(fps)
    if not proj.SetRenderSettings(settings):
        raise ToolError("SetRenderSettings returned False.",
                        remediation="One of the settings is unsupported by this "
                                    "build. Try with only TargetDir/FileName first.")

    proj.DeleteAllRenderJobs()
    job = proj.AddRenderJob()
    if not job:
        raise ToolError("AddRenderJob returned nothing — the timeline may be empty.")

    ext = {"mp4": "mp4", "mov": "mov", "mxf": "mxf", "dpx": "dpx"}.get(fmt, fmt)
    expected = os.path.join(target, f"{name}.{ext}")

    if _opt(args, "dryRun", False, bool):
        return _ok(job=job, queued=True, rendered=False, expectedPath=expected)

    if not proj.StartRendering([job], False):
        raise ToolError("StartRendering returned False.",
                        remediation="Check the Deliver page for a modal dialog, "
                                    "and that the render preset supports the format.")

    timeout = int(_opt(args, "timeoutSeconds", 1800))
    deadline = time.time() + timeout
    status = {}
    while time.time() < deadline:
        status = proj.GetRenderJobStatus(job) or {}
        state = str(status.get("JobStatus", "")).lower()
        if state in ("complete", "completed", "success"):
            break
        if "fail" in state or "error" in state or "cancel" in state:
            raise ToolError(
                f'Render job {job} ended as "{status.get("JobStatus")}".',
                remediation="Check disk space, the target directory's permissions, "
                            "and that every media file still exists.",
                code="render_failed")
        time.sleep(1.0)
    else:
        raise ToolError(
            f"Render did not finish within {timeout}s (still "
            f"'{status.get('JobStatus')}').",
            remediation="Render is slow on CPU-only GPU fallbacks. Increase "
                        "timeoutSeconds, or render a shorter range first.",
            code="render_timeout")

    found = expected if os.path.exists(expected) else _find_output(target, name)
    if not found:
        raise ToolError(
            f"Render reported complete but no file matching '{name}' was found in {target}.",
            remediation="Check the Deliver page path — 'CustomName' may have been "
                        "overridden by a render preset.",
            code="render_output_missing")
    return _ok(job=job, rendered=True, output=found,
               sizeBytes=os.path.getsize(found), status=status)


def _find_output(target, name):
    try:
        for f in sorted(os.listdir(target)):
            if f.startswith(name) and f.lower().endswith((".mp4", ".mov", ".mxf")):
                return os.path.join(target, f)
    except OSError:
        pass
    return None


@tool(
    "render_status",
    "Render queue status",
    "Current jobs, their status and completion percentage.",
    {"type": "object", "properties": {}, "additionalProperties": False},
    readOnlyHint=True,
)
def t_render_status(args):
    proj = BRIDGE.project()
    jobs = proj.GetRenderJobList() or []
    return _ok(rendering=bool(proj.IsRenderingInProgress()), jobs=jobs)


# ---------------------------------------------------------------------------
# 8. Inspection — frames out of the ACTUAL timeline
# ---------------------------------------------------------------------------

def _clean_grab_history(out_dir, stem):
    """Keep a frame-grab directory tidy: a review run can grab hundreds of stills.

    Old grabs of the same scene are noise, and worse, a stale frame that happens
    to survive can be mistaken for current evidence. Delete same-stem grabs
    older than the one just written.
    """
    try:
        names = [f for f in os.listdir(out_dir) if f.startswith(stem + "-grab-")]
    except OSError:
        return
    names.sort()
    for stale in names[:-1]:
        try:
            os.remove(os.path.join(out_dir, stale))
        except OSError:
            pass


@tool(
    "inspect_grab_frame",
    "Grab a frame from the timeline",
    "Export a real frame from the current timeline at a given timecode to a "
    "JPEG. This is the only legitimate source of evidence for visual review: "
    "frames from the timeline itself, not from the source files or the agent's "
    "imagination.",
    {"type": "object",
     "properties": {
         "timecode": {"type": "string", "description": "HH:MM:SS:FF"},
         "path": {"type": "string"},
         "width": {"type": "integer", "minimum": 64, "maximum": 4096, "default": 540}},
     "required": ["timecode", "path"], "additionalProperties": False},
    readOnlyHint=False,
)
def t_inspect_grab_frame(args):
    tc = _req(args, "timecode", str)
    path = os.path.abspath(os.path.expanduser(_req(args, "path", str)))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tl = BRIDGE.timeline()
    if not tl.SetCurrentTimecode(tc):
        raise ToolError(f"Could not move the playhead to {tc}.",
                        remediation="Use HH:MM:SS:FF within the timeline range.")
    still = tl.GrabStill()
    if still is None:
        raise ToolError("GrabStill returned nothing.")
    album = BRIDGE.project().GetGallery().GetCurrentStillAlbum()
    if album is None:
        raise ToolError("No current still album.",
                        remediation="Create one in the Color page Gallery.")

    # ExportStills([stills], folderPath, filePrefix, format) does NOT honour an
    # exact filename: it writes "<filePrefix><n>.jpg". So use a unique prefix per
    # call, then find exactly the file this call produced. Using the caller's
    # basename as the prefix would silently return a file left over from an
    # earlier grab of the same name — evidence from the wrong moment in the cut.
    out_dir = os.path.dirname(path)
    stem = os.path.splitext(os.path.basename(path))[0]
    prefix = f"{stem}-grab-{time.strftime('%H%M%S')}-{os.getpid()}"
    before = set(os.listdir(out_dir))
    if not album.ExportStills([still], out_dir, prefix, "jpg"):
        raise ToolError("ExportStills failed.",
                        remediation="Check the still album is writable and the "
                                    "destination directory exists.")
    produced = sorted(f for f in os.listdir(out_dir)
                      if f.startswith(prefix) and f not in before)
    if not produced:
        raise ToolError("ExportStills reported success but wrote no file.",
                        remediation="Check the destination directory permissions.")
    src = os.path.join(out_dir, produced[0])
    # Rename to exactly what the caller asked for, so downstream tooling (the
    # review gate) can read frames by a predictable path.
    target = path if path.lower().endswith(".jpg") else path + ".jpg"
    if os.path.abspath(src) != os.path.abspath(target):
        os.replace(src, target)
    _clean_grab_history(out_dir, stem)
    return _ok(timecode=tc, file=target, sizeBytes=os.path.getsize(target))


@tool(
    "inspect_timeline_events",
    "Detect cuts and events",
    "Ask Resolve to detect scene cuts in the current timeline and return them as "
    "frame/timecode pairs. Use this to verify that the cut rhythm matches the "
    "plan instead of trusting the plan.",
    {"type": "object", "properties": {}, "additionalProperties": False},
    readOnlyHint=False,
)
def t_inspect_timeline_events(args):
    tl = BRIDGE.timeline()
    ok = False
    try:
        ok = tl.DetectSceneCuts()
    except Exception as e:  # noqa: BLE001
        raise ToolError(f"DetectSceneCuts raised: {e}",
                        remediation="This build may restrict scene-cut detection. "
                                    "Fall back to frame extraction at known times.")
    markers = tl.GetMarkers() or {}
    fps = _fps()
    start = tl.GetStartFrame()
    cuts = sorted(
        ({"frame": int(float(k)), "seconds": round((float(k) - start) / fps, 3)}
         for k in markers),
        key=lambda x: x["frame"])
    return _ok(detected=bool(ok), cutCount=len(cuts), cuts=cuts,
               note="Markers may also come from the agent; filter by colour if mixed.")


# ---------------------------------------------------------------------------
# 9. High-level: execute a whole plan
# ---------------------------------------------------------------------------

@tool(
    "build_timeline_from_plan",
    "Build timeline from a plan",
    "Execute a planner output (timeline.json) against Resolve: creates the "
    "project and timeline if needed, imports media, places every scene at its "
    "planned frame, applies components, adds markers for every scene, and places "
    "the audio stem. Idempotent per timeline name. This is the normal way to "
    "build an edit — the plan is computed and tested offline first.",
    {"type": "object",
     "properties": {
         "planPath": {"type": "string", "description": "Path to timeline.json"},
         "projectName": {"type": "string"},
         "timelineName": {"type": "string"},
         "recreate": {"type": "boolean", "default": False,
                      "description": "Delete and rebuild the project if it exists."}},
     "required": ["planPath"], "additionalProperties": False},
    readOnlyHint=False, destructiveHint=True,
)
def t_build_timeline_from_plan(args):
    path = _file_arg(args, "planPath")
    with open(path, encoding="utf-8") as fh:
        plan = json.load(fh)
    if plan.get("kind") != "alo-resolve-timeline":
        raise ValidationError(
            f'{path} is not a plan produced by plan_timeline.py '
            f'(kind={plan.get("kind")!r}).',
            remediation="Run `python3 resolve/lib/plan_timeline.py <projectDir>` first.")
    slug = plan["slug"]
    project_name = _opt(args, "projectName", slug, str) or slug
    timeline_name = _opt(args, "timelineName", f"{slug}-cut", str) or f"{slug}-cut"

    pm = BRIDGE.get().GetProjectManager()
    if project_name in (pm.GetProjectListInCurrentFolder() or []):
        if _opt(args, "recreate", False, bool):
            pm.DeleteProject(project_name)
        else:
            pm.LoadProject(project_name)
    proj = pm.GetCurrentProject() if _opt(args, "recreate", False, bool) else \
        (pm.CreateProject(project_name) if project_name not in (pm.GetProjectListInCurrentFolder() or [])
         else pm.GetCurrentProject())
    if proj is None or proj.GetName() != project_name:
        proj = pm.CreateProject(project_name)
    if proj is None:
        raise ToolError(f'Could not create or open project "{project_name}".')

    r = plan["render"]
    proj.SetSetting("timelineResolutionWidth", str(r["width"]))
    proj.SetSetting("timelineResolutionHeight", str(r["height"]))
    proj.SetSetting("timelineFrameRate", str(r["fps"]))

    mp = proj.GetMediaPool()
    existing = {t.GetName() for t in
                [proj.GetTimelineByIndex(i) for i in range(1, (proj.GetTimelineCount() or 0) + 1)] if t}
    if timeline_name in existing and _opt(args, "recreate", False, bool):
        proj.DeleteTimeline(timeline_name) if hasattr(proj, "DeleteTimeline") else None
    tl = mp.CreateEmptyTimeline(timeline_name)
    if tl is None:
        for i in range(1, (proj.GetTimelineCount() or 0) + 1):
            cand = proj.GetTimelineByIndex(i)
            if cand and cand.GetName() == timeline_name:
                tl = cand
                break
    if tl is None:
        raise ToolError(f'Could not create timeline "{timeline_name}".')
    proj.SetCurrentTimeline(tl)

    base = os.path.dirname(os.path.abspath(path))

    # A scene's `asset` is a NAME from assets/manifest.json (e.g.
    # "night-city-aerial"), not a filename. Treating it as a path made every
    # footage scene fail with "media missing" while the file sat right there —
    # the plan and the manifest disagreed about what an asset is. Resolve
    # through the manifest first, then fall back to a literal path so hand-written
    # plans and absolute paths still work.
    def _manifest_files():
        candidates = [os.path.join(base, "assets", "manifest.json"),
                      os.path.join(base, "assets", "manifest.json".upper())]
        for cand in candidates:
            if not os.path.exists(cand):
                continue
            try:
                with open(cand, encoding="utf-8") as fh:
                    data = json.load(fh)
            except (OSError, ValueError):
                continue
            entries = data.get("assets") if isinstance(data, dict) else data
            out = {}
            for a in entries or []:
                if not isinstance(a, dict):
                    continue
                key = a.get("name") or a.get("id")
                rel = a.get("file")
                if key and rel:
                    out[key] = rel
            return out
        return {}

    manifest_by_name = _manifest_files()

    def _resolve_asset(name):
        rel = manifest_by_name.get(name)
        if rel:
            cand = rel if os.path.isabs(rel) else os.path.join(base, rel)
            if os.path.exists(cand):
                return cand
        cand = name if os.path.isabs(name) else os.path.join(base, name)
        return cand

    missing = []
    placed = []
    applied = []
    for scene in plan["scenes"]:
        asset = scene.get("asset")
        if not asset:
            continue
        ap = _resolve_asset(asset)
        if not os.path.exists(ap):
            missing.append({"scene": scene["id"], "asset": ap})
            continue
        items = mp.ImportMedia([ap])
        if not items:
            missing.append({"scene": scene["id"], "asset": ap, "reason": "import failed"})
            continue
        # Place at the planned frame with the planned duration. Appending would
        # stack every clip end-to-end and produce a timeline whose length is the
        # sum of the media, not the plan — the pictures would drift out of sync
        # with the narration from the first cut onwards.
        place = {"mediaPoolItem": items[0],
                 "startFrame": int(scene["startFrame"]),
                 "duration": int(scene["frames"])}
        added = mp.AppendToTimeline([place])
        if not added:
            missing.append({"scene": scene["id"], "asset": ap, "reason": "append failed"})
            continue
        placed.append({"scene": scene["id"], "name": added[0].GetName(),
                       "atFrame": added[0].GetStart()})

        # Apply the scene's component to the clip that was just placed. The tool
        # description promised this and the code did not do it, so a timeline
        # built from a plan silently had no graphics — the exact "same layout
        # everywhere, nothing designed" outcome this project exists to fix.
        comp_id = scene.get("component")
        if comp_id:
            try:
                # The scene's own asset is the source for a footage component.
                # Without it the component draws over black and the scene reads as
                # a graphic that forgot its picture.
                res = _apply_component_to_item(
                    comp_id, added[0], 1, 0,
                    text=_component_text_bindings(comp_id, scene),
                    colors=_component_colour_bindings(plan.get("direction")),
                    media=ap if _component_takes_media(comp_id) else None)
                applied.append({"scene": scene["id"], "component": comp_id,
                                "ok": True, "tools": len(res.get("tools") or []),
                                "bindingsApplied": res.get("bindingsApplied") or {}})
            except ToolError as e:
                applied.append({"scene": scene["id"], "component": comp_id,
                                "ok": False, "error": e.message,
                                "remediation": e.remediation})

        tl.AddMarker(scene["startFrame"], "Blue", scene["id"],
                     f'{scene["family"]} · {comp_id or os.path.basename(ap)}')

    audio_file = plan.get("narration", {}).get("file")
    audio_placed = None
    if audio_file:
        ap = audio_file if os.path.isabs(audio_file) else os.path.join(base, audio_file)
        if os.path.exists(ap):
            items = mp.ImportMedia([ap])
            if items:
                if (tl.GetTrackCount("audio") or 0) < 1:
                    tl.AddTrack("audio")
                added = mp.AppendToTimeline([{"mediaPoolItem": items[0],
                                              "trackIndex": 1, "startFrame": 0}])
                audio_placed = added[0].GetStart() if added else None
        else:
            missing.append({"scene": None, "asset": ap, "reason": "narration missing"})

    if missing and not placed and not audio_placed:
        raise ToolError(
            f"None of the plan's media could be placed ({len(missing)} missing).",
            remediation="Run the asset acquisition step and check asset paths are "
                        "relative to the plan file or absolute.",
            code="media_missing")

    # A scene with a component but no asset still needs a clip to carry it.
    # Report those plainly: a component scene that never got a container is
    # invisible in the render even though the plan says it exists.
    needs_clip = [s["id"] for s in plan["scenes"]
                  if s.get("component") and not s.get("asset")]
    return _ok(project=proj.GetName(), timeline=timeline_name,
               scenesPlaced=len(placed), placed=placed,
               componentsApplied=sum(1 for a in applied if a["ok"]),
               components=applied,
               componentScenesWithoutAsset=needs_clip,
               audioPlacedAtFrame=audio_placed,
               missingMedia=missing,
               startFrame=tl.GetStartFrame(), endFrame=tl.GetEndFrame())


# ===========================================================================
# Protocol plumbing
# ===========================================================================

def _tool_descriptors():
    return [{
        "name": t["name"],
        "title": t["title"],
        "description": t["description"],
        "inputSchema": t["inputSchema"],
        "annotations": t["annotations"],
    } for t in TOOLS.values()]


def _result_for(req_id, result):
    return {"jsonrpc": "2.0", "id": req_id, "result": result}


def _error_for(req_id, code, message, data=None):
    err = {"code": code, "message": message}
    if data is not None:
        err["data"] = data
    return {"jsonrpc": "2.0", "id": req_id, "error": err}


def handle(msg):
    """Handle one decoded JSON-RPC message. Returns a response dict or None."""
    method = msg.get("method")
    req_id = msg.get("id")
    params = msg.get("params") or {}

    if method == "initialize":
        client_proto = params.get("protocolVersion")
        log(f"initialize from {params.get('clientInfo', {}).get('name')} "
            f"(protocol {client_proto})")
        return _result_for(req_id, {
            "protocolVersion": PROTOCOL_VERSION,
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
            "instructions": (
                "Controls DaVinci Resolve Studio on Linux. Call resolve_status "
                "first: most tools need Resolve running with External scripting "
                "set to Local, and Studio is required for external scripts. "
                "Normal flow: plan offline with resolve/lib/plan_timeline.py, "
                "then build_timeline_from_plan, then inspect_grab_frame to review "
                "real frames, then render_start."
            ),
        })

    if method in ("notifications/initialized", "notifications/cancelled",
                  "notifications/roots/list_changed"):
        return None

    if method == "ping":
        return _result_for(req_id, {})

    if method == "tools/list":
        return _result_for(req_id, {"tools": _tool_descriptors()})

    if method == "tools/call":
        name = params.get("name")
        arguments = params.get("arguments") or {}
        entry = TOOLS.get(name)
        if entry is None:
            log(f"unknown tool {name}", "warn")
            return _error_for(req_id, -32602,
                              f"Unknown tool: {name}",
                              {"available": sorted(TOOLS)})
        if not isinstance(arguments, dict):
            return _result_for(req_id, _err(
                ValidationError("`arguments` must be an object.")))
        started = time.time()
        try:
            result = entry["handler"](arguments)
            log(f"{name} ok in {(time.time()-started)*1000:.0f}ms")
            return _result_for(req_id, result)
        except ToolError as e:
            log(f"{name} failed [{e.code}]: {e.message}", "warn")
            return _result_for(req_id, _err(e))
        except Exception as e:  # noqa: BLE001
            log(f"{name} crashed: {e}\n{traceback.format_exc()}", "error")
            return _result_for(req_id, _err(
                ToolError(f"{type(e).__name__}: {e}",
                          remediation="This is a server fault. The log has the "
                                      "traceback; report it with the tool name.")))

    if method == "resources/list":
        return _result_for(req_id, {"resources": []})
    if method == "prompts/list":
        return _result_for(req_id, {"prompts": []})

    return _error_for(req_id, -32601, f"Method not found: {method}")


def main():
    log(f"{SERVER_NAME} {SERVER_VERSION} starting; protocol {PROTOCOL_VERSION}")
    if os.environ.get("ALO_MCP_SELFTEST"):
        # Used by install.sh: report status and exit without waiting on stdin.
        st = BRIDGE.status()
        print(json.dumps(st, indent=1))
        return 0

    for raw in sys.stdin:
        raw = raw.strip()
        if not raw:
            continue
        try:
            msg = json.loads(raw)
        except json.JSONDecodeError as e:
            out = _error_for(None, -32700, f"Parse error: {e}")
            sys.stdout.write(json.dumps(out) + "\n")
            sys.stdout.flush()
            continue
        try:
            response = handle(msg)
        except Exception as e:  # noqa: BLE001
            log(f"handler crashed: {e}\n{traceback.format_exc()}", "error")
            response = _error_for(msg.get("id"), -32603, f"Internal error: {e}")
        if response is not None:
            sys.stdout.write(json.dumps(response) + "\n")
            sys.stdout.flush()
    log("stdin closed; exiting")
    return 0


if __name__ == "__main__":
    sys.exit(main())
