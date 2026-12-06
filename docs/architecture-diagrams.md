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
| `arch.row(...items)` / `arch.column(...items)` | Arrangement only, nothing drawn. Pass `{ gap }` first to change the least spacing (default 34 in rows, 12 in columns). A gap grows when an arrow across it needs room for its label. |
| `arch.edge(from, to, { label?, dashed? })` | An arrow between nodes or groups. Its ID is `"from->to"`. |
| `arch.view(root, edges?)` | One arrangement of the diagram. |
| `arch.diagram({ name: view, ... })` | The diagram. A single view can be passed directly; it is called `"main"`. |

Layout is automatic: rows run left to right, columns top to bottom, and children are centered on the other axis. Node widths fit their labels, so keep labels short. A diagram wider than about 730 units scales down and its text gets small; the build prints a notice when the smallest text would be under 10px on a 1440 × 900 screen.

Edges are routed automatically too:

- An edge leaves from the side facing its target, and goes around any element in its way (but crosses the frames its own ends sit in).
- Two edges in opposite directions run side by side, the request above its reply. Give each its own label.
- Arrows into and out of the same side get separate points. Arrows in the same direction share one.
- Edge labels, notes and status badges are placed where they cover the least text.

Hidden elements keep their space, so edges go around those as well.

**IDs are identity.** An element with the same ID in two views is the same element: switching views moves and resizes it, and changes its shape and label if those differ. That is how `thread 1` turns into `task 1` in the example. Elements in only one view fade in or out.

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
- **Build:** `bun narrate build` fails, naming the step, if a step focuses or sends through something that is hidden or isn't in that step's view, or moves something into a node.
- **`bun narrate steps -c <chapter> <section>`** prints a `Diagram:` line for every step listing what changed: `show: c1 · status: c1=active · send: listener → c1`.
- **`/debug/storyboard`** (in `bun dev`) steps through a section's code and diagram together with ← and →, no narration needed. Add `&all=true` to see every step at once.

## Patterns

- **Before and after.** Make one view per architecture, reuse IDs for whatever survives the change, and switch views on the word that introduces it.
- **Show work moving.** Put tasks or requests in groups (`run queue`, `worker`, `parked`) and `move` them as the narration describes scheduling.
- **Build up gradually.** Start with `hide` and `show` elements as they're mentioned. Their space is reserved, and the visible part stays centered.
- **One idea per step.** A focus, a status or a packet per step reads better than all three at once.
- **Think of phones.** A phone in portrait shows the diagram or the code, not both: whichever stepped last, alternating when both step on the same word (see "On phones" in the README). Steps on words of their own make sure a phone viewer sees each change.
