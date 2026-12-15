# Skill · sound design

An advertisement has exactly three permitted audio elements:

1. **Narration** — the voice. Never altered, never crowded.
2. **Sound effects** — purposeful, synchronised, licensed.
3. **Ambience** — quiet, optional, at most one per film.

**Music is forbidden. Not discouraged — forbidden.** No beds, no stings, no
loops, no "just a little something under it". `assertNoMusic()` refuses to mix
it, preflight fails it, and QC fails a delivery that contains it.

The job is not "add notification sounds". The job is to make the viewer *feel*
the interface, the turn, and the confirmation without noticing a single effect.

---

## 0 · The test every cue must pass

Before a cue goes in the plan, answer all four:

1. **What visual event does it land on?** An effect synchronised to nothing is noise.
2. **What does it tell the viewer that the picture does not?** If it adds nothing, cut it.
3. **Would the film be worse without it?** If not, cut it.
4. **Is it audible under the words, without competing with them?** If either answer is no, fix the level or the timing.

A 45-second advertisement usually carries **6–12 cues**. If you have 25, you
have wallpaper, and wallpaper is music by another name.

---

## 1 · Where sounds come from

Two sources are wired in, both free and legitimately licensed for commercial use:

| source | licence model | attribution | how it is fetched |
| --- | --- | --- | --- |
| **OpenGameArt.org** | per asset: CC0, CC-BY 3.0/4.0, GPL | CC0: none · CC-BY: required | parse the asset page for Author, Licence(s), file |
| **Mixkit** (Envato) | Mixkit Free License | none | numeric item id on a category page |

Both allow commercial use inside a produced video. Neither requires a key.

**Do not use:** YouTube rips, "free sound effect" aggregator sites without a
stated licence, anything from a paid library you have not bought, anything whose
licence you cannot name. A sound being downloadable is not permission.

Other acceptable sources if you verify them: Freesound (CC0/CC-BY items, needs a
key for the API), Pixabay (Pixabay Content Licence), Internet Archive (per item).
Add any new licence to `LICENCE_POLICY` in `scripts/lib/sfx.mjs` **with its
commercial-use status** before you use it — never invent a licence string.

### The licence rule, enforced

- A cue with no licence record **cannot be resolved**, so it cannot render.
- A non-commercial licence string (`-NC`, "personal use only", "all rights
  reserved") is refused at fetch time.
- CC-BY is allowed but **must be credited**: `npm run sfx -- report <slug>` prints
  the exact credit line. Put it in the video description. An uncredited CC-BY
  asset is a licence violation even though it renders.
- Prefer CC0 / Mixkit. A delivery with no attribution obligation is a delivery
  nobody can complain about.

---

## 2 · Categories (and what each is for)

| category | use it for | default level | never |
| --- | --- | --- | --- |
| `notification` | a message arriving, an alert, a delivery confirmation | −16 dB | a ringtone; a phone alarm |
| `ui` | a click, a key press, a selection, a row activating | −16 dB | a cartoon "boing" |
| `transition` | a whoosh under a scene change | −21 dB | a riser, an impact, a drum |
| `feedback` | success, completion, processing, a subtle error | −17 dB | a level-up jingle, applause |
| `ambience` | a quiet room tone where a scene would otherwise be silent | −34 dB | rain under a product demo for no reason |

Defaults live in `scripts/lib/sfx.mjs`. A cue may override its own `volume`.

**Do not use every category in every film.** A film with no interface moments has
no `ui` cues and that is correct. Match the sound to the story, not to the list.

---

## 3 · Sourcing workflow

```bash
# 1. What is already available? Check the library before searching the web.
npm run sfx -- list

# 2. Search both sources
npm run sfx -- search "message notification" --limit 6
npm run sfx -- search "whoosh" --source mixkit --limit 6

# 3. Fetch from an asset page (the licence is parsed from the page itself)
npm run sfx -- fetch https://opengameart.org/content/click --category ui --name "UI click (soft)"

# 4. Or a Mixkit item, by the id shown in search
npm run sfx -- fetch mixkit:2354 --category notification \
  --category-page https://mixkit.co/free-sound-effects/notification/ --name "Message pop alert"

# 5. Verify the whole library: licence, file presence, decodability, length
npm run sfx -- verify

# 6. Hear them in order, as one file
npm run sfx -- audition
```

`fetch` refuses: a direct file URL with no stated licence, an HTML page instead
of audio, a non-commercial licence, music, a file under 20 ms, and anything over
8 s (45 s for ambience). Each refusal names the fix.

What gets recorded automatically, in `library/sfx/catalog.json`:

```jsonc
{ "id": "message-pop-alert", "category": "notification",
  "file": "files/notification/message-pop-alert.mp3",
  "source": "mixkit", "page": "https://mixkit.co/free-sound-effects/notification/",
  "licence": "Mixkit Free License", "author": "Mixkit (Envato)",
  "commercial_use": true, "attribution_required": false,
  "downloaded": "2026-12-10", "duration": 1.10, "sample_rate": 44100, "channels": 2 }
```

Without that record the cue cannot render. Provenance is not paperwork; it is
the difference between an ad and a liability.

---

## 4 · Synchronisation — the part that separates design from decoration

Cues live in `plan.json`:

```jsonc
"sfx": {
  "ducking": true,
  "duckAmount": 0.32,
  "cues": [
    { "id": "msg-in", "sfx": "message-pop-alert", "at": 33.86, "volume": -20,
      "purpose": "the first enquiry arrives in the inbox simulation" }
  ]
}
```

`at` is **seconds on the final timeline** — the same clock the scenes use.

### Finding the right time

```bash
npm run sfx -- events <slug>      # every scene, and which ones animate elements
```

An event time is *when the element actually appears*, not when the scene starts:

| card | the element | cue lands at |
| --- | --- | --- |
| `ui` | rows land one by one, then a badge resolves | rows `at + 0.55 + i × 0.14`; state change `at + 0.85 + rows × 0.14` |
| `process` | nodes draw in sequence | `scene.at + 0.50 + i × 0.26` |
| `mechanism` | parts appear | `scene.at + 0.30 + i × 0.16` |
| `stat` | counter runs 1.0s | `scene.at + 0.25` (on the start of the count) |
| `kpi-row` | cells land, each number counts | `scene.at + 0.25 + i × 0.16` |
| `bars` | bars grow left→right | first bar `scene.at + 0.25` |
| `donut` | arc sweeps | `scene.at + 0.20` |
| `timeline` | events land on the rail | `scene.at + 0.45 + i × 0.24` |
| `compare` | before → after → verdict | `+0.15` · `+0.35` · `+1.05` |
| `cta` | the action pill settles | `scene.at + 0.8` |
| `chapter` / `statement` / `quote` | one idea reveals | usually **nothing** — the cut itself is the event |

The full table, with the source expression beside every number, is
`skills/motion-graphics/SKILL.md` §Sound opportunities. It is the only copy:
duplicating it here is how the two drift apart.

Rules:

- **Land on the frame, not near it.** ±30 ms reads as synchronised; ±150 ms reads
  as sloppy; ±400 ms reads as a mistake.
- **One cue per event.** Three clicks for three rows is right; three clicks inside
  200 ms is a rattle.
- **Never on the first word.** The hook's opening syllable belongs to the voice.
  Keep the first 300 ms clear.
- **Never mid-word.** If speech is dense at that moment, move the cue to the
  nearest gap, or drop it. The narration is the reference.
- **Cross-check with the waveform.** `analysis/audio.json` has every pause; put a
  whoosh in a pause, not over a consonant.

---

## 5 · The mix

`scripts/lib/mix.mjs`, and placed into the Resolve timeline by `build_timeline_from_plan`:

```
narration ─┬─────────────────────────────────────────┐
           └─ highpass 1.5k · gate ─ key ─┐           │
cues ─ fade ─ delay ─ SFX bus ─────────────┴─ duck ──┴─ amix ─ loudnorm −16 LUFS ─ WAV
```

- **Narration** is converted once to the mix format, never faded or compressed by
  itself. It is the reference; everything else moves around it.
- **Every cue** gets a fade in (10 ms default) and out (80 ms default), so no cut
  clicks, plus a `maxDur` trim where the tail would run into the next beat.
- **Ducking**: the effects bus is sidechained from the speech band, so anything
  under a phrase steps back 2–4 dB automatically. `"ducking": false` disables it —
  do that only when you have hand-balanced every cue.
- **Final loudness**: `loudnorm I=-16 TP=-1.5` applied once to the mix, so the
  delivery target holds whether there are cues or not.

Escape hatches:

```bash
node scripts/sfx.mjs <slug> --mix-only      # rebuild the audio stem only (fast)
node scripts/sfx.mjs <slug> --no-sfx        # narration only — diagnostic, never a delivery
```

---

## 6 · Inspect the audio (not just the picture)

`node scripts/inspect.mjs` measures the delivery by **subtracting the narration stem from
the mixed soundtrack** (`scripts/lib/check-mix.py`). It reports, per cue, how far
above the noise floor and the speech it sits. This is the only honest way to
answer "is my effect actually in there?" when the voice peaks at 0 dBFS.

What it checks:

| check | fail condition |
| --- | --- |
| Every cue present | no residual energy at the cue's timestamp |
| Cue audible but not dominant | cue >3 dB **above** the speech under it |
| Cue not buried | cue >30 dB **below** the speech (a cue nobody hears is not design) |
| No music bed | continuous energy in the gaps between phrases, within 24 dB of speech |
| Ambience discipline | more than one ambience cue, or ambience louder than −28 dB |
| Licensing | any cue without a cleared licence, or flagged as music |

Then **listen**. The numbers catch a missing swoosh; they cannot catch a swoosh
that is technically present and creatively wrong.

---

## 7 · Designing by beat

| beat | sound | why |
| --- | --- | --- |
| Hook | nothing in the first 300 ms; optionally one tonal mark after the first clause | the voice must own the opening |
| The problem appears | a single soft `ui` tick as the element lands | confirms the thing exists |
| The turn (`chapter`) | one short whoosh, −24 to −27 dB | signals a change of register, not excitement |
| The mechanism | ticks as parts connect, one per node | makes the system feel built, not listed |
| The proof (`ui`) | notification per row, then ONE success tone when a row changes state | this is the emotional peak |
| The close | one settle tone under the CTA, or nothing at all | silence before the ask is stronger than a sting |

**Restraint reads as premium.** A film with eight well-placed cues feels
expensive; one with thirty feels like a mobile game.

---

## 8 · Failure modes

| symptom | cause | fix |
| --- | --- | --- |
| Effects feel pasted on | cues placed at scene starts, not on elements | use `npm run sfx -- events` and the card's stagger |
| Mix sounds busy | too many cues | cut the decorative half. If a cue does not mark an event, delete it |
| Narration sounds muddier | effects too loud or too dense under speech | lower 3 dB; enable ducking; move cues into pauses |
| Every effect sounds the same | one source, one category | vary source and density, not just pitch |
| Feels like there is music | ambience too loud, or a long tonal effect | ambience ≤ −28 dB, one per film; trim effect tails |
| A cue "does not play" | `--no-sfx` was used, or the cue was after `plan.duration` | check the render log; preflight catches the latter |
| QC says a cue is missing | it is genuinely buried | raise 2–3 dB, or move it off the word |
| QC says music is present | something loops, or ambience is too loud | find it with `npm run sfx -- report <slug>` |

---

## 9 · Storage

Sound effects live in `library/sfx/files/<category>/` and are shared by every
project — do not copy them into `projects/`. The migration path is one line in
`catalog.json` (`file`), so nothing is duplicated. Keep the library under ~15 MB;
`fetch` reports the total and refuses anything absurd. Ambience is the only
category allowed to be long, and one is enough.

---

## 10 · The short version

Find a sound that means something. Put it exactly where the thing happens. Keep
it quieter than the voice. Check that it is licensed. Listen. Cut a third of
them. **No music.**
