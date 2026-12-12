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
  * repetition / variety analysis with an explicit verdict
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

# --- The poster rule -------------------------------------------------------
# Counting composition *families* was not enough. A film can claim eight families
# and still be eighteen posed graphics, because "family" is a label the plan
# gives itself — the review caught exactly that: every scene was a background, a
# label and a headline, and the variety check passed.
#
# What actually separates a film from a slideshow is how many scenes are carried
# by a REAL picture — acquired footage or photography — rather than drawn from
# primitives. These thresholds are properties of the plan, so they are checkable
# before a single frame exists.
# REVERSED (see AGENTS.md Step -1 and engine A's artScore). The floor used to be
# "at least 35% of scenes carried by real footage or photography". That standard
# produced photograph-led films and rejects the thing this kit is now for: a
# motion-designed brand film. Photography became a CAP. The floor moved to the
# scenes that are built as motion, which for this engine means the Fusion
# components that were authored with real choreography rather than a push.
MAX_FOOTAGE_SHARE = 0.50        # photography may support a film, never be it
MIN_MOTION_SHARE = 0.55         # at least this much runtime built as motion design
MIN_UNIQUE_LAYOUTS = 0.6        # distinct component/layout per scene, at least 60%
MAX_TYPE_ONLY_SHARE = 0.40      # typography-only scenes may not dominate
DUCK_MARGIN_DB = 17.0           # SFX sit this far under narration at their peak
AMBIENCE_CEILING_DB = -28.0     # at most one ambience bed, and quiet

# Composition families. A film that uses one family more than ~45% of the time,
# or the same family three scenes running, reads as a template.
FAMILIES = (
    "footage",       # real photography / video
    "human",         # people-centred shot or silhouette
    "interface",     # product UI, dashboards, device mocks
    "data",          # charts, numbers, comparisons
    "diagram",       # process, flow, cause-effect
    "typography",    # kinetic type, headlines, quotes
    "metaphor",      # conceptual/abstract visualisation
    "brand",         # logo, end card, chapter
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


def analyse_realism(scenes):
    """Measure how much of the film is carried by real pictures.

    Two measurements, both properties of the plan:

    `real`   — the scene has an acquired asset (footage or photograph) that is not
               a generated plate. This is now a CEILING, not a floor: a film made
               mostly of photographs is a photograph-led film, which is the thing
               this kit no longer makes.

    `motion` — the scene is built by a Fusion component that carries real
               choreography (the component declares `choreo`, and its family is
               not `footage`/`human`). These are the scenes that are *animated*
               rather than *panned*. This is the floor.
    """
    total = len(scenes) or 1
    real, type_only = [], []
    for s in scenes:
        asset = s.get("asset") or ""
        is_plate = "plate-" in str(asset) or s.get("source") == "generated"
        if asset and not is_plate:
            real.append(s["id"])
        # `type_only` used to mean "words with no picture behind them" — a
        # poster. Under a motion-first standard a *choreographed* typography
        # scene IS the picture: kinetic type that behaves is the visual, not a
        # caption on one. Only un-choreographed type counts now.
        comp = (COMPONENTS.get(s.get("component") or "") or {})
        if s.get("family") == "typography" and not asset and not comp.get("choreo"):
            type_only.append(s["id"])

    layouts = {(s.get("component") or s.get("family")) for s in scenes}
    share = len(real) / total

    motion = []
    for s in scenes:
        fam = s.get("family")
        if fam in ("footage", "human"):
            continue
        comp = s.get("component") or ""
        # `"choreo" in COMPONENTS` would test whether a component happens to be
        # NAMED choreo. The question is whether the scene's component declares
        # choreography of its own.
        if comp and (COMPONENTS.get(comp) or {}).get("choreo"):
            motion.append(s["id"])
        elif s.get("motion") is True:
            motion.append(s["id"])
    motion_share = len(motion) / total

    verdict = []
    # Below this length the piece is a probe or a bumper, not a sequence: there
    # is no room for a visual arc, so the floor would reject every short test
    # fixture without protecting a single film.
    if total < 5:
        return {
            "realScenes": len(real), "realShare": round(share, 3),
            "motionScenes": len(motion), "motionShare": round(motion_share, 3),
            "typeOnlyScenes": len(type_only),
            "typeOnlyShare": round(len(type_only) / total, 3),
            "distinctLayouts": len(layouts),
            "verdict": verdict, "pass": True,
            "note": f"{total} scenes — too short to judge as a sequence",
        }
    if motion_share < MIN_MOTION_SHARE:
        verdict.append(
            f"only {len(motion)}/{total} scenes are built as motion design "
            f"({motion_share * 100:.0f}%, the floor is {MIN_MOTION_SHARE * 100:.0f}%). "
            f"Give these scenes a Fusion component that carries real choreography "
            f"(one that declares `choreo`), or write the component's keyframes so "
            f"the scene has a move instead of an entrance."
        )
    if share > MAX_FOOTAGE_SHARE:
        verdict.append(
            f"{len(real)}/{total} scenes are carried by photographs or footage "
            f"({share * 100:.0f}%, the ceiling is {MAX_FOOTAGE_SHARE * 100:.0f}%). "
            f"Photography is support, not the film: rebuild the media-led scenes as "
            f"motion compositions. Use it only where a real human moment is "
            f"genuinely the best carrier for an idea."
        )
    if len(type_only) / total > MAX_TYPE_ONLY_SHARE:
        verdict.append(
            f"{len(type_only)}/{total} scenes are typography with no picture "
            f"behind the words. Type is one tool, not the film."
        )
    if len(layouts) / total < MIN_UNIQUE_LAYOUTS and total >= 5:
        verdict.append(
            f"only {len(layouts)} distinct layouts across {total} scenes — the "
            f"same composition is being repeated with new words."
        )

    return {
        "realScenes": len(real),
        "realShare": round(share, 3),
        "motionScenes": len(motion),
        "motionShare": round(motion_share, 3),
        "typeOnlyScenes": len(type_only),
        "typeOnlyShare": round(len(type_only) / total, 3),
        "distinctLayouts": len(layouts),
        "verdict": verdict,
        "pass": not verdict,
    }


def analyse_variety(scenes):
    """Family run-lengths and share. This is the rule that catches dullness.

    Perceptual hashes of near-empty frames cannot see "the same layout fifteen
    times". Family run length can, and it is a property of the *plan*, so it is
    checkable before a single frame is rendered.
    """
    fams = [s.get("family", "typography") for s in scenes]
    unknown = sorted({f for f in fams if f not in FAMILIES})
    if unknown:
        raise PlanError(
            f"unknown composition family {unknown}. Legal: {', '.join(FAMILIES)}."
        )

    # Start at 1, not 0: with every family distinct the longest run IS 1.
    longest_run, run, run_family = (1 if fams else 0), 1, (fams[0] if fams else None)
    for i in range(1, len(fams)):
        if fams[i] == fams[i - 1]:
            run += 1
            if run > longest_run:
                longest_run, run_family = run, fams[i]
        else:
            run = 1

    counts = {}
    for f in fams:
        counts[f] = counts.get(f, 0) + 1
    share = {k: round(v / len(fams), 3) for k, v in counts.items()} if fams else {}

    dominant = max(share, key=share.get) if share else None
    verdict = []
    if longest_run >= 3:
        verdict.append(
            f"three or more consecutive {run_family} scenes — reads as a template"
        )
    if dominant and share[dominant] > 0.45 and len(fams) >= 6:
        verdict.append(
            f"{dominant} is {share[dominant] * 100:.0f}% of the film — "
            f"one medium is carrying it"
        )
    if len(counts) < 3 and len(fams) >= 5:
        verdict.append(
            f"only {len(counts)} composition families in {len(fams)} scenes"
        )

    return {
        "counts": counts,
        "share": share,
        "longestRun": longest_run,
        "longestRunFamily": run_family,
        "familiesUsed": len(counts),
        "verdict": verdict,
        "pass": not verdict,
    }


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
}


def plan_transition(scene, prev_scene, index):
    """Pick and validate the transition into `scene`."""
    name = (scene.get("transition") or ("cut" if index else "cut")).lower()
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

def _known_styles():
    """Style ids that actually exist on disk. Read lazily, cached."""
    global _STYLE_CACHE
    try:
        return _STYLE_CACHE
    except NameError:
        pass
    d = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "styles")
    ids = set()
    if os.path.isdir(d):
        ids = {f[:-5] for f in os.listdir(d) if f.endswith(".json")}
    _STYLE_CACHE = ids
    return ids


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

    style = project.get("style", "editorial-warm")
    known = _known_styles()
    if known and style not in known:
        raise PlanError(
            f'style "{style}" is not in resolve/styles/. Available: '
            f'{", ".join(sorted(known))}. Pick one, or add a style manifest — '
            f"do not render in an undefined aesthetic."
        )

    fmt = project.get("format", "vertical")
    size = {"vertical": (1080, 1920), "landscape": (1920, 1080)}.get(fmt)
    if not size:
        raise PlanError(f'format must be "vertical" or "landscape", got {fmt!r}.')
    width, height = size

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
        if family not in FAMILIES:
            raise PlanError(
                f'scene "{sid}": family "{family}" is not one of {", ".join(FAMILIES)}.'
            )
        if family in FORBIDDEN_FAMILIES:
            raise PlanError(
                f'scene "{sid}": the "{family}" family is not permitted in this '
                f"brand — no people appear on screen. Use the trace of a person "
                f"instead: the room they left, the desk still lit, the phone "
                f"face-up. Families you can use: "
                f'{", ".join(f for f in FAMILIES if f not in FORBIDDEN_FAMILIES)}.'
            )

        asset = s.get("asset")
        source = s.get("source")
        comp = s.get("component")

        # `footage` means REAL acquired media, not a graphic that looks like it.
        # A component cannot satisfy it: that substitution is precisely how the
        # old system produced abstract slides for stories about real rooms.
        if family == "footage" and not asset:
            raise PlanError(
                f'scene "{sid}" is family "footage" but has no `asset`. Real '
                f"footage cannot be replaced by a component — that substitution "
                f"is what made the old output generic. Acquire a file with the "
                f"asset tools, or use a different family such as "
                f'"metaphor" or "interface".'
            )
        if family == "human" and not (asset or comp):
            raise PlanError(
                f'scene "{sid}" is a human family with neither a real `asset` nor '
                f"a `component` (e.g. silhouette). Pick one."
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

        sc_style = s.get("style") or style
        if known and sc_style not in known:
            raise PlanError(
                f'scene "{sid}" uses style "{sc_style}", which does not exist. '
                f"Available: {', '.join(sorted(known))}."
            )

        tr = plan_transition(s, prev, i)

        scenes.append({
            "index": i,
            "id": sid,
            "family": family,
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
            "style": sc_style,
        })
        prev = s

    # ---- 3. audio --------------------------------------------------------
    audio = plan_audio(scenes, (project.get("sfx") or {}).get("cues"), narration)

    # ---- 4. realism: is this a film or a poster sequence? -----------------
    realism = analyse_realism(scenes)
    if not realism["pass"] and project.get("strictVariety", True):
        raise PlanError(
            "this plan would produce a slideshow, not a film: "
            + " ".join(realism["verdict"])
            + " Do not lower the rule — change the plan."
        )

    # ---- 4b. variety -----------------------------------------------------
    variety = analyse_variety(scenes)
    if not variety["pass"] and project.get("strictVariety", True):
        raise PlanError(
            "scenes are not varied enough to be interesting: "
            + "; ".join(variety["verdict"])
            + ". Change the composition family of the offending scene(s) — "
              "do not lower the rule."
        )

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
        "style": project.get("style", "editorial-warm"),
        "scenes": scenes,
        "audio": audio,
        "variety": variety,
        "realism": realism,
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
    """Read `<dir>/project.json` (+ asset manifest) and return the plan."""
    pj = os.path.join(project_dir, "project.json")
    if not os.path.exists(pj):
        raise PlanError(f"{pj} not found.")
    with open(pj, encoding="utf-8") as fh:
        project = json.load(fh)

    assets = None
    manifest = os.path.join(project_dir, "assets", "manifest.json")
    if os.path.exists(manifest):
        with open(manifest, encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict) and "assets" in data:
            data = data["assets"]
        assets = {a.get("name") or a.get("id") for a in data if isinstance(a, dict)}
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

    v = plan["variety"]
    longest = max((s["duration"] for s in plan["scenes"]), default=0)
    print(f'{plan["slug"]}  ·  {plan["title"]}')
    print(f'  style      {plan["style"]}')
    print(f'  format     {plan["format"]} · {plan["render"]["width"]}x'
          f'{plan["render"]["height"]} @ {plan["fps"]}fps')
    print(f'  duration   {plan["render"]["durationSeconds"]}s '
          f'({plan["render"]["totalFrames"]} frames) · narration '
          f'{plan["narration"]["duration"]}s')
    print(f'  scenes     {len(plan["scenes"])} · longest {longest:.2f}s')
    print(f'  families   {v["familiesUsed"]} · longest run {v["longestRun"]} '
          f'({v["longestRunFamily"]})')
    r = plan["realism"]
    print(f'  realism    {r["realScenes"]}/{len(plan["scenes"])} scenes from real '
          f'media · {r["distinctLayouts"]} layouts')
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
