# Demo run

_2026-12-11T03:09:02_

## Environment

- platform: Linux x86_64
- python: 3.13.18
- server: alomato-resolve v1.0.0 (protocol 2025-06-18)
- backend: mock Resolve double — NOT a video render

## Stages

| stage | result | detail |
|---|---|---|
| plan | **real** | 18 scenes · 8 families · hash 1e62378a2ab6df91 |
| connect | **mock** | mock double (documented API behaviour) |
| build | **mock** | 18 scenes placed · 17 components applied |
| inspect | **mock** | 2 tracks · 19 clips · 0 gap(s) · 0 overlap(s) · 47.667s |
| audio | **mock** | 8 SFX cues planned at scene events · music: none |
| frames | **skipped** | no real Resolve: frames cannot be exported, so no visual review is claimed |
| render | **skipped** | pass --render with real Resolve to encode the timeline |

## Notes

- Scrutiny is only valid on frames exported from the rendered timeline. Where frames were skipped, the gate did not run and the film is NOT approved.
