"""A faithful in-memory stand-in for DaVinci Resolve's scripting API.

Why this exists
---------------
The real API needs DaVinci Resolve Studio, a discrete GPU and a loaded project.
None of that can exist in a CI container, so without a double the bridge code
would be completely untested — which is exactly how automation integrations rot.

This mock implements the *documented* behaviour of every object the kit uses,
including the awkward parts:

  * `scriptapp()` returns None when "Resolve is not running"
  * `AppendToTimeline` appends and returns *new* TimelineItem objects
  * `GetProperty()/SetProperty()` use the documented transform/crop keys
  * `AddRenderJob` requires a non-empty timeline
  * `GetRenderJobStatus` reports progress then completes
  * `ImportMedia` refuses paths that do not exist
  * Fusion comps hold tools, inputs and expressions

It is *not* a Resolve emulator. It exists so the bridge's argument validation,
ordering, error handling and plan execution can be verified in CI. Anything the
mock and the real API disagree on is a bug in the mock, and the contract tests in
`tests/test_mcp.py` are written against Blackmagic's docs, not against this file.
"""

from __future__ import annotations

import os


class MockError(RuntimeError):
    pass


class MockTimelineItem:
    _next_id = 1

    def __init__(self, name, start, duration, media_item=None):
        self._name = name
        self._start = start
        self._duration = duration
        self._media = media_item
        self._props = {
            "Pan": 0.0, "Tilt": 0.0, "ZoomX": 1.0, "ZoomY": 1.0,
            "RotationAngle": 0.0, "Opacity": 1.0,
            "CropLeft": 0.0, "CropRight": 0.0, "CropTop": 0.0, "CropBottom": 0.0,
            "CompositeMode": 0,
        }
        self._fusion_comps = []
        self._markers = {}
        self._id = MockTimelineItem._next_id
        MockTimelineItem._next_id += 1

    # -- documented surface ------------------------------------------------
    def GetName(self):
        return self._name

    def SetName(self, n):
        self._name = n
        return True

    def GetStart(self, subframe_precision=None):
        return self._start

    def GetEnd(self, subframe_precision=None):
        return self._start + self._duration

    def GetDuration(self, subframe_precision=None):
        return self._duration

    def GetProperty(self, key=None):
        if key is None:
            return dict(self._props)
        return self._props.get(key)

    def SetProperty(self, key, value):
        if key not in self._props:
            return False
        self._props[key] = value
        return True

    def AddFusionComp(self):
        comp = MockFusionComp(f"Comp{len(self._fusion_comps) + 1}")
        self._fusion_comps.append(comp)
        return comp

    def ImportFusionComp(self, path):
        if not os.path.exists(path):
            return None
        comp = MockFusionComp(os.path.splitext(os.path.basename(path))[0])
        comp._imported_from = path
        self._fusion_comps.append(comp)
        return comp

    def GetFusionCompCount(self):
        return len(self._fusion_comps)

    def GetFusionCompNameList(self):
        return [c._name for c in self._fusion_comps]

    def GetFusionCompByName(self, name):
        for c in self._fusion_comps:
            if c._name == name:
                return c
        return None

    def GetMediaPoolItem(self):
        return self._media

    def AddMarker(self, frameId, color, name, note, duration=1, customData=""):
        self._markers[frameId] = {"color": color, "name": name, "note": note,
                                  "duration": duration, "customData": customData}
        return True

    def DeleteClips(self, *a):
        return True


class MockFusionComp:
    def __init__(self, name):
        self._name = name
        self._tools = {}
        self._imported_from = None
        self._count = 0

    def AddTool(self, regid, x=-32768, y=-32768):
        if regid not in ("TextPlus", "Background", "Merge", "RectangleMask",
                         "EllipseMask", "Transform", "Blur", "Glow",
                         "ColorCorrector", "MediaIn"):
            return None
        self._count += 1
        base = {"TextPlus": "Text", "Merge": "Merge", "Background": "Background",
                "RectangleMask": "Rectangle", "EllipseMask": "Ellipse",
                "Transform": "Transform", "Blur": "Blur", "Glow": "Glow"}.get(regid, regid)
        name = f"{base}{self._count}"
        tool = MockTool(name, regid)
        self._tools[name] = tool
        return tool

    def FindTool(self, name):
        return self._tools.get(name)

    def GetToolList(self, selected=False):
        return dict(self._tools)


class MockTool:
    def __init__(self, name, regid):
        self.Name = name
        self.ID = regid
        self._inputs = {}
        if regid == "TextPlus":
            self._inputs = {"StyledText": "", "Size": 0.1, "Font": "Inter",
                            "Red1": 1.0, "Green1": 1.0, "Blue1": 1.0}
        elif regid == "Merge":
            self._inputs = {"Background": None, "Foreground": None, "Blend": 1.0}
        elif regid == "RectangleMask":
            self._inputs = {"Soft Edge": 0.0, "Width": 1.0, "Height": 1.0,
                            "Center": {1: 0.5, 2: 0.5}}
        elif regid == "MediaIn":
            # The real tool takes a path in Source/Filename. The mock accepted
            # neither, so a footage component could not be bound and every media
            # test passed while proving nothing.
            self._inputs = {"Source": "", "Filename": "", "Opacity": 1.0,
                            "GlobalIn": 0, "GlobalOut": -1}
        else:
            self._inputs = {"Blend": 1.0, "Center": {1: 0.5, 2: 0.5}}

    def SetInput(self, name, value):
        if name not in self._inputs:
            return False
        self._inputs[name] = value
        return True

    def GetInputList(self):
        return {k: _MockInput(k, v) for k, v in self._inputs.items()}

    def ConnectInput(self, name, tool, output=0):
        if name not in self._inputs:
            raise MockError(f"no input {name}")
        self._inputs[name] = tool
        return True

    def FindMainInput(self, i):
        return next(iter(self._inputs), None)

    def __setattr__(self, key, value):
        if key.startswith("_"):
            object.__setattr__(self, key, value)
            return
        if key in ("Name", "ID"):
            object.__setattr__(self, key, value)
            return
        # Expression/animation assignment as documented for Fusion tools.
        d = self.__dict__.get("_inputs")
        if d is not None:
            d[key] = value
        object.__setattr__(self, key, value)


class _MockInput:
    def __init__(self, name, value):
        self.Name = name
        self.ID = name
        self._value = value

    def GetData(self):
        return self._value


def _which_ffprobe():
    """ffprobe from PATH, else from the npm static builds the kit ships."""
    from shutil import which
    found = which("ffprobe")
    if found:
        return found
    here = os.path.dirname(os.path.abspath(__file__))
    for base in (here, os.path.abspath(os.path.join(here, "..", "..")),
                 os.path.abspath(os.path.join(here, "..", "..", ".."))):
        for rel in ("node_modules/@ffprobe-installer/linux-x64/ffprobe",
                    "node_modules/ffprobe-static/bin/linux/x64/ffprobe"):
            cand = os.path.join(base, rel)
            if os.path.exists(cand):
                return cand
    return None


AUDIO_EXT = (".wav", ".mp3", ".aif", ".aiff", ".flac", ".m4a", ".ogg", ".opus")


class MockMediaPoolItem:
    def __init__(self, path, name=None):
        self._path = path
        self._name = name or os.path.basename(path)
        # Classify by the FILE, not by the display name. An audio file imported
        # without an explicit name is not typed "Video" on the strength of its
        # looked at `name` only — so narration landed on video track 1 and the
        # mock reported a full-length overlap on the spine.
        ext = os.path.splitext(str(path))[1].lower()
        is_audio = ext in AUDIO_EXT
        frames = self._probe_frames(path)
        self._props = {
            "File Path": path,
            "Resolution": "" if is_audio else "1920x1080",
            "FPS": "30",
            "Frames": str(frames),
            "Type": "Audio" if is_audio else "Video",
        }

    @staticmethod
    def _probe_frames(path):
        """Length of the media in frames at 30fps, probed where possible.

        A still is given a nominal length (it can be stretched to any duration);
        real audio/video is measured, because a mock that reports a fixed 300
        frames lets every duration bug through unnoticed.
        """
        ext = os.path.splitext(str(path))[1].lower()
        if ext in (".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"):
            return 300
        try:
            import json as _json
            import subprocess as _sp
            ffprobe = os.environ.get("ALO_FFPROBE") or _which_ffprobe()
            if not ffprobe:
                return 300
            out = _sp.run([ffprobe, "-v", "error", "-show_entries",
                           "format=duration", "-of", "json", path],
                          capture_output=True, text=True, timeout=20).stdout
            dur = float(_json.loads(out)["format"]["duration"])
            return max(1, int(round(dur * 30)))
        except Exception:  # noqa: BLE001
            return 300

    def GetName(self):
        return self._name

    def GetClipProperty(self, key=None):
        if key is None:
            return dict(self._props)
        return self._props.get(key, "")

    def GetMetadata(self, key=None):
        return {} if key is None else ""

    def GetUniqueId(self):
        return f"mpi-{abs(hash(self._path)) % 10 ** 8}"


class MockFolder:
    def __init__(self, name):
        self._name = name
        self._clips = []
        self._subs = []

    def GetName(self):
        return self._name

    def GetClipList(self):
        return list(self._clips)

    def GetSubFolderList(self):
        return list(self._subs)

    def GetUniqueId(self):
        return f"folder-{abs(hash(self._name)) % 10 ** 8}"


class MockMediaPool:
    def __init__(self):
        self._root = MockFolder("Master")
        self._current = self._root
        self._timelines = []

    def GetRootFolder(self):
        return self._root

    def GetCurrentFolder(self):
        return self._current

    def SetCurrentFolder(self, folder):
        self._current = folder or self._root
        return True

    def AddSubFolder(self, parent, name):
        for s in parent.GetSubFolderList():
            if s.GetName() == name:
                return s
        f = MockFolder(name)
        parent._subs.append(f)
        return f

    def ImportMedia(self, paths):
        if isinstance(paths, str):
            paths = [paths]
        out = []
        for p in paths:
            if not os.path.exists(p):
                return []
            item = MockMediaPoolItem(p)
            self._current._clips.append(item)
            out.append(item)
        return out

    def CreateEmptyTimeline(self, name):
        for t in self._timelines:
            if t.GetName() == name:
                return None
        tl = MockTimeline(name)
        self._timelines.append(tl)
        return tl

    def AppendToTimeline(self, info):
        tl = _STATE.get("current_timeline")
        if tl is None:
            return []
        if not isinstance(info, list):
            info = [info]
        added = []
        for entry in info:
            if isinstance(entry, dict):
                item = entry.get("mediaPoolItem")
                track = entry.get("trackIndex", 1)
            else:
                item, track = entry, 1
            if item is None:
                continue
            ttype = "audio" if str(item.GetClipProperty("Type")).lower() == "audio" else "video"
            duration = 300
            try:
                duration = int(float(item.GetClipProperty("Frames") or 300))
            except (TypeError, ValueError):
                pass
            # An explicit duration overrides the clip's own length. Real Resolve
            # honours the placement info's duration; without this the mock
            # reported every still as its full 300-frame default and a 47s plan
            # measured 210s — a timing error a double must never paper over.
            if isinstance(entry, dict) and entry.get("duration"):
                try:
                    duration = int(entry["duration"])
                except (TypeError, ValueError):
                    pass
            if isinstance(entry, dict) and entry.get("startFrame") is not None:
                end = int(entry["startFrame"])
            else:
                end = tl._track_end(ttype, track)
            ti = MockTimelineItem(item.GetName(), end, duration, item)
            tl._add(ttype, track, ti)
            added.append(ti)
        return added


class MockTimeline:
    def __init__(self, name):
        self._name = name
        self._tracks = {"video": {1: []}, "audio": {}}
        self._markers = {}
        self._current_tc = "00:00:00:00"

    # -- tracks -----------------------------------------------------------
    def _add(self, ttype, index, item):
        self._tracks.setdefault(ttype, {}).setdefault(index, []).append(item)

    def _track_end(self, ttype, index):
        items = self._tracks.get(ttype, {}).get(index, [])
        return max((i.GetEnd() for i in items), default=0)

    def GetName(self):
        return self._name

    def SetName(self, n):
        self._name = n
        return True

    def GetStartFrame(self):
        return 0

    def GetEndFrame(self):
        ends = [self._track_end("video", k) for k in self._tracks.get("video", {})]
        return max(ends, default=0)

    def GetTrackCount(self, ttype):
        return len(self._tracks.get(ttype, {}))

    def AddTrack(self, ttype, sub=None):
        d = self._tracks.setdefault(ttype, {})
        d[max(d) + 1 if d else 1] = []
        return True

    def GetTrackName(self, ttype, index):
        return f"{ttype[:1].upper()}{index}"

    def GetIsTrackEnabled(self, ttype, index):
        return True

    def GetItemListInTrack(self, ttype, index):
        return list(self._tracks.get(ttype, {}).get(int(index), []))

    def DeleteClips(self, items, ripple=False):
        removed = 0
        for ttype, tracks in self._tracks.items():
            for idx, lst in tracks.items():
                keep = [i for i in lst if i not in items]
                removed += len(lst) - len(keep)
                tracks[idx] = keep
        return removed >= 0

    def AddMarker(self, frameId, color, name, note, duration=1, customData=""):
        self._markers[frameId] = {"color": color, "name": name, "note": note,
                                  "duration": duration, "customData": customData}
        return True

    def GetMarkers(self):
        return dict(self._markers)

    def SetCurrentTimecode(self, tc):
        self._current_tc = tc
        return True

    def GetCurrentTimecode(self):
        return self._current_tc

    def GrabStill(self):
        return {"still": True, "tc": self._current_tc}

    def DetectSceneCuts(self):
        # Mimic Resolve: write markers at each clip boundary.
        for item in self._tracks.get("video", {}).get(1, []):
            self._markers[item.GetStart()] = {"color": "Blue", "name": "cut",
                                              "note": "", "duration": 1, "customData": ""}
        return True

    def GetSetting(self, k):
        return ""

    def SetSetting(self, k, v):
        return True


class MockGallery:
    # Real Resolve names stills "<prefix><n>.jpg" for the nth still in the list,
    # it does not write "<prefix>.jpg". The mock models that exactly, because the
    # server's filename resolution has to cope with a name it did not choose.
    def ExportStills(self, stills, folder, prefix, fmt):
        os.makedirs(folder, exist_ok=True)
        if not stills:
            return False
        for n, _still in enumerate(stills):
            path = os.path.join(folder, f"{prefix}{n}.jpg")
            with open(path, "wb") as fh:
                fh.write(b"\xff\xd8\xff\xe0" + b"0" * 128 + b"\xff\xd9")
        return True

    def ImportStills(self, paths):
        return bool(paths)

    def GetCurrentStillAlbum(self):
        return self


class MockProject:
    def __init__(self, name):
        self._name = name
        self._mp = MockMediaPool()
        self._settings = {"timelineFrameRate": "30"}
        self._format = {"format": "mp4", "codec": "H264"}
        self._jobs = []
        self._job_progress = {}

    def GetName(self):
        return self._name

    def GetMediaPool(self):
        return self._mp

    def GetTimelineCount(self):
        return len(self._mp._timelines)

    def GetTimelineByIndex(self, i):
        try:
            return self._mp._timelines[i - 1]
        except IndexError:
            return None

    def GetCurrentTimeline(self):
        return _STATE.get("current_timeline")

    def SetCurrentTimeline(self, tl):
        _STATE["current_timeline"] = tl
        return True

    def GetGallery(self):
        return MockGallery()

    def GetSetting(self, k):
        return self._settings.get(k, "")

    def SetSetting(self, k, v):
        self._settings[k] = v
        return True

    def GetCurrentRenderFormatAndCodec(self):
        return dict(self._format)

    def SetCurrentRenderFormatAndCodec(self, fmt, codec):
        if codec not in ("H264", "H265", "ProRes422", "DNxHR"):
            return False
        self._format = {"format": fmt, "codec": codec}
        return True

    def GetRenderFormats(self):
        return {"mp4": "mp4", "mov": "mov", "mxf": "mxf"}

    def GetRenderCodecs(self, fmt):
        return {"H.264": "H264", "H.265": "H265", "ProRes 422": "ProRes422"}

    def GetRenderResolutions(self, fmt, codec):
        return [{"Width": 1080, "Height": 1920}, {"Width": 1920, "Height": 1080}]

    def SetRenderSettings(self, settings):
        allowed = {"SelectAllFrames", "MarkIn", "MarkOut", "TargetDir", "CustomName",
                   "ExportVideo", "ExportAudio", "FormatWidth", "FormatHeight",
                   "FrameRate", "VideoQuality", "AudioCodec"}
        if not isinstance(settings, dict) or not set(settings).issubset(allowed):
            return False
        if not settings.get("TargetDir"):
            return False
        self._render = settings
        return True

    def DeleteAllRenderJobs(self):
        self._jobs = []
        return True

    def AddRenderJob(self):
        tl = self.GetCurrentTimeline()
        if tl is None or tl.GetEndFrame() == 0:
            return ""
        job = f"job-{len(self._jobs) + 1}"
        self._jobs.append(job)
        self._job_progress[job] = 0
        return job

    def StartRendering(self, jobs=None, interactive=False):
        if not self._jobs:
            return False
        _STATE["rendering"] = True
        self._render_started = True
        return True

    def IsRenderingInProgress(self):
        return bool(_STATE.get("rendering"))

    def GetRenderJobList(self):
        return self._jobs

    def GetRenderJobStatus(self, job):
        if not getattr(self, "_render_started", False):
            return {"JobStatus": "Ready", "CompletionPercentage": 0}
        # Complete on the second poll so the waiting loop is exercised.
        _STATE["polls"] = _STATE.get("polls", 0) + 1
        if _STATE["polls"] >= 2:
            _STATE["rendering"] = False
            r = getattr(self, "_render", {})
            target = r.get("TargetDir", "")
            name = r.get("CustomName", "render")
            fmt = self._format.get("format", "mp4")
            os.makedirs(target, exist_ok=True)
            path = os.path.join(target, f"{name}.{fmt}")
            with open(path, "wb") as fh:
                fh.write(b"\x00\x00\x00\x18ftypmp42" + b"0" * 256)
            return {"JobStatus": "Complete", "CompletionPercentage": 100}
        return {"JobStatus": "Rendering", "CompletionPercentage": 50}

    def StopRendering(self):
        _STATE["rendering"] = False


class MockProjectManager:
    def __init__(self):
        self._projects = {}
        self._current = None

    def GetProjectListInCurrentFolder(self):
        return list(self._projects)

    def GetCurrentFolder(self):
        return "Master"

    def CreateProject(self, name, mediaLocationPath=None):
        if name in self._projects:
            return None
        p = MockProject(name)
        self._projects[name] = p
        self._current = p
        _STATE["current_timeline"] = None
        return p

    def LoadProject(self, name):
        p = self._projects.get(name)
        if p:
            self._current = p
        return p

    def GetCurrentProject(self):
        return self._current

    def DeleteProject(self, name):
        self._projects.pop(name, None)
        if self._current and self._current.GetName() == name:
            self._current = None
        return True

    def SaveProject(self):
        return self._current is not None


class MockResolve:
    def __init__(self):
        self._pm = MockProjectManager()

    def GetVersionString(self):
        return "21.0.4.0007"

    def GetProductName(self):
        return "DaVinci Resolve Studio"

    def GetProjectManager(self):
        return self._pm

    def Fusion(self):
        return object()

    def OpenPage(self, page):
        return page in ("media", "photo", "cut", "edit", "fusion", "color",
                        "fairlight", "deliver")

    def GetCurrentPage(self):
        return "edit"


# Shared state so the module-level `scriptapp` behaves like the real bridge.
_STATE = {"resolve": None, "current_timeline": None, "rendering": False,
          "running": True, "polls": 0}


def scriptapp(name):
    """Mirrors DaVinciResolveScript.scriptapp(): None when Resolve isn't up."""
    if not _STATE["running"]:
        return None
    if _STATE["resolve"] is None:
        _STATE["resolve"] = MockResolve()
    return _STATE["resolve"]


def reset():
    """Test helper: fresh Resolve, no projects, not running by default."""
    _STATE.clear()
    _STATE.update({"resolve": None, "current_timeline": None,
                   "rendering": False, "running": True, "polls": 0})
    MockTimelineItem._next_id = 1


def stop_resolve():
    _STATE["running"] = False
    _STATE["resolve"] = None
    _STATE["current_timeline"] = None
