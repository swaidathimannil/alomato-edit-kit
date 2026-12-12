# Third-party notices

Alomato Edit Kit is original work. It depends on the following third-party
components, each under its own licence.

## Runtime dependencies

| component | licence | use |
| --- | --- | --- |
| [GSAP](https://gsap.com/) 3.12 | GSAP Standard "No Charge" licence (free for the uses this kit makes of it; not for resale of the animation runtime itself) | animation engine for every card |
| [Playwright](https://playwright.dev/) | Apache-2.0 | headless Chromium control for frame capture |
| [Chromium](https://www.chromium.org/) | BSD-style + third-party licences | the renderer |
| [FFmpeg](https://ffmpeg.org/) (`ffmpeg-static` build) | LGPL-2.1+ / GPL-2.0 (the static build is GPL) | decoding, encoding, audio analysis |
| [@ffprobe-installer/ffprobe](https://www.npmjs.com/package/@ffprobe-installer/ffprobe) | MIT (installer), FFmpeg licences (binary) | media probing |

Distributing binaries built from FFmpeg means complying with the GPL/LGPL of the
build you ship. If you redistribute this kit's `node_modules`, review the FFmpeg
build's notices. Rendering locally does not create a distribution obligation.

## Assets

| asset | licence | note |
| --- | --- | --- |
| Plus Jakarta Sans (400/600/700/800) | SIL Open Font License 1.1 | by Tokotype; bundled in `brand/fonts/` |
| Alomato logo mark | © Swaid Athimannil / Alomato | used with the brand owner's permission; **not** covered by this repository's MIT licence |
| Noise tile (`brand/noise.png` is generated inline in `brand.css`) | generated for this kit | procedurally created, no third-party source |

## Sound effects (`library/sfx/`)

17 files, 3.2 MB, all cleared for commercial use inside a video. The exact source
page, licence string, licence URL and author for every file are stored in
`library/sfx/catalog.json`; `npm run sfx -- verify` audits the whole catalogue
against the policy in `scripts/lib/sfx.mjs`, and `npm run sfx -- report <slug>`
prints the ledger for one project.

| source | licence | count | attribution |
| --- | --- | --- | --- |
| [OpenGameArt.org](https://opengameart.org/) | CC0 1.0 (all five currently in the library) | 5 | none — CC0 needs no credit; the policy also accepts CC-BY 3.0/4.0 and OGA-BY, and those would carry `attribution_required: true`, printed by `sfx report` |
| [Mixkit](https://mixkit.co/free-sound-effects/) (Envato) | Mixkit Free License | 12 | none required |

No music is included, and none may be added: music is refused on fetch, refused in
the catalogue, refused before a mix, and detected in QC of the finished file. See
`docs/SOUND-DESIGN.md` §1.

**If you add a sound**, the licence must be one the policy recognises as
commercial-use, and the entry must name its `page` and `licence_url`. An entry
without provenance does not resolve, so it cannot reach a render.

## Development-time reference

The architecture of this kit was informed by studying
[Herk Edit Kit](https://github.com/nateherkai/herk-edit-kit) by Nate Herk
(MIT-licensed). No code, CSS, card design, prompt, footage or brand asset from
that repository is included here, and nothing in this repository requires it at
runtime. The concepts adopted and rejected are documented in `docs/RESEARCH.md`.

## Content produced with this kit

Videos made with the kit may include user-supplied footage, generated voice from
Google AI Studio, and generated imagery. Responsibility for the rights and
accuracy of that content rests with whoever produced it. Never present invented
data as evidence.

## Media in the reference project

The narration in `projects/demo-lead-engine/audio/narration.wav` was synthesised
locally with **Piper** (`en_US-lessac-medium`, MIT-licensed voice model) purely so
the demo is reproducible without a paid service or a human in the loop. It is not
the voice this kit specifies for production — that is Google AI Studio →
Generate Speech, driven by the `GOOGLE-AI-STUDIO-SCRIPT.txt` and
`VOICE-DIRECTION.txt` files in the same folder.
