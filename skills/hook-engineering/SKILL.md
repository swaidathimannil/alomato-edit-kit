# Skill · hook engineering

Every marketing video gets one opening. If it fails, nothing after it is watched.
This skill is the procedure that stops an agent shipping the first competent line
it thinks of.

**The rule:** a hook is not approved because it exists, because it scored well,
or because the script is otherwise finished. It is approved when it survives the
gate in `npm run hook -- <project> --gate`.

---

## 0 · What this is not

- Not a headline generator. You still have to think.
- Not permission to invent evidence. Research is marked `[VERIFIED: source]` or
  `[HYPOTHESIS]`; a fabricated statistic is a defect, not a shortcut.
- Not a scoring exercise. The score exists to slow you down long enough to
  reject the weak ones. The rejections are what actually gate.

---

## 1 · Audience research (before a single hook)

Write `research/audience.md`. Nine headings, filled with real understanding:

| heading | the question that matters |
| --- | --- |
| Target audience | Not "businesses". A role, a size, a situation. |
| Context | What are they doing when this interrupts them? |
| Real problems | Three they would admit out loud. |
| Existing assumptions | What do they already believe about the cause? |
| Frustrations | What have they tried that failed — and why? |
| Desires | What they want, in their words. |
| Objections | Why would they not buy? What frightens them? |
| Specific situations | One moment where the problem becomes visible. |
| What would make them curious | The thing they don't know they want to know. |

Mark every claim. `[VERIFIED: URL]` or `[HYPOTHESIS]`. A hypothesis is honest;
a fake number is not. If the brief gives you nothing, hypothesise deliberately
and say so — do not manufacture market research.

**The single most useful question:** *what would they say to a friend, not to us?*
That sentence is usually closer to a hook than anything written for the brand.

---

## 2 · Fifteen candidates, not fifteen variations

Write ≥15 into `research/hooks.json`, across at least **6 different mechanisms**:

```
specific-scenario · hidden-consequence · contradiction · unexpected-observation
relatable-situation · open-loop · counterintuitive · before-after
emotional-recognition · pattern-interrupt · assumption-question · visual-surprise
curiosity · hidden-consequence
```

Each candidate needs all of these fields (the gate checks every one):

| field | what it must contain |
| --- | --- |
| `spoken` | The first line, exactly as it will be said. One breath. |
| `visual` | The first frame. A picture, not a mood. |
| `on_screen_text` | ≤6 words, if any. |
| `audience_reaction` | What the viewer feels or thinks — precise. |
| `mechanism` | The curiosity mechanism, named. |
| `why_it_works` | One sentence of psychology. If you cannot write it, you do not know why it works. |
| `product_connection` | How this opens onto what Alomato actually does. |
| `story_connection` | How the rest of the video fulfils the promise. |
| `transition` | The beat that carries into scene 2. |
| `scores` | Nine criteria, each /10. |
| `rejections` | Nine yes/no questions, answered honestly. |

**Diversity is enforced.** The gate measures shared language between candidates
and counts distinct mechanisms. Paraphrases are rejected as a set — five
rewrites of one idea is one idea.

---

## 3 · Scoring — 100 points

| criterion | weight | the question |
| --- | --- | --- |
| Immediate attention potential | 20 | Does the first second interrupt a thumb? |
| Curiosity | 15 | Is there an open loop they must close? |
| Audience relevance | 15 | Would *this* viewer recognise *their* situation? |
| Specificity | 10 | Concrete nouns, real times, real numbers? |
| Emotional / intellectual impact | 10 | Is something felt, not merely understood? |
| Visual potential | 10 | Can frame one carry it without words? |
| Spoken delivery | 10 | Can a person say it in one breath, and does it land? |
| Product relevance | 5 | Does it point at what Alomato does — without naming it? |
| Originality | 5 | Would it survive being read next to ten competitors' ads? |

**Pass mark: 85/100.** An 85 that is safe and unremarkable is still not good
enough; see §5.

---

## 4 · The eight critical rejections

One honest "yes" rejects the hook, **whatever the score**:

1. Sounds generic.
2. Could advertise almost any business.
3. No meaningful curiosity.
4. Makes a claim the video cannot support.
5. Hard to understand on one hearing.
6. No compelling visual execution available.
7. Requires too much explanation.
8. Introduces the company unnecessarily.
9. Promises something the video does not deliver.

The tool also detects, mechanically, the openings that read fine in a document
and die in a feed:

| pattern | why it fails |
| --- | --- |
| "In today's world…", "Ever wondered…", "Imagine…" | the same hook every model writes |
| "We are…", "At X, we…" | the viewer is not in it yet |
| "Businesses need to…" | starts from a category, not a person |
| unlock · supercharge · revolutionise · seamless · next-level | words that carry no information |
| "Do you want more leads?" | a yes/no question the viewer can answer "no" |

If you genuinely believe a banned pattern is the strongest possible opening, say
so explicitly in `why_it_works` and justify it — but expect the gate to disagree,
and rewrite rather than argue.

---

## 5 · Adversarial review

Every finalist faces three reviewers, and **every reviewer must name a weakness**.

| reviewer | asks | must produce |
| --- | --- | --- |
| Attention strategist | Would this interrupt someone scrolling? | verdict, the exact moment of interruption, the weakness |
| Target audience representative | Would the intended viewer care enough to spend 40 seconds? | verdict, in their voice, the weakness |
| Creative director | Is this original, interesting, visually compelling? | verdict, what is still weak, the fix |

A review with no criticism fails the gate. That rule exists because the first
review is always flattering.

Then: **rewrite the winner against the three weaknesses and re-score it.** The
approved hook should be the second or third version, not the first.

---

## 6 · Visual hook engineering

The spoken hook and the visual hook must reinforce each other, and the visual
must work with the sound off.

| element | requirement |
| --- | --- |
| First-frame composition | One focal point. Something to read within 0.4s. |
| First-second action | Movement that means something — a thread appearing, a counter running, a cut. |
| Typography | The brand's display weight; one idea; no paragraph. |
| Motion direction | In from where the eye already is. Text rises from a mask; cards rise and settle. |
| Sound opportunity | Note it here, implement it in the sound-design step: a message pop as the thread lands, a click as the button activates. |
| Transition out | The line that turns the hook into the story. |
| Silent comprehension | Mute the video: the premise must still be legible. |

Cards that carry hooks well: `hero` (opening claim + kicker), `statement` (one
line, full frame), `ui` (a product moment as proof), `chapter` (a hard turn).
`resolve/fusion/components/` has the component list; `npm run direction -- <slug> --scaffold` asks for this film's palette.

---

## 7 · From approved hook to finished script

The rest of the film must *pay off* the hook, in this order:

1. **Immediate second beat** — no introduction, no "in this video". Continue.
2. **Tension** — name the cost in the audience's words.
3. **Turn** — the mechanism; this is where belief is earned.
4. **Proof** — the smallest true detail, shown rather than claimed.
5. **Close** — consequence, then the ask. It must answer the opening line.

Rules:

- No filler, no repetition, no restating the hook as a conclusion.
- Every scene changes the state of the argument. If a scene could be removed
  without loss, remove it.
- No artificial cliffhanger. The hook promises a payoff; the film delivers it.
- The ending connects to the opening — not by repeating it, but by resolving it.

Then run `npm run check-speech -- <slug>` before audio generation.

---

## 8 · Formats

| type | what the hook must do differently |
| --- | --- |
| Direct response | The hook must imply the offer without naming the price. |
| Problem–solution | Open on the problem, never the solution. |
| Product demo | Open on the *result*, then rewind to the mechanism. |
| Educational | Open on the misconception, not the syllabus. |
| Founder-led | Open on the moment it went wrong, not the origin story. |
| Story-driven | Open in the middle of the scene, not at the beginning. |
| Myth-busting | State the myth flatly, then break it in the next breath. |
| Comparison | Show the gap between the two states before either is explained. |
| Brand awareness | The hook can be a feeling, but it still needs a concrete image. |
| Case study | Only with real, sourced numbers. Otherwise it is a story, not a case. |

---

## 9 · Malayalam and Malayalam–English

- Malayalam in Malayalam script. English technical and business terms stay in
  Latin script where a real speaker would use them (`workflow`, `lead`,
  `WhatsApp`, `calendar`).
- No literary Malayalam, no translated-out-of-English constructions. Write for
  the mouth: short clauses, natural connectors (`അതുകൊണ്ട്`, `അപ്പോൾ`).
- A hook can be half and half — that is how people actually speak — but the
  first three words should be in whichever language the audience thinks in.
- Audio tags stay English (see `docs/GOOGLE-AI-STUDIO-GENERATE-SPEECH.md`).

Example of the difference:

```
✗ formal       ഇന്നത്തെ കാലഘട്ടത്തിൽ ഉപഭോക്തൃസേവനം അത്യന്താപേക്ഷിതമാണ്.
✓ spoken       രാത്രി പതിനൊന്നരയ്ക്ക് ഒരു message വരുന്നു. <short pause> മൂന്ന് studios.
```

---

## 10 · Claims

Never invent: testimonials, customers, revenue improvements, conversion lifts,
business statistics, guaranteed results, or product capabilities.

- Real numbers need `source` in the card data. Preflight checks.
- A hypothetical must be *labelled* hypothetical — in the card, not just in your
  head. "Illustrative" in the data is honest; an unlabelled number is a lie.
- A strong hook is never worth a false claim. If the honest version is weaker,
  the answer is a sharper honest version — not a bigger claim.

---

## 11 · Commands

```bash
npm run hook -- <slug> --brief                 # the worksheet + templates
npm run hook -- <slug> --show                  # table of candidates and scores
npm run hook -- <slug> --adversarial h01       # what the three reviewers must answer
npm run hook -- <slug> --gate                  # PASS/FAIL; exits 1 on failure
```

`npm run preflight` refuses to pass a marketing project whose approved hook does
not still clear the gate, and warns if the first scene does not carry the
approved hook's language.

---

## 12 · The honest failure mode

Sometimes nothing passes. That is a finding, not a blocker: report the best
candidate's score and exactly which reasons it failed, rewrite two or three, and
run the gate again. What you must not do is lower the bar, invent the reviewer
notes, or approve the first idea because the brief has a deadline.

**A weak hook that ships is worse than a delay that produces a strong one.**
