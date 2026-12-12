# DaVinci Resolve on Linux — verified platform notes

Everything in this file was checked against Blackmagic's own scripting README
(snapshot **21.0.4**, 24 Jul 2026) and against live HTTP probes of the asset
sources. Where something is uncertain it is marked **UNVERIFIED**. Nothing here
is guessed: if a function does not appear in this file, it does not exist in the
API and the kit will not call it.

Read this before touching anything under `resolve/`.

---

## 1 · Hard platform constraints

These are not configuration problems. They change what the kit is allowed to
promise.

| Constraint | Consequence for this kit |
| --- | --- |
| **External scripting (a terminal process connecting to a running Resolve) requires DaVinci Resolve *Studio*.** The Free edition only runs scripts typed into the internal Console. | The MCP server targets **Studio**. On Free it reports a precise, actionable error rather than failing obscurely. Never claim Free works. |
| **Resolve needs a supported discrete GPU with OpenCL 1.2 or CUDA.** There is no supported CPU-only path. | Cannot be containerised usefully without a GPU passthrough. The MCP cannot fake a render. |
| `-nogui` exists but still requires the GPU stack and a licensed Studio activation. | **UNVERIFIED in this workspace**: this environment has no Resolve install, no GPU and no `DISPLAY`, so no Resolve call below was executed live. See `docs/RESOLVE-MCP.md` §Verification status. |
| Arch/Omarchy is **not** a Blackmagic-supported distro (they support Rocky Linux 8.6). | The installer **detects** the environment and reports it; it does not try to patch around an unsupported base. Resolve itself may need a distrobox/container of your own. Our integration is pure Python and is distro-agnostic. |
| API locations vary: `/opt/resolve` vs `/home/resolve`. | The installer probes both and honours a user override. No hardcoded single path. |
| Since **21.1**, `import DaVinciResolveScript` works with the bundled `/opt/resolve/bin/ResolvePython` with **no env vars**, and the README no longer ships per-object method lists (the `.pyi` stub is authoritative). | The runtime prefers the bundled interpreter when present, and falls back to `RESOLVE_SCRIPT_API`/`RESOLVE_SCRIPT_LIB` env vars. |

Ports: Resolve and Fusion scripting listen on **1144**; the return connection is
allocated from 49152–65535.

External scripting preference: **Preferences → System → General → External
scripting using = Local**. Never `Network` unless you actually need a second
machine.

---

## 2 · The connection, exactly

```python
import DaVinciResolveScript as dvr_script
resolve = dvr_script.scriptapp("Resolve")   # None if Resolve is not running/loaded
```

Required environment (only when *not* using the bundled 21.1+ interpreter):

```sh
RESOLVE_SCRIPT_API="/opt/resolve/Developer/Scripting"
RESOLVE_SCRIPT_LIB="/opt/resolve/libs/Fusion/fusionscript.so"
PYTHONPATH="$PYTHONPATH:$RESOLVE_SCRIPT_API/Modules/"
```

`RESOLVE_SCRIPT_API` points at the `Scripting` **root**, not at `Modules`.
Pointing it at `Modules` produces `Modules/Modules` and a silent failure.

Object chain:

```
Resolve
├─ GetProjectManager() → ProjectManager
│   └─ CreateProject / LoadProject / GetCurrentProject → Project
├─ GetMediaStorage()   → MediaStorage  (disk browsing, not the pool)
└─ Fusion()            → Fusion         (→ current comp, for keyframes)
Project
├─ GetMediaPool()          → MediaPool → GetRootFolder → Folder → GetClipList
├─ GetTimelineCount/GetTimelineByIndex/GetCurrentTimeline → Timeline
└─ SetRenderSettings({...}) / AddRenderJob / StartRendering / GetRenderJobStatus
Timeline
├─ GetItemListInTrack("video"|"audio", index) → [TimelineItem]
├─ InsertTitleIntoTimeline / InsertFusionTitleIntoTimeline / InsertFusionGeneratorIntoTimeline
├─ CreateSubtitlesFromAudio / DetectSceneCuts / GrabStill
└─ Export(fileName, exportType, exportSubtype)
TimelineItem
├─ SetProperty("Pan"|"ZoomX"|"Opacity"|"CropLeft"|...) — per-clip transform/crop
├─ AddFusionComp / ImportFusionComp(path, name) / ExportFusionComp(path, index)
└─ AddMarker / SetClipColor / SetClipEnabled
```

### What is **not** in the API (do not call, do not pretend)

There is **no** `ReorderTrack`, **no** `MoveClipToFrame`, **no**
`SetClipVolume(keyframes)`, **no** mixer/fader call, **no**
`AddTransitionToTimeline` by name, and **no** automation of most UI panels.

The two consequences that shape the whole design:

1. **Track levels and fades** are not settable through the scripting API. We
   pre-mix narration + SFX offline into a **single WAV stem** and place it on one
   audio track. Levels, fades, ducking and the music ban are therefore *provably*
   correct in the file, not assumed from the UI.
2. **Clip position** is controlled by *append order* (`AppendToTimeline`) and
   *cell assignment* (`clipInfo.mediaPoolItem` + `startFrame`), not by a
   "move to frame" call. The builder appends deterministically, which is why the
   offline planner (`resolve/lib/timeline_plan.py`) is the brain and the bridge is
   only hands.

---

## 3 · Animation: Resolve-native motion has three tiers

A common failure of Resolve automation attempts is assuming text can be animated
from Python. It cannot. The tiers, in order of preference:

### Tier 1 — Python-scriptable, no Fusion needed
`TimelineItem.SetProperty` accepts these keys (values are real, from the README):

| key | range | use |
| --- | --- | --- |
| `Pan` | −4·width … 4·width | slide |
| `Tilt` | −4·height … 4·height | slide |
| `ZoomX`, `ZoomY` | 0.0 … 100.0 | scale |
| `RotationAngle` | −360 … 360 | rotate |
| `AnchorPointX/Y` | ±4·dimension | pivots, orbiting text |
| `Opacity` | 0.0 … 100.0 | **fade — the single most valuable one** |
| `CropLeft/Right/Top/Bottom` | 0 … dimension | **mask/reveal on all four sides** |
| `CropSoftness` | −100 … 100 | feather the reveal edge |
| `CompositeMode` | constants, e.g. `COMPOSITE_SCREEN`, `COMPOSITE_MULTIPLY` | blend |
| `Distortion` | −1.0 … 1.0 | shape distortion |
| `Scaling` | `SCALE_CROP`/`SCALE_FIT`/`SCALE_FILL`/`SCALE_STRETCH` | fit rules |
| `RetimeProcess` | …, `RETIME_OPTICAL_FLOW` | slow-motion quality |
| `MotionEstimation` | `MOTION_EST_…` | retime quality |
| `ResizeFilter` | `RESIZE_FILTER_LANCZOS` etc. | crisp downscales |

These are **static** values. `SetProperty` carries no time. Animated motion is
produced by the **Fusion tier**.

### Tier 2 — Fusion expressions driven by `comp:CurrentTime` (the workhorse)

The Python object model has no keyframe method. The documented Fusion Composition
member `COMPN_CurrentTime` / `comp:CurrentTime` is readable from an expression, so
a value can be a pure function of time with **no keyframes at all**:

```lua
-- Text1.Opacity, a 0–1 fade-in over the first 18 frames of the clip
time >= 18 and 1 or (time / 18)
```

This is deterministic, survives save/reload, needs no undocumented calls, and is
exactly what a motion designer would build by hand for a simple reveal. It is the
primary animation mechanism in this kit's Fusion components.

### Tier 3 — Fusion splines (real keyframes), used sparingly

Keyframes *can* be created, but the mechanism is undocumented in the official
README and was found empirically by the community:

```python
comp = tool.Comp()
tool.Width = comp.AddTool("BezierSpline")   # creates the spline object
tool.Width[0]   = 0.3                        # then dict/index assignment
tool.Width[100] = 1.0
tool.Width[50]  = None                       # delete (needs >1 key)
```

Caveats we must respect: this works for scalar inputs, **not** for `Center`
(which needs `PolyPath`), and it is not in the vendor docs. The kit uses Tier 3
only where a component genuinely needs eases that an expression cannot express
cheaply, and every component that uses it is marked `keyframes: true` in its
manifest so a future Resolve change can be isolated.

---

## 4 · Titles and the text-authorship gap

`Timeline:InsertTitleIntoTimeline(titleName)` and
`InsertFusionTitleIntoTimeline(titleName)` insert **installed** templates by
name. The scripting README exposes **no** documented call to set the text of an
inserted title from Python.

The dependable route — and the one this kit uses — is:

1. Author the typographic design as a **Fusion comp we own** (`.comp` /
   `.setting` generated from a manifest, see `resolve/fusion/`).
2. Set its text inputs through `Fusion` scripting (`TextPlus.StyledText`,
   `Font`, `Size`, `Red1..Blue4`).
3. Attach it to a generated-duration clip with
   `TimelineItem.ImportFusionComp(path, name)`.
4. For Malayalam, supply a **Noto Sans Malayalam** family name in the comp and
   animate at word/line level only — never per character, because Fusion's
   `Follower`/character modifiers operate on code points and will shred matras.

That limitation is why the component library is Fusion-comps-we-generate rather
than "insert a built-in title and retype it".

---

## 5 · Rendered-output inspection is legitimate, and here is how

`Timeline:GrabStill()` returns a `GalleryStill`; `Gallery:ExportStills(list,
folder, prefix, "jpg")` writes a real file. This gives frame extraction **from
the actual timeline**. For the delivered file we additionally probe the MP4 with
FFmpeg (`ffmpeg-static` is already a dependency).

Two real-world traps found while calibrating the existing metrics, both still
relevant after the migration:

- **PNG/JPEG stills get a different colour transform than the encoded MP4.**
  Compare frames within one source, never across sources.
- **A "settled" frame sampled 60 ms after a cut can still be inside a 0.55 s
  transition** and will measure the transition, not the composition. Sample past
  the transition, plus a margin, or you will chase phantom defects.

---

## 6 · Asset sources — probed live, with the results

| source | key required | licence metadata returned | verdict |
| --- | --- | --- | --- |
| **Openverse** `api.openverse.org/v1/images/` | no | yes — `license`, `license_version`, `license_url`, `creator`, `attribution` | **primary**. Supports `license=cc0,pdm` and `size=large` filters server-side. |
| **Wikimedia Commons** `commons.wikimedia.org/w/api.php` | no | yes — `extmetadata.LicenseShortName` (e.g. `CC BY 4.0`, `CC0`) | **secondary**. Search must use `gsrnamespace=6` (File:) or you get articles, not media. |
| Pexels / Pixabay / Unsplash | **yes** (API key) | yes | supported behind an optional key; not required |

Live probe results (this workspace, 11 Dec 2026):

```
GET api.openverse.org/v1/images/?q=interior+design&page_size=2
→ 200, result_count 240, first item license "by-nc-sa"   ← NC must be REJECTED

GET commons.wikimedia.org/...gsrnamespace=6&gsrsearch=interior design living room
→ "IKEA store, Interior design…"  6000x4000  CC BY 4.0
→ "Luxury Living Room…"          2565x3206  CC0
```

**The NC result is the important one.** A keyword search happily returns
`by-nc-sa`, which is unusable for a commercial promo. Licence filtering is
therefore enforced in code (`resolve/lib/assets.py::verdict`), not left to the
agent's judgement, and `attribution` is stored verbatim because CC-BY requires it.

---

## 7 · Where the previous architecture was actually weak

Written down because the migration must not simply re-implement the same limits
in a new tool. Full analysis: `docs/WHY-VIDEOS-WERE-WEAK.md`. Headlines:

1. **The medium was type-on-a-flat-ground.** 28 cards, but every one was a
   full-frame CSS layout on one of two backgrounds. Real footage, real people and
   real interfaces were structurally absent — not a taste problem, a capability
   gap.
2. **Motion was tuned to be safe.** Uniform `settle` easing everywhere, 34px
   drifts, one transition language. Safe motion reads as *unfinished* rather than
   *restrained*.
3. **The critic and the maker were the same voice.** The gate measured what was
   easy to measure (contrast, margins, palette) and could not see "this is
   boring". A mediocre edit could pass every rule.
4. **One house style for every story.** Warm cream + dark red for a dental
   clinic and an interior studio alike.
5. **No asset pipeline at all**, so a scene about an interior studio was
   represented by an abstract rounded rectangle.
