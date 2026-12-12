# Sound design

The reference for the audio layer: what is allowed, where sounds come from, how
they are licensed, how they are synchronised, and how the mix is built.

Procedure: `skills/sound-design/SKILL.md`. This page is the technical reference.

---

## 1 · What the soundtrack may contain

| element | allowed | notes |
| --- | --- | --- |
| Narration | yes, required | never altered, never crowded |
| Sound effects | yes | purposeful, synchronised, licensed |
| Ambience | optional | at most one, ≤ −28 dB, only where a scene is otherwise silent |
| **Music** | **no** | no bed, no sting, no loop, no "pad under it" |

Music is refused in code, not just in prose:

- `assertNoMusic()` in `scripts/lib/sfx.mjs` throws before a mix is assembled.
- `fetch` refuses an asset whose name, tags or description look musical.
- preflight fails a cue whose entry is music.
- `inspect` fails a delivery with continuous energy in the gaps between phrases.
- A `category: "music"` in the catalogue is a hard error, not a category.

The list of music words is deliberately broad (including `bed`, `loop`,
`cinematic`, `uplifting`, `piano`, `drums`, `corporate`). A false positive costs
one renamed cue. A false negative ships a forbidden bed in a client's ad.

---

## 2 · Sources

| source | licence | commercial | attribution | key |
| --- | --- | --- | --- | --- |
| OpenGameArt.org | CC0 / CC-BY 3.0-4.0 / GPL / OGA-BY per asset | yes for CC0 + CC-BY | CC-BY only | none |
| Mixkit (Envato) | Mixkit Free License | yes, inside a video | none | none |
| Freesound | CC0 / CC-BY per asset | yes for CC0 + CC-BY | CC-BY only | API key for the API; page scraping is against their terms |
| Pixabay | Pixabay Content Licence | yes | none | none (bot access is rate-limited) |
| Internet Archive | per item, often PD/CC | verify per item | verify | none |

The two wired-in sources are OpenGameArt and Mixkit, chosen because:
both permit commercial use, neither needs a key, and both publish licence
metadata on the asset itself in a form that can be parsed and recorded.

**Never assume a downloadable sound is free.** If the licence cannot be named and
found in `LICENCE_POLICY`, the asset is refused.

### Adding a source

1. Add its licence strings to `LICENCE_POLICY` in `scripts/lib/sfx.mjs`, with
   `commercial` and `attribution` set honestly.
2. Add a search + asset parser in `scripts/sfx.mjs` returning
   `{ title, files: [url], licence, author, page, licenceUrl }`.
3. Test it on one asset and confirm `npm run sfx -- verify` passes.

Do not add a source whose terms forbid automated access.

---

## 3 · Catalogue and provenance

`library/sfx/catalog.json` is the library. Every entry carries:

```jsonc
{ "id": "message-pop-alert",
  "name": "Message pop alert",
  "category": "notification",
  "file": "files/notification/message-pop-alert.mp3",
  "source": "mixkit",
  "page": "https://mixkit.co/free-sound-effects/notification/",
  "licence": "Mixkit Free License",
  "licence_url": "https://mixkit.co/license/#sfxFree",
  "author": "Mixkit (Envato)",
  "commercial_use": true,
  "attribution_required": false,
  "downloaded": "2026-12-10",
  "duration": 1.10, "sample_rate": 44100, "channels": 2,
  "codec": "mp3", "bytes": 12986, "gain": -16,
  "description": "Message pop alert" }
```

An entry without `page` or with an unverified `licence` cannot resolve, so it
cannot be mixed. Provenance is a build requirement, not documentation.

Files live in `library/sfx/files/<category>/` and are shared across projects. Do
not copy them into a project folder — the catalogue is the single source.

### Delivered attribution

`npm run sfx -- report <slug>` prints the ledger for one project's cues, and the
exact credit block if any cue requires attribution. CC0 and Mixkit require none;
CC-BY does, and an uncredited CC-BY asset is a licence violation even though it
renders.

---

## 4 · Cue schema

```jsonc
"sfx": {
  "ducking": true,          // sidechain the effects bus from the speech band
  "duckAmount": 0.32,       // 0.1–0.5; lower = more ducking (gentler ratio when high)
  "sfxOnly": false,         // test-only: mix effects without narration
  "cues": [
    { "id": "msg-in",                 // unique within the project
      "sfx": "message-pop-alert",     // catalogue id
      "at": 34.09,                    // seconds on the FINAL timeline
      "volume": -21,                  // dB; default from the category
      "fadeIn": 0.01, "fadeOut": 0.08,
      "trimStart": 0,                 // skip into the effect (rarely needed)
      "maxDur": 1.2,                  // cut the tail before the next beat
      "purpose": "the first enquiry lands in the inbox" }
  ]
}
```

All fields except `id`, `sfx` and `at` are optional. `purpose` is not machine
checked, but a cue without one is a cue whose justification was never written
down — write it.

---

## 5 · The mix graph

Built by `scripts/lib/mix.mjs`, invoked before a single
frame is captured, so a broken cue list costs two seconds rather than a render.

```
                     ┌─ narration: aresample → mono fltp → apad/atrim to duration
input 0 (narration) ─┤
                     └─ speech key: highpass 1.5k ×2 → agate → volume
                                                          │
each cue input ── aresample → mono → atrim → volume(dB) → afade in → afade out → adelay
                                                          │
                       all cues → amix(normalize=0) → effects bus
                                                          │
                        effects bus + key → sidechaincompress (ducker)
                                                          │
                 narration + ducked effects → amix → loudnorm I=-16 TP=-1.5 → WAV
```

Decisions worth knowing:

- **Mono internally, stereo on output.** Mixing in mono keeps the ducker on one
  channel layout. (Mixing stereo effects against a mono key produced unreliable
  gain reduction — a bug that took measurement to find.)
- **`adelay` places cues**, not silence padding: one filter per cue, exact to the
  millisecond.
- **Every cue is faded in and out** so a sample cut cannot click, and `maxDur`
  prevents a tail running into the next beat.
- **The ducker is keyed from a gated speech band.** A raw filtered key dips during
  quiet consonants and lets effects jump forward mid-word; the gate (plus one
  highpass pair) gives "someone is talking" as a steady signal.
- **`loudnorm` runs once on the mix**, never twice. The Resolve timeline then
  copies that mix to the master track without re-normalising it.

`--mix-only` builds just the WAV for a fast level fix; `--no-sfx` builds
narration alone for diagnosis and is never a delivery.

---

## 6 · Measurement

`scripts/lib/check-mix.py` answers the only question that cannot be eyeballed:
*did the effect actually land?*

Method: decode the delivered file and the narration stem, fit the narration gain
by least squares over cue-free regions, subtract, then analyse the residual.

| output | meaning |
| --- | --- |
| `narrationGainDb` | the loudnorm gain actually applied (−0.4 dB on the demo) |
| `residualFloorDb` | the noise floor of the subtraction (−60 dB) |
| per-cue `snrDb` | residual energy at the cue vs that floor; >6 dB = present |
| per-cue `vsNarrationDb` | cue vs the speech under it; −12…−28 is the target band |
| `bedVerdict` | `clean` / `possible-bed` / `bed` |
| `bedVsSpeechDb` | energy in the gaps between phrases, relative to speech |

Thresholds: a bed within 24 dB of speech is a `bed`; within 32 dB is a
`possible-bed`; beyond that is a clean film. A real music bed lands at −20 dB, a
clean delivery at −45 dB, so the separation is not marginal.

---

## 7 · Verification commands

```bash
npm run sfx -- list                     # what is licensed and available
npm run sfx -- verify                   # licence + file + probe audit
npm run sfx -- audition                 # hear them all in one file
npm run sfx -- events <slug>            # visual events a cue can land on
npm run sfx -- report <slug>            # per-cue ledger + attribution block
node scripts/sfx.mjs <slug> --mix-only    # rebuild the audio stem only
npm run inspect -- <slug>               # measure the delivery's soundtrack
```

---

## 8 · Storage

The library is 2.9 MB across 17 effects; the cap is ~15 MB. Ambience is the only
category allowed to be long (45 s), and `fetch` refuses anything that looks like a
song by length as well as by name.
