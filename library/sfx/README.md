# Sound library

17 sound effects, licensed for commercial use inside a video, no music of any
kind. Read `skills/sound-design/SKILL.md` before using any of it.

```
catalog.json      every effect: source page, licence, licence URL, author, duration
files/<category>/ notification · ui · transition · feedback · ambience
auditions/        one WAV playing the whole library (regenerate: npm run sfx -- audition)
```

## Commands

```bash
npm run sfx -- list [--category ui]     # what exists
npm run sfx -- search "<query>"         # OpenGameArt + Mixkit (no key needed)
npm run sfx -- fetch <page-url> -c <category>   # add one; licence checked on download
npm run sfx -- verify                   # licence + file + probe audit of everything
npm run sfx -- audition                 # listen to the whole library in one file
npm run sfx -- events <project>         # visual events a cue can land on
npm run sfx -- report <project>         # licence ledger for one project's cues
```

## The two rules

**No music.** Not a bed, a loop, a sting, a pad, or an "ambient" thing with a
pulse. `assertNoMusic()` throws before a mix is built, the catalogue refuses a
`music` category, and QC of the finished file reports a bed if one ever appears.
Enforcement points are listed in `docs/SOUND-DESIGN.md` §1.

**No unlicensed audio.** Every entry names its `page` and `licence_url`, and the
licence must be one `scripts/lib/sfx.mjs` recognises as commercial-use. An entry
without provenance does not resolve, so it cannot reach a render. If an asset
needs attribution, `sfx report` prints the credit block — paste it in the
description; an uncredited CC-BY asset is a licence violation even though it
renders perfectly.

## Adding an effect

```bash
npm run sfx -- search "door close" 
npm run sfx -- fetch https://opengameart.org/content/... -c ui --name "door-close"
npm run sfx -- verify
```

Then check it is *short*. An effect that runs 3 seconds steals a beat from the
narration; use `maxDur` on the cue, or find a shorter sound.
