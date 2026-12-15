# Rendering

## How a film is made now

```
project.json ──► plan_timeline.py ──► timeline.json      (offline, deterministic)
                                          │
                                          ▼
                                  build_timeline_from_plan
                                          │
                     ┌────────────────────┼────────────────────┐
                     ▼                    ▼                    ▼
              media pool import     clips at planned      Fusion components
              (manifest-resolved)   frames + durations   (manifest .setting)
                     │                    │                    │
                     └────────────────────┼────────────────────┘
                                          ▼
                                   Resolve timeline
                                          │
                             ┌────────────┴────────────┐
                             ▼                         ▼
                    inspect_grab_frame           render_start
                    (real stills)                (H.264 + AAC)
                             │                         │
                             └────────────┬────────────┘
                                          ▼
                              inspect.mjs / critique.mjs
                              (measure the rendered MP4)
```

There is no browser in this path. The picture is produced by Resolve.

## Why the plan is a separate step

`plan_timeline.py` turns intent into a frame-accurate timeline **without touching
Resolve**. That means:

- every timing fault is found in milliseconds instead of after a render;
- the plan is deterministic, so the same inputs always give the same cut and a
  plan can be diffed and tested;
- the rules that make a film watchable (no scene under 0.8 s, no silent overlaps,
  no three consecutive scenes in one family, no missing footage) are enforced
  before anything is rendered.

`planHash` is a short digest of the slug, scene ids, start times and families — if
the hash has not changed, the cut has not changed.

## Frame accuracy

Scenes are placed at `startFrame` with an explicit `duration`, never appended end
to end. Appending produces a timeline whose length is the sum of the media rather
than the length of the narration, and the picture drifts out of sync from the
first cut onwards. This is not theoretical: the mock enforces it on
models durations closely enough to catch it.

Frame rate is fixed at 30 fps by the planner, and the timeline is created at its
true size — 1080×1920 or 1920×1080. Never at a proxy size.

## Render settings

`render_start` configures and waits for the job:

| setting | default |
|---|---|
| format / codec | `mp4` / `H264` |
| quality | `Best` |
| audio | AAC, 48 kHz, exported |
| timeout | 1800 s |

`render_settings` lists the formats and codecs *this Resolve build* actually
supports. Read it before configuring a render: supported names differ between
versions, and guessing produces a clear error rather than a bad file.

## Supporting FFmpeg

FFmpeg is still used, but only for work that is not the picture:

- **probing** — real duration and dimensions of acquired assets (`ffprobe`);
- **the audio stem** — narration + SFX mixed to one file, because the API cannot
  set track levels or fades;
- **inspection** — extracting frames and measuring the rendered MP4.

It does not draw, composite, or produce scenes. If a film were assembled in
FFmpeg, Resolve would not be the editor and this kit would be lying about its own
architecture.

## The mock double

`resolve/mcp/mock_resolve.py` models the documented behaviour of the Resolve API
so the whole pipeline can be exercised without Resolve installed.

It is deliberately **not more forgiving than Resolve**:

- it types audio and video by file extension, so narration cannot land on a video
  track;
- it probes real durations, so a 47 s plan cannot measure 210 s;
- it honours explicit `startFrame` and `duration`, so placement bugs surface;
- `resolve_status` reports `mocked: true` and names the product "Mock Resolve".

What it cannot do: produce a frame. `inspect_grab_frame` against the double writes
a placeholder, and `run_demo.py` therefore **skips** the frames stage entirely
rather than claim a visual review that never happened.

## Verifying a real render

On a machine with Resolve Studio and External scripting set to Local:

```bash
python3 scripts/run_demo.py --render
node scripts/inspect.mjs resolve-demo
node scripts/critique.mjs resolve-demo
```

`run_demo.py` will label every stage `REAL` or `MOCK`. If it says `MOCK`, no film
was made — regardless of what any report elsewhere claims.
