# Alomato brand system

Derived from the live site (https://swaidathimannil.github.io/alomato/) — its
CSS `:root`, its type stack, its component shapes. This is an extension of that
identity into motion, not a new identity.

## What Alomato is

The automation practice of Swaid Athimannil. It builds real systems for real
businesses with n8n, AI agents and no-code stacks: instant lead capture, smart
follow-up, workflow systems. The tone of the site is plain, direct, slightly dry
— "no agency layers, no 40-page decks", "your people do the work only people can
do". The video work must sound and look like the same person wrote it.

**Personality:** premium · modern · professional · technically credible ·
distinctive · trustworthy · human-first · cinematic without being theatrical.

## Colour — the whole palette

| Token | Hex | Role | Share of frame |
| --- | --- | --- | --- |
| `--alo-bg` | `#FBF3EE` | warm background | the default canvas |
| `--alo-surface` | `#FFFFFF` | cards, panels, caption chips | content, never full frame |
| `--alo-ink` | `#2E0D08` | primary text, dark scenes | text; dark at turns |
| `--alo-muted` | `#7C5A50` | secondary text | supporting copy only |
| `--alo-red` | `#C02028` | primary accent | emphasis, rules, data |
| `--alo-red-deep` | `#8E1218` | deep accent | gradient anchor, labels |
| `--alo-gold` | `#A65D17` | warm secondary | gradient end, one small mark |

Two derived gradients only:

- `--alo-grad-brand` — deep red → gold (`92deg`). The site's hero gradient.
- `--alo-grad-red` — red → deep red (`160deg`). Rules, bars, fills.

**Discipline:** one accent per card. Red is emphasis, not decoration — if
everything is red, nothing is. Gold appears once or twice in a film, usually as a
small label. Dark (`ink`) backgrounds are reserved for turns and section breaks;
at most twice a minute.

**Forbidden:** blue/purple AI gradients, neon, glow, chrome, bevel; any colour
that is not a token. Preflight fails a plan that introduces one.

## Typography

**Plus Jakarta Sans** — the site's typeface, bundled in `brand/fonts/`
(400 / 600 / 700 / 800, latin). It is the only typeface. No second family, no
serif accents, no mono.

| Role | Weight | Size (16:9) | Size (9:16) | Tracking |
| --- | --- | --- | --- | --- |
| Display | 800 | 148px | 126px | −0.035em |
| H1 (scene headline) | 800 | 104px | 89px | −0.03em |
| H2 (card headline) | 700 | 72px | 66px | −0.025em |
| H3 (sub-head) | 700 | 52px | 49px | −0.02em |
| Body | 500 | 38px | 34px | 0 |
| Label / eyebrow | 700 | 26px | 24px | +0.14em, uppercase |
| Stat numeral | 800 | 220px | 190–238px | −0.05em, tabular |
| Meta / counter | 600 | 24px | 22px | +0.08em, tabular |

Line height 0.96–1.14 depending on level. Headlines balance across lines
(`text-wrap: balance`), never leave one orphan word, never break a number from
its unit.

## Layout

- 8pt spacing grid, scaled for video: 8 / 16 / 24 / 32 / 48 / 64 / 96 / 136.
- Safe areas: 136px all round at 1920×1080; 72px horizontal and 150px vertical at
  1080×1920. Nothing important outside them — the 9:16 values account for
  platform UI.
- Radii: 26px for large surfaces, 16px for smaller ones, 999px for pills.
- Shadows: `--alo-shadow-soft` for cards, `--alo-shadow` for lifted elements.
  Never a coloured shadow, never glow.
- Structural motifs: hairline grid (very faint), the eyebrow rule, the ring (the
  logo's circle), and the red gradient rule. Nothing else.

## Logo

`brand/logo/alomato-mark.png` — the real asset, extracted from the site. Two
forms:

- **Mark only** — 34–46px at the top of a card, or 128px on the end card.
- **Lockup** — mark + "Alomato" in 800 weight, −0.03em tracking. Used on the CTA
  and end card.

Never redraw the mark, recolour it, add a container, rotate it, or place it on
red. Minimum clear space = the height of the mark's counter. It is dark wine red
on warm backgrounds only; on ink backgrounds, use it small and unmixed.

## Voice

Short sentences. Specific nouns. Real numbers with sources. Dry humour allowed,
enthusiasm rationed. Never: "unlock", "supercharge", "revolutionise",
"game-changing", "seamless", "cutting-edge", "AI magic". Never claim a result
that is not sourced.

## Motion

One easing family: `power3.out` in, `power2.in` out, `expo.out` for settles. Text
rises from a mask; cards rise 16–26px with a fade; counters run ~1s; rules draw
left→right; a badge may flip state once as proof. Nothing loops, nothing bounces,
nothing glows. Motion exists to place information, never to fill time.

## Surface-specific rules

- **Vertical:** one idea per frame; no two-column layouts; type larger relative
  to frame; captions bottom-anchored at 15%.
- **Landscape:** content may sit left with air at right; holds can be longer.
- **Never:** cityscapes, women as visual subjects, generic stock of people at
  laptops, futuristic HUDs, dashboards that are not the actual product.
