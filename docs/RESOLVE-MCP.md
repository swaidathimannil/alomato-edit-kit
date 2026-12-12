# The Resolve MCP server

`resolve/mcp/server.py` — an agent-agnostic MCP server (stdio transport,
protocol `2025-06-18`) that drives DaVinci Resolve Studio on Linux.

**Generated from the server's own tool registry.** If a tool is listed here it
exists; if it is not, it does not. Parameters marked with `?` are optional.

## Connecting

Any MCP client works; nothing here is specific to one vendor. `install.sh` writes
the entry for you if it finds Claude Desktop, Cursor or Codex, and otherwise
emits a portable JSON config:

```json
{ "mcpServers": { "alomato-resolve": {
    "command": "python3",
    "args": ["/home/<you>/.local/share/alomato-resolve/mcp/server.py"] } } }
```

## Before anything else: `resolve_status`

It never raises and it answers the only question that matters first: can this
server reach Resolve?

```json
{ "backend": "resolve", "mocked": false, "connected": true, "studio": true,
  "version": "21.0.4.0007", "product": "DaVinci Resolve Studio",
  "project": "Alomato Resolve Demo", "timeline": "11-47pm", "error": null }
```

`mocked: true` means you are talking to the test double — the tooling is being
exercised but **no film is being made**. External scripting requires Resolve
**Studio**; the Free edition runs internal console scripts only.

## Errors

Tool failures come back with `isError: true` and a structured body:

```json
{ "ok": false, "code": "resolve_unavailable",
  "error": "Could not connect to DaVinci Resolve.",
  "remediation": "Open Resolve Studio and set Preferences → System → General →
                  External scripting using = Local, then retry." }
```

`code` is stable and safe to branch on; `remediation` is what to do about it.
Protocol errors (bad JSON, unknown method, invalid params) are separate JSON-RPC
errors, as the spec requires.

## Tools

| tool | what it does | parameters |
|---|---|---|
| **`resolve_status`** | Report whether this server can reach DaVinci Resolve, which API root it found, whether the install is Studio, and what project/timeline is open. Safe to call at any time; never raises. Call this first. | — |
| **`resolve_open_page`** | Switch the Resolve UI to a page (media, cut, edit, fusion, color, fairlight, deliver). Useful so a human can see what the agent is doing. | `page`:string |
| **`project_list`** | List project names in the current Resolve database folder. | — |
| **`project_create`** | Create a new Resolve project and make it current. Fails clearly if a project of that name already exists. | `name`:string, `overwrite`?:boolean |
| **`project_open`** | Load an existing project by name and make it current. Fails with the list of available names if it does not exist. | `name`:string |
| **`project_info`** | Name, timeline count, open timeline, frame rate and current render format. | — |
| **`project_save`** | Save the current project to the Resolve database. | — |
| **`project_settings`** | Read all supported project settings, or set specific ones. Common keys: timelineResolutionWidth, timelineResolutionHeight, timelineFrameRate, timelinePlaybackFrameRate. | `keys`?:array<string>, `set`?:object |
| **`media_bins`** | Show the media pool tree: bins, clip counts, and each clip's file path, duration and frame rate. Use this to find missing media. | — |
| **`media_import`** | Import files into a bin (creating the bin if needed). Returns the imported clips. Paths must exist on the machine running Resolve. | `paths`:array<string>, `bin`?:string |
| **`media_metadata`** | Full clip property dictionary for one clip in the current bin, by name. | `name`:string |
| **`timeline_create`** | Create an empty timeline with explicit resolution and frame rate, and make it current. Build timelines at their true size — never at a proxy size. | `name`:string, `width`:integer, `height`:integer, `fps`?:number |
| **`timeline_list`** | Every timeline in the project, with frame ranges. | — |
| **`timeline_inspect`** | Structured description of the current timeline: tracks, every clip with its start/end/duration in frames and seconds, markers, and a gap analysis that flags dead air and overlaps. This is the main 'what did I actually build' view — use it before judging a cut. | `maxClipsPerTrack`?:integer |
| **`clip_append`** | Append clips to the current timeline end, in order, optionally on a specific track. Uses Resolve's own append so ripple behaviour is correct. | `names`:array<string>, `track`?:integer |
| **`clip_place`** | Place a media pool item on a track at an explicit start frame. Use when appending is wrong (overlays, inserts, deliberate gaps). | `name`:string, `track`?:integer, `startFrame`:integer, `sourceStartFrame`?:integer |
| **`clip_properties`** | Read all supported properties of a clip, or set transform/crop/opacity/composite keys. Supported keys include Pan, Tilt, ZoomX, ZoomY, RotationAngle, AnchorPointX/Y, Opacity, CropLeft/Right/Top/Bottom, CropSoftness, CompositeMode, Scaling, Distortion. | `track`?:integer, `index`?:integer, `trackType`?:string, `set`?:object |
| **`clip_delete`** | Delete clips from the current timeline by track/index or by name. | `track`?:integer, `trackType`?:string, `indexes`?:array<integer>, `name`?:string |
| **`track_add`** | Add a video or audio track to the current timeline. | `type`:string, `count`?:integer |
| **`marker_add`** | Add a marker with a colour, name and note. Markers are how the agent leaves evidence for itself between inspection passes. | `frame`:integer, `color`?:string, `name`?:string, `note`?:string, `duration`?:integer, `customData`?:string |
| **`fusion_comp_add`** | Create an empty Fusion comp on a timeline clip, or import an existing `.comp`/`.setting` file. Fusion is how motion actually happens here: the Resolve Python API has no keyframe calls. | `track`?:integer, `index`?:integer, `importPath`?:string, `name`?:string |
| **`fusion_add_tool`** | Add a tool to the clip's Fusion comp and return the updated tool list. Common tools: TextPlus, Background, Merge, RectangleMask, EllipseMask, Transform, Blur, Glow, ColorCorrector, MediaIn. | `toolType`:string, `track`?:integer, `index`?:integer, `x`?:number, `y`?:number |
| **`fusion_set_input`** | Set an input value on a Fusion tool. Inputs are typed by the tool: TextPlus.StyledText is a string, Size is a number, Red1..Blue4 are colours. Value may be a string, number or boolean. | `tool`:string, `input`:string, `value`:['string', 'number', 'boolean'], `track`?:integer, `index`?:integer |
| **`fusion_inputs`** | List every input on a Fusion tool with its current value. Read this before setting anything — it is the authoritative list for this Resolve version. | `tool`:string, `track`?:integer, `index`?:integer |
| **`fusion_expression`** | Make a tool input a function of comp time — this is how this kit animates without keyframes, because the Python API exposes none. `time` is the current frame. Example: a 0→1 fade over 18 frames. | `tool`:string, `input`:string, `expression`:string, `track`?:integer, `index`?:integer |
| **`fusion_connect`** | Connect an output of one tool to an input of another (e.g. Text1 → Merge1 Foreground). | `from`:string, `to`:string, `input`?:string, `output`?:integer, `track`?:integer, `index`?:integer |
| **`fusion_tools`** | List every tool in a clip's Fusion comp, with its name and Fusion regID. Read this before wiring nodes or setting inputs. | `track`?:integer, `index`?:integer |
| **`fusion_apply_component`** | Apply one of this kit's reusable Fusion components to a clip: creates the comp if needed, imports the component's `.setting`, and binds its published text/colour inputs. Components live in resolve/fusion/components/. Footage components (cinematic-shot, human-shot, environment-shot, device-shot) require `media` — a component that draws over black is a missing source, not a design. | `component`:string, `track`?:integer, `index`?:integer, `text`?:object, `colors`?:object, `media`?:string |
| **`audio_import`** | Import an audio file and place it on an audio track at a start frame. The kit's pipeline pre-mixes narration + SFX into ONE stem, because the API cannot set track levels or fades — placing one correct stem makes the mix provable from the file. | `path`:string, `startFrame`?:integer, `track`?:integer, `bin`?:string |
| **`render_settings`** | List available render formats, codecs and resolutions for this Resolve build, plus the current format/codec. Read this before configuring a render — supported names differ between versions. | `format`?:string, `codec`?:string |
| **`render_start`** | Configure render settings for the current timeline and render it to an explicit directory and name. Waits for completion (or a timeout) and returns the job status and the output path. | `targetDir`:string, `fileName`:string, `format`?:string, `codec`?:string, `quality`?:string, `width`?:integer, `height`?:integer, `fps`?:number, `exportAudio`?:boolean, `timeoutSeconds`?:integer, `dryRun`?:boolean |
| **`render_status`** | Current jobs, their status and completion percentage. | — |
| **`inspect_grab_frame`** | Export a real frame from the current timeline at a given timecode to a JPEG. This is the only legitimate source of evidence for visual review: frames from the timeline itself, not from the source files or the agent's imagination. | `timecode`:string, `path`:string, `width`?:integer |
| **`inspect_timeline_events`** | Ask Resolve to detect scene cuts in the current timeline and return them as frame/timecode pairs. Use this to verify that the cut rhythm matches the plan instead of trusting the plan. | — |
| **`build_timeline_from_plan`** | Execute a planner output (timeline.json) against Resolve: creates the project and timeline if needed, imports media, places every scene at its planned frame, applies components, adds markers for every scene, and places the audio stem. Idempotent per timeline name. This is the normal way to build an edit — the plan is computed and tested offline first. | `planPath`:string, `projectName`?:string, `timelineName`?:string, `recreate`?:boolean |

## Notes that prevent real mistakes

- **`inspect_grab_frame`** returns the path you asked for. Resolve writes
  `"<prefix><n>.jpg"` and ignores requested filenames, so the server resolves
  what was actually produced and renames it. Stale grabs of the same scene are
  removed so an old frame cannot be mistaken for current evidence.
- **`build_timeline_from_plan`** resolves a scene's `asset` through
  `assets/manifest.json` — it is a manifest name, not a filename — and places
  each clip at its planned frame with its planned duration rather than appending
  end to end.
- **`fusion_expression`** is how this kit animates. The Python API exposes no
  keyframes on timeline items; a Fusion input driven by `time` is the dependable
  alternative (`time>=18 and 1 or (time/18)`).
- **`audio_import`** takes one pre-mixed stem. The API cannot set track levels or
  fades, so the mix is produced as a single file and its correctness is provable
  from that file.
- **`inspect_timeline_events`** asks Resolve to detect cuts. Use it to check the
  rhythm matches the plan instead of trusting the plan.

## Environment variables

| variable | effect |
|---|---|
| `ALO_MCP_USE_MOCK=1` | run against the test double |
| `ALO_MOCK_STOPPED=1` | make the double behave like a stopped Resolve |
| `ALO_MCP_LOG=<path>` | write a log file |
| `ALO_MCP_SELFTEST=1` | print status and exit (used by the installer) |
| `RESOLVE_SCRIPT_API`, `RESOLVE_SCRIPT_LIB` | override API discovery |
| `RESOLVE_ROOT_OVERRIDE` | override the Resolve install root |
| `ALO_FFPROBE`, `ALO_FFMPEG` | explicit binary paths |
