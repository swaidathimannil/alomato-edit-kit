# Skill · visual storytelling

How to decide what a scene *is* before deciding what it animates. This is the
skill that separates a film from a deck of well-set sentences.

## The one question

Before a scene is written, answer this in one sentence:

> **What does the audience have to understand at the end of this beat that they
> did not understand before it began?**

If the answer is "the same thing, phrased differently", the beat is not a beat —
cut it. Most films that feel long are films where two scenes argue the same
point in two costumes.

Then answer a second question, which is the whole reason this skill exists:

> **What would this look like if a camera were pointed at it?**

A person waiting for a reply. A clock. A phone face-up in a dark room. An inbox.
A calendar slot filling. A ledger. If nothing physical can be pictured, the beat
is probably an assertion and belongs in the narration, not on screen — or it
needs to be *made* physical (a counter, a trace, a before/after), not typeset.

## The seven families

Every card belongs to one family. Choose the family from the beat's job, not
from what looks good in isolation.

| family | what it is | earns its place when | never use it for |
| --- | --- | --- | --- |
| **footage** | a real moving shot | the beat is a place, a motion or a moment | an abstraction a shot cannot show |
| **human** | *not used in this brand* — no people on screen | never | any person, silhouette included |
| **interface** | a screen the audience would hold | the proof is a product behaviour | inventing a dashboard nobody would use |
| **diagram** | a mechanism, drawn as structure | order, dependency or flow is the point | more than one idea per diagram |
| **data** | a number or a shape that proves | there is a number with a source | a number with nothing behind it |
| **metaphor** | a figure standing in for the idea | the argument is emotional | literal explanation |
| **typography** | the words are the image | the sentence is the argument, or a register change is needed | anything with a mechanism to show |
| **brand** | identity | the end, or a deliberate breath | opening a film |

A film needs at least three families in five scenes, no family above ~45%, and
never three in a row. The **planner** enforces all three and refuses a plan that
breaks them — you do not have to remember the numbers, you have to fix the plan.


## The visual plan

`visual-plan.json` is per scene, and preflight refuses a plan without one:

```json
{
  "id": "gap",
  "objective": "name the eight hours and change the film's register",
  "audience_should": "accept that this is the thing being sold",
  "why_this_treatment": "A chapter card, ink, free of ornament — the register change earns a full-frame statement.",
  "composition": "centred display type, ink ground",
  "moves": "Words mask in slowly. Nothing else.",
  "holds": "The ink.",
  "transition": "mask:up:0.55",
  "sound": "gap-whoosh on the incoming cut only"
}
```

- `objective` — what the beat has to achieve.
- `audience_should` — what they should think or feel as it leaves.
- `why_this_treatment` — **why this family, for this beat**. This is the field
  that makes the plan worth writing; "it looks nice" is a finding.
- `moves` / `holds` — the one thing that animates, and what must stay still so
  the eye has somewhere to rest.
- `transition` in, `sound` cue.

```bash
python3 resolve/lib/plan_timeline.py projects/<project> --check   # does the plan hold together?
node scripts/preflight.mjs <project>                              # composition, art direction, narration sync
```

`visual-plan.json` is the reviewable artefact: a composition table, the prose
reason for every scene, and the family mix.

## Treatments, compared

For a hook or a key beat, write **two or three** treatments and pick one. The
comparison is the work; the choice is the output. `npm run direction -- <slug>
--scaffold` prints the questions a direction must answer, each with the
it pairs and why.

Example, for "nobody replied until morning":

1. **typography** — the sentence at display size, the time as its only ornament.
   Honest, fast, cheap; risks being the third text card in a row.
2. **object** — a phone face-up in ink light, three unread threads. Slower to
   read, far more memorable, and it makes the absence visible.
3. **split** — before/after of the reply time. Reads as proof, not as feeling.

Chosen: **object**, because the beat is about absence, and only the object shows
something *not* happening. The second split treatment was saved for the close,
where a comparison is genuinely the point.

## The hook's first frame

No logo-first opening. The first frame carries the hook's *evidence* — the
number, the time, the message, the empty inbox — and the claim sits beside it.
The mark appears when the argument is done.

## Rhythm

A film reads as: **evidence → evidence → turn → mechanism → consequence →
close**. Vary the register every few scenes: a full-bleed ink chapter after
three light scenes is worth more than any transition. Alternate dense and quiet
compositions; a film where every frame is full is a film with no emphasis left.

## Checking the whole film

```bash
python3 resolve/lib/plan_timeline.py projects/<project> --check  # variety, anchors, timing
node scripts/preflight.mjs <project>        # composition, art direction, narration sync
npm run direction -- <slug> --scaffold   # the questions this film's direction must answer
node scripts/inspect.mjs <project>          # contact sheets + scene strips on the real frames
```

The last one matters most: the plan can be varied and the *film* still monotone.
Scene strips in `out/qc/scenes-01.jpg` show three frames from every scene in
order — the fastest way to see a repeated composition is to look at a strip.
