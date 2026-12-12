# Skill · scriptwriting

Write narration that sounds like a knowledgeable person explaining something
they have actually done. Not an article read aloud. Not an advertisement.

## Before a sentence is written

**For a marketing video, the hook comes first and it is gated.**
`skills/hook-engineering/SKILL.md` → `npm run hook -- <slug> --gate`. Do not
write the body of a script around an opening that has not been approved: you
will end up protecting a weak hook instead of serving the story.

1. **Audience, precisely.** "Owners of 5–40 person service businesses who answer
   their own WhatsApp" — not "businesses".
2. **The one thing they should remember.** If you cannot say it in one sentence,
   the video is not ready.
3. **Why they should believe you.** A real number, a real mechanism, a real
   constraint you are willing to name.
4. **The objective.** Awareness and booking are different scripts.
5. **Research** if it is factual. Verify claims against primary sources. Record
   in `NOTES.md`: claim → source → how it appears on screen (or "not used").
   **Never put a number on screen you cannot source.** If you have no data, say
   something true without a number.

## Structure that works for short-form brand films

| Beat | Share of runtime | Job |
| --- | --- | --- |
| Hook | first ~4s | The **approved** hook from `research/hooks.json`. It has already survived a scorecard, nine rejections and three adversarial reviews — do not rewrite it here. |
| Tension | next ~25% | Name the cost, in the audience's own terms. |
| Turn | ~15% | The mechanism changes. This is where the film earns belief. |
| Proof | ~35% | How it works, concretely, with the smallest true detail. |
| Close | ~20% | The consequence, then the ask. |

Landscape/explainer pieces stretch the same beats; they do not add new ones.

## Rules

- **Concrete beats abstract.** "At 11:47 at night" outperforms "after hours".
  A specific time, a specific number, a specific object.
- **Short sentences.** If a sentence has three clauses, it is two sentences.
- **One idea per sentence.** The listener cannot re-read.
- **Write for the pause.** Speech generation respects punctuation. A comma is a
  breath; a full stop is a beat.
- **Say the consequence out loud.** Do not imply it and hope. "The first reply
  usually wins" is the line; the viewer should not have to derive it.
- **Do not sell in the middle.** The proof section builds trust; a CTA there
  destroys it.
- **No hype vocabulary.** Unlock, supercharge, revolutionise, game-changing,
  seamless, cutting-edge, leverage (as a verb), elevate. Delete on sight.
- **No "AI magic".** Alomato sells systems that do specific work. Name the work.
- **Pay off the hook.** The last line must resolve the tension the first line created — not restate it.
- **No filler.** If a sentence could be deleted without loss, delete it before the
  audio exists; after the audio exists it is permanent.
- **Read it aloud, always.** If you stumble, the narrator will too.

## Emotional arc

Emotion must come from the material, not be sprinkled on it.

- **Curiosity** — for a hook that withholds one specific thing.
- **Concern** — for a cost the audience is already paying.
- **Surprise** — for a mechanism that is simpler than expected.
- **Relief** — for the close, once the problem is answered.
- **Confidence** — the default register of the whole piece.

Do not stack four emotions into 30 seconds. Pick two and let the argument carry
the rest. Never write "imagine…" or "picture this" — describe the thing instead.

## Tags: where the expression actually goes

| You want | Mechanism |
| --- | --- |
| A pause at one point | `<short pause>` / `<long pause>` inline |
| A breath, a sigh, a gasp | `<breath>`, `<sigh>`, `<gasp>` inline |
| The whole turn whispered | Style field: *"whispered, urgent"* |
| The whole turn serious | Style field: *"low, serious, matter-of-fact"* |
| A word stressed | Capitalise it: `That is the WHOLE point.` |
| Hesitation | Punctuation: `It's… not quite that.` |

Tags are performance instructions to the speech model. Spoken words are for the
audience. Never mix them: no "[cut to phone]" — that is a visual, and it belongs
in the storyboard.

## Deliverables per script

1. `GOOGLE-AI-STUDIO-SCRIPT.txt` — paste-ready, tags and words only
2. `VOICE-DIRECTION.txt` — voice, accent, pace (wpm), emotional curve, avoids,
   plus the copy-pasteable Style string
3. `SCRIPT-STORYBOARD.md` — segments `SEG-01…` with intended length, the visual
   idea, and on-screen text
4. `script/narration.txt` — plain text of the spoken words only (no tags), used
   later by `align` to reconcile ASR spelling against what was written

Then run `npm run check-speech -- <slug>`.

## Example shape (45s vertical, automation studio)

```
<short pause> It's 11:47 at night. A customer just messaged three interior
studios at once. <short pause> Two of them are asleep. <sigh> The third answers
in under a minute. <short pause> Guess which one gets the project.

<breath> Most businesses don't lose customers on price. They lose them in the
gap — the eight hours between someone showing interest, and someone replying.
...
```

Why it works: a specific time, a specific number of studios, one measured
comparison, no adjectives about the brand, and the argument is complete before
the CTA appears.

## Malayalam

See `docs/GOOGLE-AI-STUDIO-GENERATE-SPEECH.md` §3. Malayalam script, English
technical terms where a real speaker would use them, tags in English, spoken
rhythm rather than written register.
