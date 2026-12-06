# Flow Builder Reference

Word-triggered steps for:
- animated code (`code: { animation, base, flow }`)
- step-driven components (`component: { name, base, flow }`)

Each step fires when a transcript word or phrase is spoken.

## Entry Point

```ts
on(
  word: string,
  opts?: { after?: string; nth?: number; offset?: number },
): StepBuilder
```

## Step Builder Methods

### Word Matching

A ref is a word (`on("broker")`) or a phrase (`on("shared client broker")`). A phrase matches those words spoken one after another and fires on its first word, so it can single out one occurrence of a repeated word without `nth` or `after`.

How a ref matches, the same way for code steps, diagram steps (`diagram.on()`), `after` anchors, `nth`, build validation, `bun narrate steps` and `bun narrate words`:

- **Normalized:** case-insensitive, with common punctuation (`. , ! ? ; : ' " ( ) [ ] { } < >`), markdown markers (`**`, `*`, `` ` ``) and curly quotes removed. So `on("Cache.sync")` matches `` `Cache.sync` `` and `on("thread::spawn")` matches `thread::spawn`.
- **Split into words** on spaces, hyphens, dashes and slashes, in the ref and in the transcript alike: `on("hand-off")`, `on("hand off")` and `on("hand")` all match the transcript word `hand-off`, and `on("worker and")` matches `worker—and`. A backticked name with spaces, such as `` `Result<A, E>` ``, is several words: `on("Result<A, E>")` and `on("returns Result<A, E> to")` match it.
- **Every word of a phrase but the last must match exactly.** The last word, or a single-word ref, may also match the start of a longer word when it has 3+ characters: `on("check")` matches `checks`, `on("Promise")` matches `Promise<Order>`, and `on("shared client broker")` matches "shared client brokers".
- **Matches start at the beginning of a transcript word:** `on("off")` does not match `hand-off`.
- Sentence punctuation is ignored, so a phrase can run across it: `on("broker then")` matches "the broker. Then".

| Method | Description |
|--------|-------------|
| `.as(name)` | Custom step name (default: `word`) |
| `.after(word)` | Only trigger after `word` (a word or phrase) has been spoken: the search starts after the anchor's first match. An anchor that matches nothing fails the build. |
| `.nth(n)` | Trigger on the Nth match (1-based), counting prefix matches and, with `after`, only matches after the anchor |
| `.offset(seconds)` | Trigger `seconds` after the word timing |

`bun narrate words -c <chapter> <section>` shows each word's `#n`: the `nth` that makes `on("<that word>")` fire on it. `--find "<ref>"` marks every match of a word or phrase with its `nth`, and says which matched only as a prefix.

#### Early prefix matches

A short ref can fire early on a longer word: with "Lint checks every file. Then we check it again.", `on("check")` fires on "checks". When a step fires on a prefix match and its exact word is spoken later, the build prints a warning (it does not fail) naming the chapter, section and step, with fixes that fire on the exact word:

```
⚠ [my-chapter/my-section] Step "check": "check" fires on "checks" (word 1), a prefix match, before the exact word "check" (word 6). To fire there, use on("check it"), on("check", { nth: 2 }) or on("check", { after: "we" }).
```

`bun narrate steps` prints the same note under the step. If the longer word is the one you want, name it (`on("checks")`) and the warning goes away.

### State Changes

| Method | Description |
|--------|-------------|
| `.slots({ slotName: "value" })` | Change slot values (animated code). Persists forward. |
| `.state({ key: value })` | Update component state (component flows). Persists forward. |

### Focus (Line-Level)

| Method | Description |
|--------|-------------|
| `.focus(...ids)` | Focus specific line IDs. Others dim. |
| `.focus.range(from, to)` | Focus lines between two IDs (inclusive) |
| `.focus.except(...ids)` | Focus all lines except these |
| `.focus.all()` | Clear focus (all lines visible) |
| `.focus.clear()` | Clear persisted line and token focus |
| `.focus(...ids, { persist: true })` | Focus lines with persistence across steps |
| `.focus.range(from, to, { persist: true })` | Range focus with persistence |

### Focus (Token-Level)

| Method | Description |
|--------|-------------|
| `.focus({ text, line?, dim?, glow?, persist? })` | Spotlight every match of `text` (only on `line` when given); everything else dims to `dim` (default 0.4). Several token focuses in one step share the first one's `dim` and `glow`. |

### Visual Effects

Pattern matching defaults to **smart boundary** matching:
- Word-like patterns (e.g. `"Promise"`) match on word boundaries.
- Punctuation patterns (e.g. `": any"`, `".pipe"`) work without extra options.

Use `{ substring: true }` only when you explicitly want to match *inside* identifiers.

| Method | Description |
|--------|-------------|
| `.cursor(text, opts?)` | Show cursor. Opts: `{ nth?, type?, after?, substring?, persist? }` |
| `.cursor.clear()` | Clear persisted cursor |
| `.bright(text, opts?)` | Text glow. Opts: `{ nth?, color?, after?, substring?, persist? }` |
| `.bright.clear()` | Clear persisted bright |
| `.glow(text, opts?)` | Background glow (transient). Opts: `{ color?, nth?, after?, substring? }` |
| `.squiggle(text, opts?)` | Wavy underline. Opts: `{ color?, nth?, after?, substring?, persist? }` |
| `.squiggle.clear()` | Clear persisted squiggles |
| `.mark(text, opts?)` | Highlighter box. Opts: `{ color?, nth?, after?, substring?, persist? }` |
| `.mark.clear()` | Clear persisted marks |
| `.burst(text, emoji, opts?)` | Emoji particles. Opts: `{ count?, nth?, after?, substring?, persist? }` |
| `.burst.clear()` | Clear persisted burst |
| `.status(text, status, opts?)` | Status indicator. Opts: `{ nth?, after?, substring?, persist? }` |
| `.status.clear()` | Clear persisted status |
| `.say(text)` | Speech bubble on the cursor |
| `.burn(...lineIds)` | Lines the step hides burn away in pixel-art fire, and the gap closes once they are gone |

### Burning Lines

`.burn()` changes how lines leave, not whether they do: the same step's `.slots()` must hide them.

```ts
slot("legacy", { shown: line("legacy", "use std::thread;") })

on("remove").slots({ legacy: "hidden" }).burn("legacy").sound("fire") // the sound is optional
```

It plays when the narration moves forward into the step, and takes about two seconds. Going back, or jumping past the step, shows no fire. Viewers who prefer reduced motion see a normal fade.

### Grouping Multiple Effects

Apply multiple annotations to the same target without repeating the pattern:

```ts
on("TooHigh").at("TooHigh", (t) => t.bright().cursor().glow({ color: "blue" }))
on("second").at("Err", (t) => t.mark().status("error"), { nth: 2 })
```

The builder has `cursor`, `bright`, `glow`, `squiggle`, `mark`, `burst` and `status`, each the step method of the same name on the shared target. The third argument sets `{ nth?, after?, substring? }` for all of them.

### Audio

| Method | Description |
|--------|-------------|
| `.sound(name)` | Play a sound effect (`AnimationSoundName`) |

Current sound names:
`tick`, `pop`, `whoosh`, `sad`, `celebrate`, `chime`, `success`, `error`, `alarm`, `doom`, `spooky`, `press`, `fail`, `succeed`, `ping1`, `ping2`, `ping3`, `derp`, `skip`, `fire`.

## Key Behaviors

### Timing: Containers Before Content

Show structural changes a step **before** their content:

```ts
on("use").slots({ pipeShow: "shown" })          // .pipe( and ) animate in
on("catchAll").slots({ catchAllShow: "shown" }) // catchAll appears inside
on("function").slots({ arrow: "shown" })        // () => ??? appears
```

### Slot / State Persistence

Both `.slots()` and `.state()` changes persist forward:

```ts
flow: [
  on("first").slots({ body: "shown" }),
  on("second"), // body still "shown"
]
```

### Persisting Annotations

Many annotations support `persist: true` to carry forward until cleared or overridden:

```ts
flow: [
  on("first").cursor("foo", { persist: true }),
  on("second"),            // cursor still at "foo"
  on("third").cursor.clear(),
]
```

### Implicit Start Step

An initial `start` step/snapshot is automatically added at step 0.

### Build Validation

The course build resolves every annotation against the code its step shows, the same way the player does, and fails on any target that matches nothing (a persisting annotation is reported at the first step it misses), any line ID a line focus names that doesn't exist, and any trigger word, phrase or `after` anchor missing from the transcript (with suggestions of close words and phrases). It warns, without failing, about steps that fire on a prefix match before their exact word (see [Early prefix matches](#early-prefix-matches)).

## Imports (Content Authoring)

```ts
import { on } from "@/lib/content"
```
