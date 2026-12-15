# Card library

35 cards. The five motion cards (`mo-*`) have their own full documentation
— use, concept, composition rules, animation, variations, transition, responsive,
restrictions, example — in [`MOTION-CARDS.md`](./MOTION-CARDS.md). 
Each is a separate scene. A scene's `card` field names one of these, and `data`
is passed straight to it.

**The rule:** a card must say something the narration does not already say out
loud. If it only repeats the line, use `statement` — or cut the scene.

---

## Hero & openers

### `hero`
Opening frame: eyebrow, one big claim, one supporting line, optional kicker.
Includes the logo mark, the ring motif and a holding breath at the end.
```json
{ "eyebrow": "Alomato · automation", "headline": "The enquiry that arrives at **11:47 PM**.",
  "sub": "Three studios messaged. Two are asleep.", "kicker": "One answers in under a minute" }
```
`**bold**` inside any string renders as the brand's red emphasis. `__text__`
renders as an underline mark. Use bold on the one word that carries the claim.

### `chapter`
A turn in the film. Big display type on the ink background, numbered, with
progress ticks. Use it 2–3 times in a 45s piece, never twice in a row.
```json
{ "index": 2, "total": 3, "label": "The turn", "title": "We replaced the remembering." }
```

### `section`
A section divider for longer pieces: outlined numeral, label, title, promise.
Lighter than `chapter`, better for landscape explainers.
```json
{ "number": 2, "label": "The build", "title": "From audit to autopilot.", "sub": "Four steps, one builder." }
```

---

## Statements & emphasis

### `statement`
One sentence, full frame. The workhorse for a spoken line that needs air.
`tone`: `warm` (default) · `surface` (white) · `ink` (dark, for gravity).
`pace`: `slow` for a heavier stagger.
```json
{ "eyebrow": "The gap", "text": "All four depend on a person **remembering**.", "tone": "warm" }
```

### `quote`
A stated principle or a real quotation, with attribution. Calmer and more
typographic than `statement`; use it to land a conclusion.
```json
{ "text": "A missed reply is an operations problem with a deadline.",
  "attribution": "Swaid Athimannil", "role": "Alomato", "eyebrow": "The principle" }
```
Only attribute a real person, and only with words they actually said.

### `versus`
Myth vs reality: two stacked claims, the second one corrections the first, with
a strike-through between them.
```json
{ "eyebrow": "Common assumption", "myth": "Automation means replacing people.",
  "reality": "It means nobody chases the same enquiry twice.",
  "takeaway": "The team does the work only people can do." }
```

---

## Data (only with a source)

### `stat`
One number, stated plainly, with a counter run and an optional note + source.
```json
{ "label": "Reply time", "value": 60, "suffix": "s", "prefix": "",
  "note": "The average business takes 8 hours.", "source": "Measured across three builds", "color": "grad" }
```
`value` may be a number (animates) or a string like `"₹1.5L"` (static).
`color`: `grad` uses the brand gradient on the numeral.

### `kpi-row`
2–4 numbers side by side with labels. Good for "the receipt" beat.
```json
{ "eyebrow": "Across three live builds", "title": "The system pays for itself.",
  "items": [{ "value": "58", "suffix": "s", "label": "Average first reply" }, …],
  "source": "Client-reported, 90-day windows" }
```

### `bars`
Horizontal bars for comparison. `highlight: true` on the bar that matters.
```json
{ "eyebrow": "Where the money leaks", "title": "Enquiries answered per 100 received.",
  "series": [{ "label": "Same day, manual", "value": 41 },
             { "label": "Automated capture", "value": 96, "highlight": true }],
  "source": "Client data, 90-day sample" }
```

### `donut`
One proportion as an arc with the share in the centre.
```json
{ "eyebrow": "The empty chair problem", "title": "One in four slots goes unfilled.",
  "percent": 26, "centerLabel": "appointments missed", "note": "…", "source": "…" }
```

---

## Mechanism & structure

### `process`
Ordered steps joined by a drawn line. `direction`: `"h"` or `"v"` (vertical
stacks by default on 9:16).
```json
{ "eyebrow": "How it works", "title": "Four steps, fully wired.", "direction": "v",
  "steps": [{ "title": "Catch", "note": "WhatsApp and email land in one place." }, …] }
```

### `timeline`
Events along a rail, each with a time label. Use for before/after sequences.
```json
{ "eyebrow": "One enquiry, one hour", "title": "What happens after the message.",
  "events": [{ "label": "00:00", "title": "Message arrives", "note": "From a paid ad, at night." }, …] }
```

### `mechanism`
Labelled parts of one system, each with one line of proof. 3–4 parts.
```json
{ "eyebrow": "The build", "title": "One engine, four parts.",
  "parts": [{ "title": "Trigger", "note": "A message, a form, a missed call." }, …],
  "foot": "Built on n8n, wired into the tools the team already uses." }
```

### `loop`
A closed cycle of nodes with a travelling packet. Use when the point is that it
repeats without intervention.
```json
{ "eyebrow": "The loop", "title": "It stays fixed without you.",
  "nodes": ["Enquiry", "Qualify", "Book", "Follow up", "Record"],
  "center": { "value": "0", "label": "leads lost" } }
```

### `list`
3–5 short points, numbered or bulleted. Two columns on 16:9 if >4 items.
```json
{ "eyebrow": "What the system covers", "title": "The work nobody should be doing.",
  "items": [{ "title": "First reply", "note": "Instant, in the customer's language." }, …],
  "numbered": true }
```

---

## Product & proof

### `ui`
A product/interface simulation in a branded window: title bar, live badge, rows,
a scanning accent, and one row that changes state (the proof beat).
```json
{ "eyebrow": "Inside the build", "title": "Three enquiries, one inbox, zero missed.",
  "app": { "name": "Lead engine", "rows": [
    { "title": "Ayesha K.", "meta": "3BHK interiors · replied 58s", "state": "New" }, …] },
  "resolveTo": "Booked", "callout": "Answered before anyone woke up." }
```
This is the most credible card in the library when the product is real. Keep the
rows specific and plausible; never invent a fake dashboard for a product that
does not exist.

### `lower-third`
A name/role or a one-line takeaway anchored bottom-left. For talking-head edits
and footage overlays.
```json
{ "kind": "name", "name": "Swaid Athimannil", "role": "Alomato · AI automation studio", "kicker": "Builder" }
```
`kind: "note"` + `text` gives a takeaway instead.

### `compare`
Two states side by side (before/after, problem/solution) with an arrow.
```json
{ "eyebrow": "Before / After",
  "left": { "label": "Today", "title": "Leads sit in a phone", "items": ["9-hour average reply", …] },
  "right": { "label": "With the system", "title": "Every lead answered", "items": ["58-second first reply", …] },
  "verdict": "Same team. Same leads. Nothing lost in the gap." }
```

---

## Closers

### `cta`
The ask: eyebrow, headline, reason, action pill, contact detail.
```json
{ "eyebrow": "Next step", "headline": "Find out what your gap is costing.",
  "sub": "A free 20-minute audit.", "action": "Get the free audit",
  "detail": "alomato.auto@gmail.com" }
```

### `end-card`
The final frame: mark, wordmark, one line, handle, hold.
```json
{ "line": "Systems, not promises.", "handle": "alomato.auto" }
```

---

## Composing a 45s vertical

`hero` → `statement` → `stat` → `versus` → `chapter` → `process` → `statement`
→ `chapter` → `mechanism` → `ui` → `list` → `quote` → `cta` → `end-card`

That is the shape of `projects/demo-lead-engine`, which renders end to end and
passes QC. Use it as a reference, not a template — a different story needs a
different rhythm.

## Adding a card

See `skills/motion-graphics/SKILL.md`. Then `npm run cards` to regenerate the
registry and stylesheet, and check it in the gallery.
