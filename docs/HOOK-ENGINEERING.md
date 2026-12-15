# Hook engineering

Reference for the hook system: the file format, the scorecard, the gate, and how
it connects to the rest of production.

Procedure and craft: `skills/hook-engineering/SKILL.md`.
This page is the implementation reference.

---

## 1 · Where it sits in production

```
brief
  └─ npm run hook -- <slug> --brief      → research/audience.md + hooks.json templates
       ├─ research/audience.md           nine sections, every claim marked VERIFIED|HYPOTHESIS
       └─ research/hooks.json            ≥15 candidates, ≥6 mechanisms
  └─ npm run hook -- <slug> --gate       → exits 1 until one candidate passes
       └─ research/hooks.json.approved   recorded automatically
  └─ scriptwriting                       the body is written to fulfil the approved hook
  └─ preflight                           re-checks the approval and that scene 1 carries it
```

Nothing in the pipeline can skip the gate: preflight fails a marketing plan whose
approved hook no longer passes, and warns when the first scene's copy does not
carry the approved hook's language.

---

## 2 · `research/hooks.json`

```jsonc
{
  "project": "lead-engine",
  "approved": "h01",              // written by --gate, not by hand
  "candidates": [
    {
      "id": "h01",
      "family": "specific-scenario",        // one of 13 mechanisms
      "mechanism": "specific-number",       // the curiosity engine, named
      "spoken": "It's 11:47 at night. A customer just messaged three interior studios at once.",
      "visual": "A phone in the dark: three unanswered threads, timestamps 11:46 and 11:47.",
      "on_screen_text": "11:47 PM",         // ≤6 words
      "audience_reaction": "recognition — 'that was my Tuesday'",
      "why_it_works": "A specific time and a specific number of competitors turns an abstract cost into a scene the viewer has lived.",
      "product_connection": "Opens onto who answered first, which is what the system sells.",
      "story_connection": "The film follows the one studio that answered in 60 seconds.",
      "transition": "'Two of them are asleep.' — cut to the third studio's reply.",
      "scores": { "attention": 9, "curiosity": 9, "relevance": 9, "specificity": 10,
                  "impact": 9, "visual": 9, "delivery": 9, "product": 8, "originality": 8 },
      "rejections": { "generic": false, "interchangeable": false, "no-curiosity": false,
                      "unsupported": false, "unclear": false, "no-visual": false,
                      "explains": false, "self-intro": false, "overpromise": false },
      "review": {
        "attention": { "verdict": "keep",   "weakness": "…", "fix": "…" },
        "audience":  { "verdict": "keep",   "weakness": "…", "fix": "…" },
        "director":  { "verdict": "revise", "weakness": "…", "fix": "…" }
      }
    }
  ]
}
```

---

## 3 · The scorecard (100 points)

| criterion | weight | key |
| --- | --- | --- |
| Immediate attention potential | 20 | `attention` |
| Curiosity | 15 | `curiosity` |
| Audience relevance | 15 | `relevance` |
| Specificity | 10 | `specificity` |
| Emotional / intellectual impact | 10 | `impact` |
| Visual potential | 10 | `visual` |
| Spoken delivery | 10 | `delivery` |
| Product relevance | 5 | `product` |
| Originality | 5 | `originality` |

Each scored 0–10; the total is weighted. **Pass mark 85.** Scoring is required
for all nine — a missing criterion fails the hook, which stops an agent scoring
"the bits it likes".

---

## 4 · The gate

A candidate is approved only if **all** of these hold:

1. All nine criteria scored, total ≥ 85.
2. No critical rejection marked `true`.
3. No mechanical trap detected in `spoken`.
4. All three reviews present, each with a weakness of ≥ 8 characters, none
   `reject`.
5. `story_connection` and `transition` filled in.
6. A recognised `mechanism` and a real `why_it_works`.
7. The **candidate set** is diverse (see §5).

### Mechanical traps

Detected from the text, because they are the failure mode of an agent writing
fifteen variations at speed:

| key | catches |
| --- | --- |
| `self-intro` | "We are…", "I'm…", "At X, we…", "Welcome to…" |
| `vague-open` | "In today's…", "Ever wondered…", "Imagine…", "What if I told you…" |
| `buzzword` | unlock, supercharge, revolutionise, game-changing, seamless, next-level |
| `category` | "Businesses need…", "People should…" |
| `question-weak` | a yes/no opener the viewer can answer "no" to |

---

## 5 · Diversity gate

Two measurements, both blocking:

- **Distinct families.** At least `max(5, 60% of candidates)` different families.
  Fifteen `curiosity` candidates is one idea in fifteen costumes.
- **Paraphrase detection.** Token-set Jaccard similarity between every pair;
  ≥ 0.5 is a paraphrase and fails the set. Reordering a sentence, swapping a
  synonym or changing 11:47 to 11:48 does not make a new hook.

A failure blocks the whole set — not just the offending pair — because approving
"the best of six rewordings" is exactly the behaviour the gate exists to prevent.

---

## 6 · Adversarial review

Three perspectives, each of which **must** name a weakness:

| key | reviewer | what they answer |
| --- | --- | --- |
| `attention` | Attention strategist | Would this interrupt scrolling? Name the moment. |
| `audience` | Target audience representative | Would the intended viewer care? In their voice. |
| `director` | Creative director | Original, interesting, visually compelling? What is still weak? |

`npm run hook -- <slug> --adversarial h01` prints the prompts for one candidate.
A review whose `weakness` is empty or shorter than a sentence fails the gate:
a review with no criticism is not a review.

---

## 7 · Claims

Preflight scans the plan for numbers and fails a card that asserts one without a
`source`, in any project where the hook gate applies. It also rejects
unconditional promises (`guaranteed`, `proven to`, `100% safe`, `never fails`).

The demo project shows the honest pattern: its only on-screen number carries
`"source": "Illustrative: the demo system's own reply time, not a client result."`

---

## 8 · Files touched by the upgrade

| file | role |
| --- | --- |
| `scripts/lib/hook.mjs` | scorecard, rejections, mechanical traps, diversity, gate |
| `scripts/hook.mjs` | CLI: `--brief`, `--show`, `--gate`, `--adversarial` |
| `scripts/preflight.mjs` | re-gates the approved hook; claim validation |
| `skills/hook-engineering/SKILL.md` | the craft: research → 15 candidates → review → rewrite |
| `skills/scriptwriting/SKILL.md` | hook-first rule, payoff rule |
| `config/hook.example.json` | a filled-in example candidate |
