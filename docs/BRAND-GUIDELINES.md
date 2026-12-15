# Brand guidelines (video)

The operative rules for motion work. Full rationale in `brand/BRAND.md`; tokens
in `brand/tokens.css`.

## Colour

Only the seven tokens. Assign meaning, one accent per card:

| colour | means |
| --- | --- |
| warm background `#FBF3EE` | the default canvas — calm, human, light |
| white surface `#FFFFFF` | content that must be read as a discrete object |
| ink `#2E0D08` | text; dark scenes mark a turn |
| muted brown `#7C5A50` | secondary information only |
| primary red `#C02028` | the thing that matters in this frame |
| deep red `#8E1218` | emphasis, labels, gradient anchor |
| warm gold `#A65D17` | one small mark per film; never a fill |

Dark (`ink`) scenes: at most twice a minute. Red text on red fills: never.
Colour is not decoration — if a colour has no job in a frame, remove it.

## Type

Plus Jakarta Sans only. Display/H1 = 800 with −0.03em tracking. Labels = 700,
uppercase, +0.14em. Body = 500. Numbers are tabular. One idea per headline; if it
needs a sub-clause, it needs a second card.

## Composition

- Safe area respected on both aspects (9:16 accounts for platform UI).
- One focal point per frame; if you cannot name it, the frame is not finished.
- Generous but purposeful whitespace — empty is fine, unbalanced is not.
- Hairline grid and the eyebrow rule are the only structural ornament.

## Motion

| intent | motion |
| --- | --- |
| text arrives | mask reveal, word by word, 0.05–0.09s stagger, `power3.out` |
| a card arrives | rise 16–26px + fade, 0.5–0.7s |
| a number asserts | counter over ~1s, then hold |
| a rule or bar | draw left→right, `expo.out` |
| proof (a state change) | one badge flips, once |
| a scene leaves | fade + 18px up, ~0.3s, `power2.in` |

Nothing loops. Nothing glows. Nothing bounces except small badges
(`back.out(1.5)`), where the spring reads as precision. Ambient motion is limited
to the hero's ring motif and a faint wash — both exist to stop frames reading as
slides.

## Sound

Narration at unity after `loudnorm I=-16`. No music library is bundled: if the
user supplies a bed, it goes under the narration at roughly −24 LUFS, ducked. Do
not add SFX that are not motivated by something on screen.

## Never

Cityscapes · women as visual subjects · generic stock footage of people at
laptops · blue/purple gradients · neon · glow · chrome · HUD overlays · fake
dashboards · invented statistics · lorem ipsum · clip art · emoji in frame ·
three typefaces · a logo redrawn or recoloured.

## Accessibility

- Body text and labels meet contrast on their background (ink on warm background,
  white on ink).
- Captions on by default for vertical; they double as the silent-viewing mode.
- Important information is never carried by colour alone — pair it with a label
  or a shape.
