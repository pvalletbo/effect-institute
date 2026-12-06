# Architecture Diagrams

`ArchitectureDiagram` is a step-driven component for explaining systems: services, threads, tasks, queues, databases, and how they change. Like code, it moves on spoken words. It sits above the section's code, or on its own if the section has none.

`content/threads-to-tokio/` is a complete example: five sections that walk a Rust service from one OS thread per connection to Tokio tasks.

## Building a diagram

```ts
import { arch } from "@/lib/content"

const service = arch.diagram({
	before: arch.view(
		arch.row(
			arch.node("client", "Client", { kind: "client", stack: true }),
			arch.group("app", "server process", arch.column(
				arch.node("t1", "thread 1", { kind: "thread" }),
				arch.node("t2", "thread 2", { kind: "thread" }),
			)),
			arch.node("db", "Postgres", { kind: "database" }),
		),
		[arch.edge("client", "app"), arch.edge("app", "db")],
	),
	after: arch.view(/* same IDs where things carry over */),
})
```

| Constructor | Draws |
| --- | --- |
| `arch.node(id, label, { sublabel?, kind?, stack?, width? })` | A box. `kind` is `"service"` (default), `"client"`, `"database"`, `"queue"`, `"thread"` (with a lane marker) or `"task"` (a small pill). `stack: true` draws copies behind it for "many of these". |
| `arch.group(id, label, content?)` | A labeled frame. Pass `arch.row(...)` or `arch.column(...)` to arrange its children, or nothing for an empty frame to move things into later. |
| `arch.row(...items)` / `arch.column(...items)` | Arrangement only, nothing drawn. Pass `{ gap?, narrow? }` first: `gap` changes the least spacing (default 34 in rows, 12 in columns), and grows when an arrow across it needs room for its label; `narrow: "keep"` keeps this one as written in a narrow container (see [Narrow containers](#narrow-containers)). |
| `arch.edge(from, to, { label?, dashed? })` | An arrow between nodes or groups. Its ID is `"from->to"`. |
| `arch.view(root, edges?, { narrow? })` | One arrangement of the diagram. `narrow: "keep"` lays this view out as written even in a narrow container. |
| `arch.diagram({ name: view, ... })` | The diagram. A single view can be passed directly; it is called `"main"`. |

Layout is automatic: rows run left to right, columns top to bottom, and children are centered on the other axis. Node widths fit their labels, so keep labels short. A diagram wider than about 730 units scales down and its text gets small; the build prints a notice when the smallest text would be under 10px on a 1440 × 900 screen.

Edges are routed automatically too:

- An edge leaves from the side facing its target, and goes around any element in its way (but crosses the frames its own ends sit in).
- Two edges in opposite directions run side by side, the request above its reply. Give each its own label.
- Arrows into and out of the same side get separate points. Arrows in the same direction share one.
- Edge labels, notes and status badges are placed where they cover the least text.

Hidden elements keep their space, so edges go around those as well.

**IDs are identity.** An element with the same ID in two views is the same element: switching views moves and resizes it, and changes its shape and label if those differ. That is how `thread 1` turns into `task 1` in the example. An ID can even be a node in one view and a group in another: the node's box opens into the group's frame (see [Zoom into a component](#zoom-into-a-component)). Elements in only one view fade in or out.

## Narrow containers

A diagram is written for the wide panel beside the narration. Scaled into a portrait box, such as the phone player or the desktop's right panel on a narrow window, a long row gets too small to read. So the diagram measures its container and, when it has to, lays the same view out again with **rows turned into columns**:

- **Level 1** turns the outermost rows into columns. A column standing directly in a turned row (things stacked beside the flow, like two clients feeding one service) turns into a row, so it stays beside the flow. Framed groups keep their own arrangement until their level comes.
- **Level 2** also turns the rows inside those, and so on, one level of rows at a time.
- A turned row or column spaces its children with the default gap of its new direction; gaps still grow for edges and their labels.

The build computes every level and a viewBox for each that fits all of the section's steps, so the diagram never rescales mid-section. The component then picks one:

| When | Layout |
| --- | --- |
| The container is more than 1.2 times as wide as tall | As written. A 1440 × 900 desktop gives about 728 × 396 (1.8), 1024 × 768 about 490 × 338 (1.4). |
| Narrow, and the smallest text (group labels, 11.5 units) is at least 10px as written | As written |
| Narrow, and it is smaller | The first level, from the outside in, whose smallest text is at least 10px; if none gets there, the level with the largest text, if that is at least 1.2 times as large as written |

A container must move 6% of its width past a boundary before the layout switches, so it doesn't flip back and forth while resizing. These numbers live in `NARROW` in `src/lib/architecture/arrange.ts`.

IDs don't change, so statuses, focus, notes, labels, packets, moves, `hide`/`show` and view switches all work in every layout, and edges route themselves for the new positions.

To keep something as written:

```ts
arch.view(root, edges, { narrow: "keep" })            // this view never turns
arch.row({ narrow: "keep" }, a, b, c)                 // this row stays a row (rows inside it may still turn)
arch.column({ narrow: "keep" }, x, y)                 // this column stays a column when its row turns
arch.group("pool", "Pool", arch.row({ narrow: "keep" }, ...))  // the same for a group's own arrangement
```

Use `keep` for a row whose left-to-right order is the point, such as a timeline, where a column would read wrong.

### How the component sizes itself

`ArchitectureDiagram` is always as wide as its container. Its root asks for `height: 100%`, which only takes effect when the container's height is definite:

- **Flow:** in a container whose height comes from its content (beside the narration, above the code), the drawing is as tall as its aspect ratio makes it, at most `min(44vh, 420px)`, with the legend under it. This is the desktop look.
- **Fill:** in a container of definite height (the phone player's stage), the component is exactly the container's height, and the drawing fills what the legend leaves, scaled to fit and centered. The vh cap doesn't apply.

It tells the two apart by comparing its root's height with its content's, and measures the space with a ResizeObserver: the container's width, and either the cap or the height it fills. The arrangement is chosen from that space. Window size and breakpoints play no part, except through the `44vh` cap in flow mode.

## Driving it from the narration

A section's `component` is the diagram's `flow`: its steps, in narration order, and an optional starting state.

```ts
section("blocking", {
	transcript: `A call to \`read\` **blocks** until data arrives ...`,
	code: { ... },
	component: service.flow(
		[
			service.on("blocks").status("t1", "blocked").note("t1", "read()").focus("t1"),
			service.on("arrives").send("client", "t1").status("t1", "active"),
			service.on("Tokio").view("after"),
		],
		{ view: "before", hide: ["t2"] },
	),
})
```

`service.on(word, { after?, nth?, offset? })` matches words exactly like `on()` for code (see `docs/animation-flow.md`). Each step can:

| Method | Effect | Lasts |
| --- | --- | --- |
| `.view(name)` | Switch views; shared elements morph | until changed |
| `.show(...ids)` / `.hide(...ids)` | Reveal or hide elements. Hidden elements keep their space, so nothing jumps. | until changed |
| `.focus(...ids)` | Spotlight: everything else dims. Focusing a group lights everything in it. An edge lights when it or both its ends are focused. | this step |
| `.status(id \| ids, status)` or `.status({ id: status })` | Color an element (table below). `"normal"` clears it. | until changed |
| `.note(id, text \| null)` | A small tag pinned to an element | until removed |
| `.label(id, text \| null)` | Replace a label of a node, group or edge, e.g. `"10,000 threads"` | until restored |
| `.move(id, groupId \| null)` | Move a node or group into another frame. It goes last in line, even if it was moved there before; `null` puts it back | until changed |
| `.send(...ids)` | A packet that travels through the elements in order, looping. It follows the edge in its direction, or the opposite edge backward if there is no other | this step |
| `.clear(...what)` | Reset `"status"` and `"notes"` (default), or also `"labels"`, `"moves"` | — |
| `.as(name)`, `.sound(name)` | Step name in `narrate steps`, and a sound effect | — |

The starting state takes `view`, `hide`, `status`, `notes`, `labels`, `moves` and `legend`.

| Status | Looks like | Badge | Use it for | In the legend |
| --- | --- | --- | --- | --- |
| `active` | blue, pulsing | play | running, handling a request | running |
| `waiting` | dashed, dimmed | pause | parked or idle, but harmless | waiting |
| `blocked` | amber | ! | stuck and holding a resource | blocked |
| `error` | red | × | failing | failed |
| `success` | green | ✓ | done | done |
| `added` | green, dashed | + | new in this change | added |
| `removed` | red, dashed, struck through | − | gone in this change | removed |

A legend under the diagram explains every status the flow uses, and lights the ones on screen. Say what they mean in your system with `legend: { removed: "filtered out" }` in the starting state, or leave it out with `legend: false`.

With reduced motion, elements jump to their new places and only fades remain.

## Checking your work

- **Types:** step methods only accept IDs and view names that exist in the diagram, so typos fail `bun run typecheck`.
- **Build:** `bun narrate build` fails, naming the step, if a step focuses or sends through something that is hidden or isn't in that step's view, or moves something into a node (including an ID that is a group in another view but a node in this one).
- **Types:** `move(id, into)` and the starting `moves` only accept IDs that are a group in some view.
- **`bun narrate steps -c <chapter> <section>`** prints a `Diagram:` line for every step listing what changed: `show: c1 · status: c1=active · send: listener → c1`.
- **`/debug/storyboard`** (in `bun dev`) steps through a section's code and diagram together with ← and →, no narration needed. Add `&all=true` to see every step at once.

## Patterns

- **Before and after.** Make one view per architecture, reuse IDs for whatever survives the change, and switch views on the word that introduces it.
- **Show work moving.** Put tasks or requests in groups (`run queue`, `worker`, `parked`) and `move` them as the narration describes scheduling.
- **Build up gradually.** Start with `hide` and `show` elements as they're mentioned. Their space is reserved, and the visible part stays centered.
- **One idea per step.** A focus, a status or a packet per step reads better than all three at once.
- **Think of phones.** A phone in portrait shows the diagram or the code, not both: whichever stepped last, alternating when both step on the same word (see "On phones" in the README). Steps on words of their own make sure a phone viewer sees each change.
- **Zoom into a component.** Show a component as a single node in the overview, then open it up in a close-up view. See below.

### Zoom into a component

Give a node in one view the ID of a group in another. Switching between the views morphs one into the other: the node's box grows into the group's frame, its label travels to the frame's header while the header fades in, and the group's contents fade in once the frame has grown. Switching back reverses it.

```ts
const system = arch.diagram({
	overview: arch.view(
		arch.row(you, arch.node("job", "Lesson job", { sublabel: "GitHub Actions" }), repo),
		[arch.edge("you", "job"), arch.edge("job", "repo")],
	),
	closeUp: arch.view(
		arch.row(
			you,
			arch.group("job", "Actions runner", arch.column(arch.node("fetch", "fetch PR"), arch.node("save", "save"))),
			repo,
		),
		[arch.edge("you", "job"), arch.edge("save", "repo")],
	),
})

system.flow([
	system.on("job").focus("job").status("job", "active"),
	system.on("steps").view("closeUp").focus("job"),   // the node opens; the status stays on the frame
	system.on("done").view("overview"),                // and closes again
])
```

Everything that takes an ID works on both forms: statuses, notes, labels (a node's label, or the group's header), focus (focusing the group lights what's inside), `hide`/`show`, and packets. An edge to the ID attaches to the node's box or to the group's frame. Things can only be moved into it while it is a group, so clear such moves (`.move(id, null)`) in the step that switches back to the view where it is a node.
