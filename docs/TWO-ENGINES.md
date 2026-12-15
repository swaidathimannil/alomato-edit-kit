# Two production engines

This kit produces films two ways. Neither is a fallback for the other; both are
complete and both are held to the same creative standard.

| | Engine A · Hyperframes | Engine B · DaVinci Resolve |
|---|---|---|
| what makes the picture | HTML/CSS/GSAP scenes captured frame by frame in headless Chromium | DaVinci Resolve timelines and Fusion composites |
| encode | FFmpeg | Resolve's render engine |
| best at | motion design, typography, diagrams, data, brand films | real footage, colour, multicam, delivery presets |
| needs | Node 20+, Chromium, FFmpeg | Resolve Studio, running, external scripting = Local |
| command | `npm run render -- <slug>` | `npm run resolve:demo -- <slug> --render` |
| components | `library/cards/` (the card library — tools, not instructions) | `resolve/fusion/components/` |
| direction | per-project `direction.json` | the same file |

## Choosing

`npm run engine -- "<request>"` decides, and the decision is deterministic:

- the request names Resolve → **Engine B**
- the request names Hyperframes → **Engine A**
- the request names neither → **Engine A** (the default)
- the request mentions Resolve only to reject it ("without Resolve") → **Engine A**

A chosen engine is fixed for the task. The two workflows are never mixed: cards
are not Fusion components and Fusion components are not cards. See `AGENTS.md`
for the full routing table.

## What both engines share

Research, hook development, scriptwriting, audio analysis and word-level
alignment, asset acquisition with licence provenance, sound design, the
message-side gate, and the QC inspector. These live at the kit root because
they are about *what makes a good film*, not about which tool renders it.

`npm run inspect -- <slug>` measures rendered frames from either engine, so the
same bar applies to both — and it is now read from `plan.json` as well as
`project.json`, so the gate runs on the default engine rather than only on the
one that is rarely used. A film that reads as a deck of posters fails, whoever
produced it.
