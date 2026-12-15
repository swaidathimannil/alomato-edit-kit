# Skill · faceless video

Complete, finished videos with no presenter. This is the default mode for
Alomato: the work is systems and outcomes, not a person on camera.

## What "faceless" means here

Not "no visuals" — *no talking head*. Everything on screen is authored or
acquired, and the two carry different weight.

**The correction this skill had to make:** an earlier version said "there is no
B-roll to hide behind, so nine out of ten beats should be a card". That produced
films with fourteen scenes, zero footage and zero people, and it is the reason
they looked like slide decks. A card is not more authored than a photograph — it
is just less true. You now have real footage and real photographs; use them.

What this means in practice:

- A film about interior studios shows **rooms**, not a drawn room.
- A film about a person's late-night enquiry shows **a person**, not a silhouette
  as a stand-in for having no photograph.
- Cards and components carry the **argument** — the numbers, the mechanism, the
  claim. They are not a substitute for showing the world.
- A film with no photographic material at all is a warning sign, not a style.

## Where to look first, when the idea calls for the real world

This ordering is a search order, not a budget: when the picture you want is a
real place, a real object, a real trace of someone, start here. There is no
quota on how much of a film comes from any position — the idea decides the
material, every time.

1. **Real footage and photographs** — acquired, licence-checked, and *looked at*.
   `python3 resolve/lib/assets.py acquire "<what the viewer must see>" --project <slug>`.
   Components: `cinematic-shot`, `environment-shot`, `device-shot`.
   (`human-shot` exists but is **not available in this brand** — no people on screen.)
2. **Places and objects** — `environment-shot` over a room, a desk, a street, a
   door. In this brand **no person appears on screen** (see AGENTS.md, rule 1),
   so "a face the story is about" is not available to you. Replace it with the
   *trace* of a person: the desk still lit, the phone face-up, the empty chair,
   the enquiry that arrived while nobody was watching. That is more specific than
   a stock face and it is the correct answer to the constraint.
3. **Interface** — `device-shot`, `dashboard-panel`, `chat-exchange`,
   `notification-stack`. Show the system working, ideally in someone's hand
   rather than floating on a gradient.
4. **Diagram** — `processing-flow`, `before-after`. Make the mechanism visible.
5. **Data** — `stat-pair`, `kinetic-number`. Only with a real source.
6. **Typography** — `kinetic-headline`, `quote-card`, `chapter-title`. The claim
   itself, and breath. The loudest thing in the film; spend it rarely.
7. **Generated imagery** — only when an image tool is actually available and the
   user has authorised it. Never a substitute for a real shot that could exist.

**A film made only of static graphics is a poster sequence** — the distinction
is not what the frame is made of, it is whether the frame has a visual event in
it, something that happens while the words are said:

| a poster sequence (a caption, not a film) | a frame with a visual event in it |
|---|---|
| a ground, a label, a headline, a pill, held for four seconds | a form that transforms, a UI that assembles, a field that organises |
| typography that slides in and then stops | typography whose words change relationship to each other |
| the same layout eight times with new words | each scene composed for what this scene is about |

The critique fails the left column as a film — not as a style preference, but
because a caption with a timer on it cannot carry an argument. Note what is
**not** required: a photograph, or motion. Either can be exactly right; neither
is a default.

## Structure for a faceless short

```
hook (a specific situation you can SEE)  →  the cost  →  the mechanism  →  proof  →  CTA
   footage/human            footage/human   diagram/interface   data/device  endcard
```

Alternate density deliberately: a dense mechanism after a quiet shot reads as
progress; two dense graphics in a row reads as a spreadsheet.

The old structure put `hero` in every slot. That is how you get eighteen
posters. Each beat asks a different question — *where are we? who is this? what
does it cost? how does it work? what proves it?* — and a different answer is what
makes the film move.

## When text is the right answer

Text is one visual tool. These are the only cases where it carries a scene:

| Situation | Use | Why |
| --- | --- | --- |
| The sentence **is** the argument ("Eight hours of silence.") | `kinetic-headline` | reading it is faster than depicting it |
| One number is the proof | `kinetic-number` | the numeral is the evidence |
| A turn in the argument, a chapter | `chapter-title` | breath, and an address change |
| Someone's exact words matter | `quote-card` | attribution is the content |
| Identifying a place on a shot | `lower-third` | a caption over a picture, not a card |

Text is **not** right when:

- it restates the narration word for word (the viewer can hear it);
- it labels something the picture already shows ("a phone" over a phone);
- it exists because the scene had no picture — that is the poster failure;
- it is a decorative eyebrow, pill, badge or offer chip with no information.

Rule of thumb: **if the frame would still work with the type removed, the type
does not belong there.** If it would not work without the type, ask whether a
picture would do the job better.

## Common faceless failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Looks like a deck of posters | every scene is a graphic over a plate | acquire footage and give those beats a footage component — restyling the graphics will not fix it |
| Nothing lands | every scene same weight and same layout | vary the *shot*: wide, close, over-shoulder, object, then one full-frame line |
| Template feel | same layout repeated with new words | give each beat the picture *it* needs; repetition is a symptom of an idea that stopped before the picture |
| Feels fake | invented numbers, a fake UI, or a stock person | label sources; put the UI in a real hand; use a person the story is about |
| Logo everywhere | brand furniture used as a layout anchor | the mark belongs on the endcard; `logo-in-every-scene` is a critical finding |
| Empty top half in 9:16 | short copy anchored to the bottom | recompose for the vertical frame; do not shrink the type |

## What replaced the "no stock footage" rule

An earlier version of this skill banned stock footage outright, because the only
footage available then was generic "people at laptops" wallpaper. That ban was
right for its moment and wrong as a principle: it pushed every film back onto
graphics, which is exactly the failure this system now guards against.

The rule now is **not "no stock" but "no generic"**:

- A shot must show something the sentence cannot. A designer's desk at 11:47 PM
  is specific; "business people shaking hands" is wallpaper.
- Look at the contact sheet before the asset goes into a plan. If it reads as
  stock, it is stock — even when the file is a real photograph.
- A wrong-subject image (a fish market for an interiors film) is worse than a
  missing image. Acquire narrowly, inspect, delete what does not fit.
