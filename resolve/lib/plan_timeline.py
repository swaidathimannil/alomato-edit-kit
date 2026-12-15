"""Timeline planner — the brain of the Resolve pipeline.

Turns a creative *project.json* into a fully-specified, fully-timed
*timeline.json* that the Resolve bridge only has to execute.

Why this exists as its own pure module
--------------------------------------
The Resolve scripting API has no transactional editing. Every call is immediate
and half-applies on failure. A timeline built by 400 live API calls cannot be
unit tested, cannot be previewed, and cannot be diffed between revisions.

So all the thinking happens here, offline and dependency-free:

  * narration-driven scene timing (word anchors, not numbers)
  * per-scene asset + component resolution
  * audio cue placement from real visual events
  * ducking envelope + the music ban
  * render-path and naming determinism

The bridge is then just hands. `build_timeline(project)` is the only public
entry point and it is deterministic: same project in, byte-identical plan out.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import sys

# ---------------------------------------------------------------------------
# Constants that encode hard rules. Changing one of these changes the product.
# ---------------------------------------------------------------------------

FPS = 30
MUSIC_FORBIDDEN = True          # absolute project rule; asserted, never configured
MAX_SFX_CUES_PER_MIN = 13.0     # above this, sound becomes wallpaper
MIN_SCENE_SECONDS = 0.8         # shorter reads as a flash, not a cut
MIN_FIRST_CONTENT = 0.45        # first visual content must exist by here

# No motion floors, footage ceilings, layout-count or family-variety targets
# live here. A plan is not judged on how much of somebody's predefined motion
# vocabulary it contains or on how many composition families it touches — those
# are creative decisions, and the film is judged on the rendered result in
# critique instead. What remains are properties the RENDER needs to be correct:
# timing, assets, audio, and the two absolute studio rules.
DUCK_MARGIN_DB = 17.0           # SFX sit this far under narration at their peak
AMBIENCE_CEILING_DB = -28.0     # at most one ambience bed, and quiet

#: The component families, as the component manifests declare them. Grouping
#: metadata for the library — never a count a plan has to satisfy.
FAMILIES = (
    "footage",       # real photography / video
    "human",         # people-centred shot or silhouette
    "interface",     # product UI, dashboards, device mocks
    "data",          # charts, numbers, comparisons
    "diagram",       # process, flow, cause-effect
    "typography",    # kinetic type, headlines, quotes
    "metaphor",      # conceptual/abstract visualisation
    "brand",         # logo, end card, chapter
    "motion",        # a motion-native card (the mo-* set). Its *material* is
                     # motion; what the frame is composed as is a separate
                     # question, tracked on the card as `composition`.
)

#: The component registry, read from disk. A scene is built as motion when its
#: component declares real choreography; without this map the motion floor would
#: be checking against a label the plan gave itself.
def _load_components():
    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.dirname(os.path.dirname(here))
    d = os.path.join(root, "resolve", "fusion", "components")
    out = {}
    try:
        for name in sorted(os.listdir(d)):
            if not name.endswith(".json") or name.endswith(".docs.json") or name.endswith(".setting"):
                continue
            with open(os.path.join(d, name), encoding="utf-8") as fh:
                data = json.load(fh)
            out[data.get("id") or name[:-5]] = data
    except OSError:
        pass
    return out


COMPONENTS = _load_components()

ISO_RE = re.compile(r"^(\d{1,2}):(\d{2}):(\d{2})[:;](\d{1,3})$")


class PlanError(ValueError):
    """A project that cannot be planned. Always names the scene and the fix."""


# ---------------------------------------------------------------------------
# Timecode helpers — Resolve works in frames; creatives think in seconds.
# ---------------------------------------------------------------------------

def sec_to_frame(seconds: float, fps: int = FPS) -> int:
    return int(round(seconds * fps))


def frame_to_sec(frame: int, fps: int = FPS) -> float:
    return round(frame / float(fps), 4)


def parse_timecode(tc: str, fps: int = FPS) -> float:
    """'00:00:14:03' -> seconds. Accepts `;` for drop-frame notation."""
    m = ISO_RE.match(tc.strip())
    if not m:
        raise PlanError(f"'{tc}' is not a timecode (use HH:MM:SS:FF).")
    h, mi, s, ff = m.groups()
    return int(h) * 3600 + int(mi) * 60 + int(s) + int(ff or 0) / float(fps)


def to_timecode(seconds: float, fps: int = FPS) -> str:
    total = sec_to_frame(seconds, fps)
    f = total % fps
    total //= fps
    s = total % 60
    total //= 60
    mi = total % 60
    h = total // 60
    return f"{h:02d}:{mi:02d}:{s:02d}:{f:02d}"


# ---------------------------------------------------------------------------
# Narration → word anchors
# ---------------------------------------------------------------------------

def _normalise_word(w: str) -> str:
    return re.sub(r"[^\w\u0d00-\u0d7f]", "", w.lower())


def build_anchor_index(words):
    """[(word, start, end)] -> {word: [start, ...]}.

    Malayalam is included in the accepted range so anchors work for ml scripts.
    """
    idx = {}
    for w in words or []:
        # The aligner emits {"text", "start", "end"}; some callers use
        # {"word", ...}. Accepting only one silently produced an EMPTY anchor
        # index, so every {"word": ...} anchor failed to resolve and the whole
        # plan was rejected — a contract mismatch that looked like bad data.
        key = _normalise_word(str(w.get("word") or w.get("text") or ""))
        if not key:
            continue
        idx.setdefault(key, []).append(float(w.get("start", 0.0)))
    for k in idx:
        idx[k].sort()
    return idx


def resolve_anchor(at, anchors, scene_id, narration_end):
    """Resolve a scene's `at` into a start time in seconds.

    Accepted forms, in order of durability across a re-record:

      {"word": "gap"}                       # best: survives new audio
      {"word": "gap", "from": 14.0}         # word, but only after 14s
      {"anchor": "turn", "offset": -0.2}    # named anchor in project.anchors
      {"seconds": 12.4}                     # last resort, breaks on re-record
    """
    if isinstance(at, (int, float)):
        return float(at)

    if not isinstance(at, dict):
        raise PlanError(
            f'scene "{scene_id}": `at` must be an object like {{"word": "gap"}}, '
            f"got {type(at).__name__}."
        )

    if "seconds" in at:
        t = float(at["seconds"])
    elif "word" in at:
        key = _normalise_word(str(at["word"]))
        starts = anchors.get(key)
        if not starts:
            near = _closest_words(key, anchors)
            raise PlanError(
                f'scene "{scene_id}": the word "{at["word"]}" is not in the '
                f"narration{(' — closest: ' + ', '.join(near)) if near else ''}. "
                f"Anchors must be spoken words, or use {{\"seconds\": <n>}}."
            )
        floor = float(at.get("from", 0.0))
        candidates = [s for s in starts if s >= floor - 1e-6]
        if not candidates:
            raise PlanError(
                f'scene "{scene_id}": "{at["word"]}" is spoken, but not after '
                f'{floor}s. Move `from`, or pick a later occurrence.'
            )
        t = candidates[0]
        t += float(at.get("offset", 0.0))
    elif "anchor" in at:
        raise PlanError(
            f'scene "{scene_id}": named anchor "{at["anchor"]}" was not resolved '
            f"before this call — pass project['anchors'] to build_timeline()."
        )
    else:
        raise PlanError(
            f'scene "{scene_id}": `at` needs one of "word", "seconds" or "anchor".'
        )

    return max(0.0, min(t, narration_end if narration_end else t))


def _closest_words(word, anchors, n=3):
    def dist(a, b):
        # cheap edit distance; good enough for "did you mean"
        prev = list(range(len(b) + 1))
        for i, ca in enumerate(a, 1):
            cur = [i]
            for j, cb in enumerate(b, 1):
                cur.append(min(prev[j] + 1, cur[j - 1] + 1,
                               prev[j - 1] + (ca != cb)))
            prev = cur
        return prev[-1]

    ranked = sorted(anchors, key=lambda w: dist(word, w))[:n]
    return [w for w in ranked if dist(word, w) <= max(2, len(word) // 2)]


# ---------------------------------------------------------------------------
# Duration & scene timing
# ---------------------------------------------------------------------------

def scene_durations(scenes, narration_end, tail=0.0):
    """Assign start/end to every scene.

    Each scene's `hold` is a *minimum*. The real duration is the gap to the next
    scene's anchor, so narration drives the cut and an overlapping anchor cannot
    produce a negative duration. The last scene extends to narration_end + tail.
    """
    out = []
    for i, s in enumerate(scenes):
        start = float(s["_start"])
        if i + 1 < len(scenes):
            nxt = float(scenes[i + 1]["_start"])
            # A scene shorter than the minimum must NOT be extended over the
            # next one. Doing that silently put two scenes on the same track at
            # once: the later clip covers the earlier scene's final frames, so
            # the film loses the end of an idea and nobody is told. Reject it and
            # say which two anchors are too close together.
            if nxt - start < MIN_SCENE_SECONDS - 1e-6:
                raise PlanError(
                    f'scenes "{s.get("id")}" and "{scenes[i + 1].get("id")}" start '
                    f'{nxt - start:.2f}s apart, under the {MIN_SCENE_SECONDS}s '
                    f"minimum. Merge them, or move one anchor to a different "
                    f"spoken word — do not lower the minimum."
                )
            end = nxt
        else:
            end = max(narration_end + tail, start + MIN_SCENE_SECONDS)
        out.append((start, end))
    return out


# ---------------------------------------------------------------------------
# Audio: cue placement, ducking, music ban
# ---------------------------------------------------------------------------

def _find_library_root():
    """Find the directory that holds `library/sfx/catalog.json`.

    This file lives in two layouts: the kit (`<root>/resolve/lib/`) and an
    install (`<root>/mcp/lib/`). Guessing `../../..` is right for the first and
    wrong for the second, so probe the candidates and keep the first that holds
    the catalog. Falling back to the kit layout keeps the error message useful
    when nothing is found.
    """
    here = os.path.dirname(os.path.abspath(__file__))          # .../lib
    candidates = [
        os.path.dirname(os.path.dirname(here)),                # kit: <root>
        os.path.dirname(here),                                 # install: <root>
        os.environ.get("ALO_RESOLVE_HOME") or "",              # explicit override
        os.path.dirname(os.path.dirname(os.path.dirname(here))),
    ]
    for c in candidates:
        if c and os.path.exists(os.path.join(c, "library", "sfx", "catalog.json")):
            return c
    return os.path.dirname(os.path.dirname(here))


ROOT = _find_library_root()


def _sfx_catalog():
    """Load library/sfx/catalog.json (the only sounds this brand may use)."""
    path = os.path.join(ROOT, "library", "sfx", "catalog.json")
    if not os.path.exists(path):
        return {"entries": []}
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def _cue_sound(cue, catalog, sid, ev):
    """Resolve one cue to a catalog entry: by id, by name, or by category.

    A cue that names a category is a preference, not a sound. Leaving `file`
    empty produced a timeline that *claimed* eight cues and played none — the
    mix was silent and nothing failed. Picking the quietest fitting entry from
    the named category (or the first, deterministically) turns the preference
    into a real sound, and the plan then carries its file and licence.
    """
    entries = catalog.get("entries") or []
    q = cue.get("sfx") or cue.get("id")
    if q:
        hit = next((e for e in entries if e.get("id") == q), None) or \
              next((e for e in entries if q in (e.get("aliases") or [])), None)
        if not hit:
            raise PlanError(
                f'sfx cue in "{sid}": no catalog entry "{q}". Run '
                f"`npm run sfx -- search` and use a real id."
            )
        return hit
    kind = (cue.get("category") or "").lower()
    pool = [e for e in entries if (e.get("category") or "").lower() == kind]
    if not pool:
        raise PlanError(
            f'sfx cue in "{sid}": no catalog entry in category "{kind}". '
            f"Available: {', '.join(sorted({e.get('category','?') for e in entries}))}."
        )
    # Deterministic: the entry whose level is closest to the cue's, then id.
    want = float(cue.get("gain_db", -18.0))
    pool.sort(key=lambda e: (abs(float(e.get("gain", -18.0)) - want), e.get("id", "")))
    return pool[0]


def plan_audio(scenes, cues, narration):
    """Turn `project.sfx.cues` into placed, level-annotated cues + a mix spec.

    A cue is anchored to a *visual event*, not to a scene start: the agent names
    the scene and the event (`"message-arrives"`), and the planner maps it to the
    scene's actual event offset so it never lands 400 ms off the cut.
    """
    by_scene = {s["id"]: s for s in scenes}
    catalog = _sfx_catalog()
    placed = []
    for c in cues or []:
        sid = c.get("scene")
        if sid not in by_scene:
            raise PlanError(
                f'sfx cue "{c.get("id", "?")}" points at scene "{sid}", which '
                f"does not exist. Known scenes: {', '.join(by_scene)}."
            )
        sc = by_scene[sid]
        events = sc.get("events") or {}
        ev = c.get("event")
        if ev and ev in events:
            offset = float(events[ev])
        elif ev:
            raise PlanError(
                f'sfx cue in "{sid}": event "{ev}" is not declared. Declare it in '
                f'scene.events = {{"{ev}": 0.4}} so the cue can be synchronised.'
            )
        else:
            offset = float(c.get("offset", 0.0))

        t = round(sc["start"] + offset, 3)
        if not (sc["start"] - 1e-6 <= t <= sc["end"] + 1e-6):
            raise PlanError(
                f'sfx cue "{c.get("id")}" lands at {t}s, outside scene "{sid}" '
                f"({sc['start']}–{sc['end']}s). Fix the event offset."
            )
        kind = (c.get("category") or "ui").lower()
        if kind in ("music", "bed", "loop", "song", "score"):
            raise PlanError(
                f'sfx cue "{c.get("id")}" is category "{kind}". Background music '
                f"is forbidden in this brand — narration and designed effects only."
            )
        entry = _cue_sound(c, catalog, sid, ev)
        sound = entry.get("file")
        if sound and not os.path.exists(os.path.join(ROOT, "library", "sfx", sound)):
            raise PlanError(
                f'sfx cue in "{sid}": catalog entry "{entry.get("id")}" points at '
                f"a missing file ({sound}). Re-fetch it with `npm run sfx -- fetch`."
            )
        placed.append({
            "id": c.get("id") or f'{sid}-{ev or len(placed)}',
            "file": c.get("file") or sound,
            "sound": entry.get("id"),
            "licence": entry.get("licence") or entry.get("license"),
            "scene": sid,
            "event": ev,
            "t": t,
            "frame": sec_to_frame(t),
            "category": kind,
            "gain_db": float(c.get("gain_db", entry.get("gain", -18.0))),
            "duration": float(c.get("duration", 0.0)),
        })

    placed.sort(key=lambda x: x["t"])

    duration = float(narration.get("duration", 0.0))
    per_min = len(placed) / (duration / 60.0) if duration else 0.0
    if per_min > MAX_SFX_CUES_PER_MIN:
        raise PlanError(
            f"{len(placed)} cues in {duration:.1f}s is {per_min:.1f}/min; the "
            f"ceiling is {MAX_SFX_CUES_PER_MIN:.0f}/min. Cut the cue list to the "
            f"events a viewer would actually notice."
        )

    # Ducking envelope: dip under speech, recover in pauses. Computed here so the
    # mix is reproducible and the music ban is provable from the artefact.
    words = narration.get("words") or []
    speech = [(float(w.get("start", 0)), float(w.get("end", 0))) for w in words]
    return {
        "cues": placed,
        "cueCount": len(placed),
        "cuesPerMinute": round(per_min, 2),
        "music": {"present": False, "enforced": MUSIC_FORBIDDEN},
        "duck": {
            "marginDb": DUCK_MARGIN_DB,
            "speechWindows": [[round(a, 3), round(b, 3)] for a, b in speech][:4000],
            "attackMs": 90,
            "releaseMs": 260,
        },
        "ambienceCeilingDb": AMBIENCE_CEILING_DB,
    }


# ---------------------------------------------------------------------------
# Variety analysis — the structural antidote to "twenty identical slides"
# ---------------------------------------------------------------------------

#: Studio direction: no people appear on screen in this brand's films. The
#: `human` family therefore cannot be satisfied by any legitimate asset, and a
#: plan that uses it is asking for a person who must not be there. Refused here
#: rather than left to the agent's memory.
FORBIDDEN_FAMILIES = ("human",)

#: Families that are *drawn* from primitives. A scene in one of these is a
#: graphic unless it also carries real media.
DRAWN_FAMILIES = ("typography", "data", "diagram", "metaphor", "brand")


# (analyse_realism and analyse_variety were removed with the rework: a plan
#  is no longer scored on motion shares, footage shares, layout counts or
#  family runs. What a film shows is a creative decision; the rendered film
#  is judged in critique.)


# ---------------------------------------------------------------------------
# Transition language
# ---------------------------------------------------------------------------

TRANSITIONS = {
    # name: (frames, intent)  — duration is in frames, not seconds: a cut is
    # frame-accurate or it is not a cut.
    "cut": (0, "hard cut — the default, and almost always the strongest"),
    "dissolve": (12, "time passing, or two ideas becoming one"),
    "dip": (16, "a chapter turning; use sparingly"),
    "wipe": (14, "a hard change of place or system"),
    "push": (18, "momentum between two parts of one idea"),
    "zoom": (16, "emphasis into a number or a detail"),
    "blur": (20, "between two different media (footage → interface)"),
    "match": (0, "a cut on a matched shape — the most professional option"),
    # `form` is the brand transition: the seed closes over the outgoing scene and
    # opens onto the incoming one, so the change of concept is carried by the
    # identity rather than by a geometric wipe. It exists on both engines;
    # keeping it out of this table made the two engines disagree about the
    # language they were sharing.
    "form": (20, "the brand form carries the change of concept"),
}


def plan_transition(scene, prev_scene, index):
    """Pick and validate the transition into `scene`."""
    raw = scene.get("transition") or ("cut" if index else "cut")
    # Engine A writes transitions as "form:up:0.85" — kind, direction, seconds.
    name = str(raw).split(":")[0].lower()
    if name not in TRANSITIONS:
        raise PlanError(
            f'scene "{scene["id"]}": transition "{name}" is not in the language '
            f"({', '.join(TRANSITIONS)})."
        )
    frames, intent = TRANSITIONS[name]
    if name == "match" and not (prev_scene and scene.get("matchOn")):
        raise PlanError(
            f'scene "{scene["id"]}": "match" needs a `matchOn` description of the '
            f"shared shape, and a preceding scene to match."
        )
    return {"type": name, "frames": frames, "duration": frame_to_sec(frames), "intent": intent}


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def build_timeline(project, available_assets=None, available_comps=None):
    """project.json -> timeline.json. Deterministic and offline.

    `available_assets` / `available_comps`: optional sets used to verify that a
    scene references something which actually exists on disk. When omitted the
    check is skipped (useful for pure planning tests).
    """
    if not isinstance(project, dict):
        raise PlanError("project must be a dict (project.json).")

    slug = project.get("slug")
    if not slug or not re.match(r"^[a-z0-9][a-z0-9-]*$", str(slug)):
        raise PlanError(
            f"project.slug must be lowercase-with-dashes, got {slug!r}."
        )

    # A direction is authored per project (projects/<slug>/direction.json, or an
    # inline project["direction"] object). There is no preset library to pick
    # from and no id to validate against: the plan carries its own decisions or
    # it carries none, and none is legitimate (brand defaults).
    direction = project.get("direction")
    if direction is not None and not isinstance(direction, dict):
        raise PlanError("project.direction must be an object (the authored creative direction).")

    # Four formats, not two. Vertical, landscape, square and 4:5 portrait are
    # all real delivery targets; a gate that only understands two of them
    # silently refuses every square or portrait film.
    FORMATS = {
        "vertical": (1080, 1920), "9:16": (1080, 1920),
        "landscape": (1920, 1080), "16:9": (1920, 1080),
        "square": (1080, 1080), "1:1": (1080, 1080),
        "portrait": (1080, 1350), "4:5": (1080, 1350),
    }
    fmt = project.get("format", "vertical")
    size = FORMATS.get(fmt)
    if not size:
        raise PlanError(
            f'format must be one of {", ".join(sorted(FORMATS))}, got {fmt!r}.'
        )
    # An explicit width/height wins, so a plan that states its own frame is
    # believed over the label it gives it.
    width = int(project.get("width") or size[0])
    height = int(project.get("height") or size[1])

    narration = project.get("narration") or {}
    if not narration.get("duration"):
        raise PlanError(
            "project.narration.duration is required — the audio is the clock. "
            "Run the audio analysis first; do not estimate from word count."
        )
    narration_end = float(narration["duration"])

    anchors = build_anchor_index(narration.get("words"))
    named = project.get("anchors") or {}

    scenes_in = project.get("scenes") or []
    if not scenes_in:
        raise PlanError("project.scenes is empty.")

    # ---- 1. resolve anchors into start times ------------------------------
    work = []
    seen_ids = set()
    for s in scenes_in:
        sid = s.get("id")
        if not sid:
            raise PlanError("every scene needs an `id`.")
        if sid in seen_ids:
            raise PlanError(f'duplicate scene id "{sid}".')
        seen_ids.add(sid)

        at = s.get("at")
        if at is None:
            raise PlanError(f'scene "{sid}" has no `at` anchor.')
        if isinstance(at, dict) and "anchor" in at and at["anchor"] in named:
            t = float(named[at["anchor"]]) + float(at.get("offset", 0.0))
        else:
            t = resolve_anchor(at, anchors, sid, narration_end)

        work.append({**s, "_start": round(max(0.0, t), 4)})

    work.sort(key=lambda s: s["_start"])
    starts = [s["_start"] for s in work]
    if len(set(starts)) != len(starts):
        dupes = sorted({s for s in starts if starts.count(s) > 1})
        raise PlanError(
            f"two scenes start at the same time ({dupes}s). Every scene needs its "
            f"own spoken anchor, or the second one is invisible."
        )
    if starts[0] > MIN_FIRST_CONTENT:
        raise PlanError(
            f"the first scene starts at {starts[0]}s; content must exist by "
            f"{MIN_FIRST_CONTENT}s or the opening is dead air."
        )

    spans = scene_durations(work, narration_end, tail=float(project.get("tail", 0.4)))

    # ---- 2. scenes, with asset + component checks -------------------------
    scenes = []
    prev = None
    for i, (s, (start, end)) in enumerate(zip(work, spans)):
        sid = s["id"]
        dur = end - start
        if dur < MIN_SCENE_SECONDS - 1e-6:
            raise PlanError(
                f'scene "{sid}" would last {dur:.2f}s (< {MIN_SCENE_SECONDS}s) — '
                f"it will read as a flash. Move its anchor later or drop it."
            )

        family = s.get("family", "typography")
        if family in FORBIDDEN_FAMILIES:
            raise PlanError(
                f'scene "{sid}": the "{family}" family is not permitted in this '
                f"brand — no people appear on screen. Use the trace of a person "
                f"instead: the room they left, the desk still lit, the phone "
                f"face-up."
            )

        asset = s.get("asset")
        source = s.get("source")
        comp = s.get("component")

        # `footage` means REAL acquired media, not a graphic that looks like it.
        # A component cannot satisfy it: a scene that claims footage must carry
        # the file it claims, or the render draws over black.
        if family == "footage" and not asset:
            raise PlanError(
                f'scene "{sid}" is family "footage" but has no `asset`. Real '
                f"footage cannot be replaced by a component — acquire a file "
                f"with the asset tools, or stop claiming footage for this scene."
            )
        if source and source not in ("narration", "sfx", "mix", "generated", "footage"):
            raise PlanError(
                f'scene "{sid}": unknown source "{source}".'
            )
        if available_assets is not None and asset and asset not in available_assets:
            raise PlanError(
                f'scene "{sid}" references asset "{asset}", which is not in the '
                f"asset manifest. Run the acquisition step first."
            )
        if available_comps is not None and comp and comp not in available_comps:
            raise PlanError(
                f'scene "{sid}" references component "{comp}", which does not '
                f"exist in resolve/fusion/components/."
            )

        tr = plan_transition(s, prev, i)

        scenes.append({
            "index": i,
            "id": sid,
            "family": family,
            # Legacy plans may carry a composition label; pass it through
            # unchanged. Nothing audits it.
            "composition": s.get("composition"),
            "card": s.get("card"),
            "component": comp,
            "asset": asset,
            "start": round(start, 3),
            "end": round(end, 3),
            "duration": round(dur, 3),
            "startFrame": sec_to_frame(start),
            "frames": sec_to_frame(end) - sec_to_frame(start),
            "transition": tr,
            "events": s.get("events") or {},
            "text": s.get("text"),
            "notes": s.get("notes"),
        })
        prev = s

    # ---- 3. audio --------------------------------------------------------
    audio = plan_audio(scenes, (project.get("sfx") or {}).get("cues"), narration)

    # ---- 4. creative judgement lives elsewhere ---------------------------
    # No plan-level motion floor, footage ceiling, layout count or family run
    # is enforced here. What each scene shows is a creative decision; the
    # rendered film is judged in critique, by a creative director's standard.

    # ---- 5. render + determinism ----------------------------------------
    render = {
        "width": width,
        "height": height,
        "fps": FPS,
        "totalFrames": sec_to_frame(max((s["end"] for s in scenes), default=0)),
        "format": "mp4",
        "codec": "H264",
        "quality": "Best",
        "audioCodec": "aac",
        "audioSampleRate": 48000,
        "durationSeconds": round(max((s["end"] for s in scenes), default=0), 3),
    }

    canon = json.dumps(
        {"slug": slug, "scenes": [(s["id"], s["start"], s["family"]) for s in scenes]},
        sort_keys=True, separators=(",", ":"),
    )
    plan_hash = hashlib.sha256(canon.encode("utf-8")).hexdigest()[:16]

    return {
        "schema": 2,
        "kind": "alo-resolve-timeline",
        "slug": slug,
        "title": project.get("title") or slug,
        "format": fmt,
        "fps": FPS,
        "planHash": plan_hash,
        "direction": direction,
        "scenes": scenes,
        "audio": audio,
        "render": render,
        "narration": {
            "file": narration.get("file"),
            "duration": narration_end,
            "words": len(narration.get("words") or []),
        },
    }


# ---------------------------------------------------------------------------
# Convenience: plan straight from a project directory
# ---------------------------------------------------------------------------

def build_from_dir(project_dir):
    """Read `<dir>/project.json` (+ asset manifest) and return the plan.

    Engine B projects carry `project.json`. Engine A — Hyperframes, the default
    engine — carries `plan.json`. This reader accepts either, so shared checks
    (timing, assets, audio) run on one definition instead of two.
    """
    pj = os.path.join(project_dir, "project.json")
    plan_path = os.path.join(project_dir, "plan.json")
    if os.path.exists(pj):
        with open(pj, encoding="utf-8") as fh:
            project = json.load(fh)
    elif os.path.exists(plan_path):
        with open(plan_path, encoding="utf-8") as fh:
            plan = json.load(fh)
        # Engine A scenes use `card`; map to the `component` the analysers read,
        # and give the audit the measured numbers it needs rather than defaults.
        scenes = []
        for sc in plan.get("scenes") or []:
            sc = dict(sc)
            sc.setdefault("slug", plan.get("project"))
            sc.setdefault("component", sc.get("card"))
            # Engine A files its media under data.media; the shared checks read
            # `asset`. Without this an Engine A film with photographs looked
            # like a film with no media at all.
            d = sc.get("data") or {}
            if not sc.get("asset") and d.get("media"):
                sc["asset"] = d["media"]
            if sc.get("card") and not sc.get("family"):
                sc["family"] = "motion" if str(sc["card"]).startswith("mo-") else None
            # Carry the card's compositional shape through unchanged.
            if sc.get("card") and not sc.get("composition"):
                try:
                    with open(os.path.join(os.path.dirname(os.path.dirname(
                            os.path.dirname(os.path.abspath(__file__)))),
                            "library", "card-meta.json"), encoding="utf-8") as fh:
                        _meta = json.load(fh).get(sc["card"]) or {}
                    if _meta.get("composition"):
                        sc["composition"] = _meta["composition"]
                except OSError:
                    pass
            scenes.append(sc)
        project = {
            "slug": plan.get("project"),
            "format": plan.get("format"),
            "width": plan.get("width"), "height": plan.get("height"),
            "duration": plan.get("duration"),
            "direction": plan.get("direction"),
            "scenes": scenes,
        }
        # A silent Engine A film has no narration track, but the audit still
        # needs a clock. The plan's own duration is that clock.
        if plan.get("duration"):
            project["narration"] = {"duration": plan.get("duration")}
    else:
        raise PlanError(f"neither {pj} nor {plan_path} exists.")

    assets = None
    manifest = os.path.join(project_dir, "assets", "manifest.json")
    if os.path.exists(manifest):
        with open(manifest, encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict) and "assets" in data:
            data = data["assets"]
        # Both keys, not one-or-the-other: Engine A scenes reference media by
        # path (`file`), Engine B scenes reference it by name (`name`). Taking
        # only the first key present made one engine's assets invisible to the
        # other engine's existence check.
        assets = set()
        for a in data:
            if not isinstance(a, dict):
                continue
            for k in ("file", "name", "id"):
                if a.get(k):
                    assets.add(a[k])
        assets.discard(None)

    return build_timeline(project, available_assets=assets)


# ---------------------------------------------------------------------------
# CLI — plan a project from the shell
# ---------------------------------------------------------------------------

def _cli(argv=None):
    """Plan a project directory and print a summary.

        python3 resolve/lib/plan_timeline.py projects/<slug>          # plan + write
        python3 resolve/lib/plan_timeline.py projects/<slug> --check  # validate only
        python3 resolve/lib/plan_timeline.py projects/<slug> --json   # print the plan
    """
    import argparse

    ap = argparse.ArgumentParser(
        description="Turn a project directory into a Resolve timeline plan.",
        allow_abbrev=False)
    ap.add_argument("project", help="project directory containing project.json")
    ap.add_argument("--check", action="store_true",
                    help="validate and summarise, write nothing")
    ap.add_argument("--json", action="store_true", help="print the plan JSON")
    ap.add_argument("--out", default="timeline.json",
                    help="output file inside the project (default: timeline.json)")
    args = ap.parse_args(argv)

    if not os.path.isdir(args.project):
        print(f"Not a directory: {args.project}", file=sys.stderr)
        return 2
    try:
        plan = build_from_dir(args.project)
    except PlanError as e:
        # A rejected plan is a real answer, not a crash. Print it plainly: the
        # message names the scene and what to do about it.
        print(f"PLAN REJECTED\n  {e}", file=sys.stderr)
        return 1

    if args.json:
        # --json is a machine interface: it must emit the plan and nothing else,
        # or every caller has to strip the human summary before parsing it.
        print(json.dumps(plan, indent=2, ensure_ascii=False))
        return 0

    longest = max((s["duration"] for s in plan["scenes"]), default=0)
    print(f'{plan["slug"]}  ·  {plan["title"]}')
    dirn = plan.get("direction") or {}
    col = dirn.get("colour") or {}
    print(f'  direction  {(col.get("background") or dirn.get("world") or "(brand defaults)")[:64]}')
    print(f'  format     {plan["format"]} · {plan["render"]["width"]}x'
          f'{plan["render"]["height"]} @ {plan["fps"]}fps')
    print(f'  duration   {plan["render"]["durationSeconds"]}s '
          f'({plan["render"]["totalFrames"]} frames) · narration '
          f'{plan["narration"]["duration"]}s')
    print(f'  scenes     {len(plan["scenes"])} · longest {longest:.2f}s')
    print(f'  audio      {len(plan["audio"]["cues"])} cues · music: '
          f'{"PRESENT — FORBIDDEN" if plan["audio"]["music"]["present"] else "none"}')
    print(f'  hash       {plan["planHash"]}')

    if args.check:
        print("\nvalid · nothing written")
        return 0
    out = args.out if os.path.isabs(args.out) else os.path.join(args.project, args.out)
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(plan, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    print(f"\nwrote {out}")
    return 0


if __name__ == "__main__":
    sys.exit(_cli())
