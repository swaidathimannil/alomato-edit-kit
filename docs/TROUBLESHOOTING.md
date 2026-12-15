# Troubleshooting

## Environment

**`No FFmpeg found`**
`npm install` (installs `ffmpeg-static`), or `ALO_FFMPEG=/path/to/ffmpeg`, or
`pip install imageio-ffmpeg`.

**`No FFprobe found`**
`npm install` (installs `@ffprobe-installer/ffprobe`), or install FFmpeg (which
ships ffprobe), or `ALO_FFPROBE=/path/to/ffprobe`.

**`resolve_status` says `connected: false`**
In order of likelihood: Resolve is not running; External scripting is not set to
Local (`Preferences → System → General`); you are on the Free edition, which cannot
run external scripts; `RESOLVE_SCRIPT_API` points somewhere wrong. The error body
names which of these it is.

**`mocked: true` and no film appears**
You are talking to the test double (`ALO_MCP_USE_MOCK=1`, or a harness set it).
The tools work, the timeline is modelled, and **nothing is rendered**. Unset the
variable and make sure Resolve is reachable.

**`ERR_MODULE_NOT_FOUND` on a script import**
Node needs the `.mjs` extension in relative imports inside an ESM package. All
shipped scripts use it; a new one must too.

## Audio

**`fetch-audio` says "Got a web page, not audio"**
The URL is a viewer page. Use a direct file URL: Drive
`https://drive.google.com/uc?export=download&id=FILE_ID`, Dropbox `?raw=1`, or
the object URL from S3/R2/GitHub.

**`HTTP 403` / login required**
The file is not public. Create a share link that anyone can open, or download it
yourself and re-upload somewhere reachable. A remote agent cannot pass your
authentication.

**`analyze` reports 0 pauses**
The room tone is above the −38 dB floor, or the narrator genuinely does not
pause. Check `analysis/audio.json` `rmsMedian`; if it is high, edit the
`silencedetect` noise floor in `scripts/analyze-audio.mjs` and note it.

**`align` says "No ASR available"**
Install `faster-whisper` and `av==13.1.0`. Without it, scenes anchor to
`align/segments.json` (reliable) and word-level captions are approximate.

**ASR errors with `metadata_errors`**
PyAV is too new. `pip install "av==13.1.0"`.

## Planning

**Preflight: "scene starts at/after the end of the video"**
`at` is in seconds from the start. Check `plan.duration` matches the audio, then
the last few `at` values.

**"unknown card" from an old plan**
The two engines take different scene keys, and both are current: Engine A
names a library card with `card`, Engine B (Resolve) uses `family` +
`component` — see `docs/WORKFLOW.md`. This error means the name itself is not
in `library/cards/`. If the plan predates the rework, do not translate it
scene by scene: its gates, quotas and scene vocabulary were written against
things this kit no longer has. Go back to the message-side brief and write
the scene fresh.

**Preflight: "Blue/purple…"**
A hex colour in the plan outside the seven tokens. Card styling comes from the
brand — remove the override.

## Production in Resolve

**`build_timeline_from_plan` says "media missing"**
A scene's `asset` is a **name from `assets/manifest.json`**, not a filename. Check
the manifest has that name and that its `file` path exists relative to the plan.
Absolute paths also work. Re-run `assets.py audit <project>` to see what is
actually on disk.

**The timeline is longer/shorter than the narration**
Clips were appended end to end instead of placed at their planned frames. Duration
must come from the plan (`startFrame` + `frames`), never from the media's own
length. `timeline_inspect` reports gaps and overlaps on the spine — a gap is dead
air and an overlap means one scene is covering another.

**A scene's component is missing**
`build_timeline_from_plan` reports components per scene. A component scene also
needs a clip to live on: give it an `asset`, or generate a plate with
`python3 scripts/make_plates.py`.

**Nothing animates in Fusion**
Animation uses **time expressions**, not keyframes — the Python API exposes no
keyframes on timeline items. Set one with `fusion_expression`:
`time>=18 and 1 or (time/18)`.

**"Unknown component"**
Run `python3 resolve/lib/build_components.py`. A manifest without a `.setting` has
not been compiled yet.

**The mix sounds wrong / levels are off**
The API cannot set track levels or fades. The mix ships as ONE pre-mixed stem;
level problems are fixed in the stem, not on the timeline.

**A grabbed frame is from the wrong moment**
`inspect_grab_frame` renames the file Resolve actually wrote and removes stale
grabs of the same scene. If a frame looks stale, check the `timecode` in the
returned payload — not the filename.

## Quality control

**`inspect` says "no MP4"**
Render first. `run_demo.py --render` needs real Resolve: the double cannot produce
a frame, and the kit will not pretend it did.

**`critique` refuses my review**
It requires observation-level evidence from four perspectives. Score without
evidence is rejected by design — that is the rule that stops a film being approved
because the number looked good.

**Contact sheet failed**
Older FFmpeg builds choke on a 12-input `xstack`. The kit builds sheets with a
single concat input and `tile`; if a custom FFmpeg still fails, the individual
scene-start frames in `out/qc/` are sufficient.

**QC passes but the video is visibly wrong**
Automated checks measure format, audio and black frames — not composition. That
is what the visual review in `out/QC.md` is for. Look at the frames.

## Storage

**Workspace is filling up**
`du -sh projects/*`. Video assets are the bulk: a 30 s 1080p clip is ~17 MB and a
4K one ~170 MB. Delete `out/`, `review/` frames and old QC folders. Never delete a
narration original, a licensed asset you have credited, or a delivered MP4 you
still owe the user.
