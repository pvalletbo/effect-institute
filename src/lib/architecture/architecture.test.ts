import { describe, expect, it } from "vitest"
import { compileComponentFlow } from "@/lib/animated-code/flow"
import { arch, sizeNotice } from "./dsl"
import { contains, inflate, overlap, pointAlong, right, routeEnd, routePath, routeStart, sampleRoute } from "./geometry"
import { emphasisOf, hiddenIds, layoutView, morphingIds, packetRoutes, traveledEdges, type ViewLayout } from "./layout"
import { METRICS } from "./metrics"
import { badgeCenter, groupLabelBox, nodeText, placeNotes } from "./placement"
import { directRoute } from "./routing"
import type { ArchFrame, ArchitectureState } from "./types"

const service = arch.diagram({
	before: arch.view(
		arch.row(
			arch.node("client", "Client", { kind: "client" }),
			arch.group("app", "App", arch.column(arch.node("a", "worker a"), arch.node("b", "worker b"))),
			arch.node("db", "Postgres", { kind: "database" }),
		),
		[arch.edge("client", "app"), arch.edge("a", "db"), arch.edge("b", "db")],
	),
	after: arch.view(
		arch.row(
			arch.node("client", "Client", { kind: "client" }),
			arch.group("app", "App", arch.row({ gap: 8 }, arch.node("a", "task a", { kind: "task" }))),
			arch.group("parked", "Parked"),
			arch.node("db", "Postgres", { kind: "database" }),
		),
		[arch.edge("client", "app"), arch.edge("app", "db")],
	),
})

const before = service.spec.views.before
const after = service.spec.views.after

/** The frames a flow compiles to, as the component receives them */
const framesOf = (flow: ReturnType<typeof service.flow>): ArchFrame[] =>
	compileComponentFlow({ name: flow.name, base: flow.base, flow: flow.flow }).snapshots.map(
		(s) => (s.state as unknown as ArchitectureState).frame,
	)

describe("layoutView", () => {
	it("places a row left to right with its gap, centering children vertically", () => {
		const layout = layoutView(before)
		const client = layout.byId.get("client")
		const app = layout.byId.get("app")
		const db = layout.byId.get("db")
		if (!client || !app || !db) throw new Error("missing elements")
		expect(client.box.x).toBe(0)
		expect(app.box.x).toBeCloseTo(client.box.x + client.box.w + METRICS.rowGap)
		expect(db.box.x).toBeCloseTo(app.box.x + app.box.w + METRICS.rowGap)
		expect(client.box.y + client.box.h / 2).toBeCloseTo(app.box.y + app.box.h / 2)
	})

	it("sizes a framed group around its children with padding and a label band", () => {
		const layout = layoutView(before)
		const app = layout.byId.get("app")
		const a = layout.byId.get("a")
		const b = layout.byId.get("b")
		if (!app || !a || !b) throw new Error("missing elements")
		expect(a.box.y).toBeCloseTo(app.box.y + METRICS.groupPad + METRICS.groupLabelBand)
		expect(b.box.y).toBeCloseTo(a.box.y + a.box.h + METRICS.columnGap)
		expect(app.box.y + app.box.h).toBeCloseTo(b.box.y + b.box.h + METRICS.groupPad)
		expect(a.parents).toEqual(["app"])
	})

	it("fits node widths to their labels, and label overrides re-measure", () => {
		const plain = layoutView(before).byId.get("db")
		const relabeled = layoutView(before, { labels: { db: "Postgres primary replica" } }).byId.get("db")
		if (!plain || !relabeled) throw new Error("missing db")
		expect(plain.box.w).toBeCloseTo("Postgres".length * METRICS.labelSize * METRICS.charWidth + 2 * METRICS.nodePadX)
		expect(relabeled.box.w).toBeGreaterThan(plain.box.w)
		const short = layoutView(arch.view(arch.node("x", "X"))).byId.get("x")
		expect(short?.box.w).toBe(METRICS.nodeMinWidth)
	})

	it("moves a node into another group, which grows to hold it", () => {
		const still = layoutView(after)
		const moved = layoutView(after, { moves: [{ id: "a", into: "parked" }] })
		const parkedBefore = still.byId.get("parked")
		const parkedAfter = moved.byId.get("parked")
		const a = moved.byId.get("a")
		if (!parkedBefore || !parkedAfter || !a) throw new Error("missing elements")
		expect(a.parents).toEqual(["parked"])
		expect(parkedAfter.box.w).toBeGreaterThan(parkedBefore.box.w)
	})

	it("routes edges side to side or top to bottom", () => {
		const right = directRoute({ x: 0, y: 0, w: 10, h: 10 }, { x: 50, y: 0, w: 10, h: 10 })
		expect(routeStart(right)).toEqual({ x: 10, y: 5 })
		expect(routeEnd(right)).toEqual({ x: 50, y: 5 })
		const down = directRoute({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 40, w: 10, h: 10 })
		expect(routeStart(down)).toEqual({ x: 5, y: 10 })
		expect(routeEnd(down)).toEqual({ x: 5, y: 40 })
		expect(pointAlong(right, 0)).toEqual(routeStart(right))
		expect(pointAlong(right, 1)).toEqual(routeEnd(right))
		expect(pointAlong(right, 0.5).x).toBeCloseTo(30)
	})

	it("routes packets through every hop that exists", () => {
		const layout = layoutView(before)
		expect(packetRoutes(layout, ["client", "app", "a", "db"])).toHaveLength(3)
		expect(packetRoutes(layout, ["client", "nowhere", "db"])).toHaveLength(0)
	})
})

const node = (layout: ViewLayout, id: string) => {
	const found = layout.byId.get(id)
	if (found?.type !== "node") throw new Error(`no node ${id}`)
	return found
}
const edge = (layout: ViewLayout, id: string) => {
	const found = layout.edges.find((e) => e.id === id)
	if (!found) throw new Error(`no edge ${id}`)
	return found
}
const points = (layout: ViewLayout, id: string) => sampleRoute(edge(layout, id).route).map(({ point }) => point)
const label = (layout: ViewLayout, id: string) => {
	const found = layout.edgeLabels.get(id)
	if (!found) throw new Error(`no label on ${id}`)
	return found
}

describe("opposite arrows", () => {
	const ends = [arch.node("a", "Alpha", { sublabel: "one" }), arch.node("b", "Beta", { sublabel: "two" })] as const
	const edges = [arch.edge("a", "b", { label: "request" }), arch.edge("b", "a", { label: "reply" })] as const

	it.each([
		["side by side", layoutView(arch.view(arch.row(...ends), edges))],
		["stacked", layoutView(arch.view(arch.column(...ends), edges))],
	])("keeps the lines and labels of a %s pair apart", (_, layout) => {
		const back = points(layout, "b->a")
		for (const p of points(layout, "a->b")) {
			expect(Math.min(...back.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))).toBeGreaterThan(10)
		}
		expect(overlap(label(layout, "a->b"), label(layout, "b->a"))).toBe(0)
	})

	it("puts the request above the reply", () => {
		const layout = layoutView(arch.view(arch.row(...ends), edges))
		expect(routeStart(edge(layout, "a->b").route).y).toBeLessThan(routeEnd(edge(layout, "b->a").route).y)
	})

	it("sends packets along the arrow that points their way, backward only when there is no other", () => {
		const layout = layoutView(arch.view(arch.row(...ends, arch.node("c", "C")), [...edges, arch.edge("b", "c")]))
		const [there, back] = packetRoutes(layout, ["a", "b", "a"])
		expect(there).toEqual(edge(layout, "a->b").route)
		expect(back).toEqual(edge(layout, "b->a").route)
		expect(traveledEdges(layout, [{ path: ["a", "b"] }])).toEqual(new Set(["a->b"]))
		expect(traveledEdges(layout, [{ path: ["c", "b"] }])).toEqual(new Set(["b->c"]))
		expect(routeStart(packetRoutes(layout, ["c", "b"])[0])).toEqual(routeEnd(edge(layout, "b->c").route))
	})

	it("gives arrows in and out of one side separate points, and lets arrows the same way share one", () => {
		const layout = layoutView(
			arch.view(
				arch.row(
					arch.column({ gap: 60 }, arch.node("x", "X"), arch.node("y", "Y"), arch.node("z", "Z")),
					arch.node("hub", "Hub"),
				),
				[arch.edge("x", "hub"), arch.edge("y", "hub"), arch.edge("hub", "z")],
			),
		)
		expect(routeEnd(edge(layout, "x->hub").route)).toEqual(routeEnd(edge(layout, "y->hub").route))
		const out = routeStart(edge(layout, "hub->z").route)
		expect(out.y - routeEnd(edge(layout, "y->hub").route).y).toBeGreaterThanOrEqual(10)
	})
})

describe("arrows around boxes", () => {
	it("leaves an unobstructed arrow straight", () => {
		const layout = layoutView(before)
		const app = layout.byId.get("app")
		if (!app) throw new Error("missing app")
		expect(edge(layout, "client->app").route).toEqual(directRoute(node(layout, "client").shape, app.box))
	})

	const blocked = layoutView(
		arch.view(
			arch.row(
				arch.node("a", "A"),
				arch.group("mid", "Middle", arch.column(arch.node("m1", "M1"), arch.node("m2", "M2"), arch.node("m3", "M3"))),
				arch.node("b", "B"),
			),
			[arch.edge("a", "b", { label: "around" }), arch.edge("b", "a")],
		),
	)

	it("goes around what's between its ends, inside the drawing's bounds", () => {
		const mid = blocked.byId.get("mid")
		if (!mid) throw new Error("missing mid")
		for (const id of ["a->b", "b->a"]) {
			for (const p of points(blocked, id)) {
				expect(contains(mid.box, p)).toBe(false)
				expect(contains(blocked.bounds, p)).toBe(true)
			}
		}
		expect(overlap(label(blocked, "a->b"), mid.box)).toBe(0)
	})

	it("doesn't run two detours on top of each other", () => {
		const back = points(blocked, "b->a")
		const apart = points(blocked, "a->b")
			.slice(16, 33)
			.map((p) => Math.min(...back.map((q) => Math.hypot(p.x - q.x, p.y - q.y))))
		expect(Math.min(...apart)).toBeGreaterThan(8)
	})

	it("goes around in columns too, and crosses the frames its own ends sit in", () => {
		const layout = layoutView(
			arch.view(
				arch.group(
					"outer",
					"Outer",
					arch.column(arch.node("a", "A"), arch.node("m", "Wide middle box"), arch.node("b", "B")),
				),
				[arch.edge("a", "b")],
			),
		)
		for (const p of points(layout, "a->b")) expect(contains(node(layout, "m").shape, p)).toBe(false)
	})

	it("draws every route with the same commands, so they can morph", () => {
		const shape = (id: string) => routePath(edge(blocked, id).route).replace(/[-\d. ]/g, "")
		expect(shape("a->b")).toBe("MCCC")
		expect(routePath(edge(layoutView(before), "a->db").route).replace(/[-\d. ]/g, "")).toBe("MCCC")
	})
})

describe("edge labels", () => {
	it("widens the gap between neighbors until the label fits, and leaves other gaps alone", () => {
		const items = [arch.node("a", "A"), arch.node("b", "B"), arch.node("c", "C")] as const
		const layout = layoutView(
			arch.view(arch.row(...items), [arch.edge("a", "b", { label: "spawn_blocking" }), arch.edge("b", "c")]),
		)
		const box = label(layout, "a->b")
		expect(box.x).toBeGreaterThan(right(node(layout, "a").box))
		expect(right(box)).toBeLessThan(node(layout, "b").box.x)
		expect(node(layout, "c").box.x - right(node(layout, "b").box)).toBeCloseTo(METRICS.rowGap)
	})

	it("makes room between stacked elements, even with a small explicit gap", () => {
		const layout = layoutView(
			arch.view(arch.column({ gap: 4 }, arch.node("a", "A"), arch.node("b", "B")), [
				arch.edge("a", "b", { label: "down" }),
			]),
		)
		for (const id of ["a", "b"]) expect(overlap(label(layout, "a->b"), node(layout, id).box)).toBe(0)
	})

	it("can be relabeled by a step", () => {
		const view = arch.view(arch.row(arch.node("a", "A"), arch.node("b", "B")), [arch.edge("a", "b", { label: "x" })])
		expect(edge(layoutView(view, { labels: { "a->b": "retry" } }), "a->b").label).toBe("retry")
	})
})

describe("hiddenIds and emphasisOf", () => {
	const layout = layoutView(before)

	it("hides a group's contents and the edges touching anything hidden", () => {
		const hidden = hiddenIds(layout, ["app"])
		expect([...hidden].sort()).toEqual(["a", "a->db", "app", "b", "b->db", "client->app"])
	})

	it("lights a focused group's contents, keeps its parents, and dims the rest", () => {
		const emphasis = emphasisOf(layout, ["a"])
		expect(emphasis("a")).toBe("focus")
		expect(emphasis("app")).toBe("normal")
		expect(emphasis("b")).toBe("dim")
		expect(emphasis("a->db")).toBe("dim")
		expect(emphasisOf(layout, ["app", "db"])("a->db")).toBe("focus")
		expect(emphasisOf(layout, [])("b")).toBe("normal")
	})
})

describe("diagram flow", () => {
	it("keeps lasting changes, and clears spotlights and packets every step", () => {
		const flow = service.flow(
			[
				service.on("one").focus("a").status("a", "active").note("db", "slow").send("client", "app", "a"),
				service.on("two").status({ b: "blocked" }),
				service.on("three").status("a", "normal").label("app", "Runtime").clear("notes"),
				service.on("four").view("after").move("a", "parked").hide("db"),
			],
			{ hide: ["b"] },
		)
		const [start, one, two, three, four] = framesOf(flow)

		expect(start.view).toBe("before")
		expect(start.hidden).toEqual(["b"])

		expect(one.focus).toEqual(["a"])
		expect(one.packets).toEqual([{ path: ["client", "app", "a"] }])
		expect(one.status).toEqual({ a: "active" })

		expect(two.focus).toEqual([])
		expect(two.packets).toEqual([])
		expect(two.status).toEqual({ a: "active", b: "blocked" })
		expect(two.notes).toEqual({ db: "slow" })

		expect(three.status).toEqual({ b: "blocked" })
		expect(three.labels).toEqual({ app: "Runtime" })
		expect(three.notes).toEqual({})

		expect(four.view).toBe("after")
		expect(four.moves).toEqual([{ id: "a", into: "parked" }])
		expect(four.hidden).toEqual(["b", "db"])
	})

	it("ships the diagram and one viewBox, centered, that fits every step", () => {
		const flow = service.flow([service.on("switch").view("after").move("a", "parked")])
		const state = flow.base as unknown as ArchitectureState
		const [x, y, w, h] = state.viewBox
		expect([x, y]).toEqual([-w / 2, -h / 2])
		for (const layout of [layoutView(before), layoutView(after, { moves: [{ id: "a", into: "parked" }] })]) {
			expect(layout.bounds.w).toBeLessThanOrEqual(w)
			expect(layout.bounds.h).toBeLessThanOrEqual(h)
		}
		expect(state.diagram.views.after).toBe(after)
	})

	it("makes room in the viewBox for notes, and none for what never shows", () => {
		const height = (flow: ReturnType<typeof service.flow>) => (flow.base as unknown as ArchitectureState).viewBox[3]
		const width = (flow: ReturnType<typeof service.flow>) => (flow.base as unknown as ArchitectureState).viewBox[2]
		const plain = service.flow([service.on("x")])
		expect(height(service.flow([service.on("x").note("app", "busy")]))).toBeGreaterThan(height(plain))
		expect(width(service.flow([service.on("x")], { hide: ["db"] }))).toBeLessThan(width(plain))
	})

	it("puts an element that moves again last in line", () => {
		const t = <const Id extends string>(id: Id) => arch.node(id, id, { kind: "task" })
		const queue = arch.diagram(
			arch.view(arch.row(arch.group("queue", "Queue", arch.row(t("3"), t("1"), t("2"))), arch.group("done", "Done"))),
		)
		const flow = queue.flow([
			queue.on("one").move("1", "done").move("3", "done"),
			queue.on("two").move("1", "queue"),
			queue.on("three").move("3", "queue").move("1", "queue"),
			queue.on("four").move("1", null),
		])
		const order = (frame: ArchFrame, group: string) =>
			layoutView(queue.spec.views.main, { moves: frame.moves })
				.nodes.filter((n) => n.parents.includes(group))
				.map((n) => n.id)
		const [, one, two, three, four] = compileComponentFlow(flow as never).snapshots.map(
			(s) => (s.state as unknown as ArchitectureState).frame,
		)
		expect(order(one, "done")).toEqual(["1", "3"])
		expect(order(two, "queue")).toEqual(["2", "1"])
		expect(order(three, "queue")).toEqual(["2", "3", "1"])
		expect(order(four, "queue")).toEqual(["1", "2", "3"])
	})

	it("explains the statuses it uses, in the author's words if given, or not at all", () => {
		const legend = (start: Parameters<typeof service.flow>[1]) =>
			(
				service.flow([service.on("x").status({ a: "removed", b: "active" })], start)
					.base as unknown as ArchitectureState
			).legend
		expect(legend({})).toEqual([
			{ status: "active", label: "running" },
			{ status: "removed", label: "removed" },
		])
		expect(legend({ legend: { removed: "filtered out" } })[1].label).toBe("filtered out")
		expect(legend({ legend: false })).toEqual([])
	})

	it("says when a diagram is too large to read", () => {
		expect(sizeNotice({ viewBox: [-300, -100, 600, 200] })).toBeUndefined()
		expect(sizeNotice({ viewBox: [-500, -139, 1000, 278] })).toMatch(/1000 × 278 units.*about 8px/)
		expect(sizeNotice({ viewBox: [-200, -300, 400, 600] })).toMatch(/about 8px/)
	})

	it("passes step options and sounds through to the compiled steps", () => {
		const flow = service.flow([service.on("word", { after: "first", nth: 2 }).as("named").sound("success")])
		const compiled = compileComponentFlow({ name: flow.name, base: flow.base, flow: flow.flow })
		expect(compiled.name).toBe("ArchitectureDiagram")
		expect(compiled.steps[1]).toEqual({ name: "named", at: "word", after: "first", nth: 2 })
		expect(compiled.snapshots[1].sound).toBe("success")
	})

	it("fails the build with the step's word for mistakes the types can't catch", () => {
		expect(() => service.flow([service.on("hmm").focus("parked")])).toThrow(
			/step 1 \("hmm"\): can't focus "parked", which isn't in view "before"/,
		)
		expect(() => service.flow([service.on("x").send("client", "a")], { hide: ["a"] })).toThrow(/which is hidden/)
		for (const [focused, hidden] of [
			["db", "db"],
			["a", "app"],
			["a->db", "db"],
		] as const) {
			expect(() => service.flow([service.on("x").focus(focused)], { hide: [hidden] })).toThrow(
				`step 1 ("x"): can't focus "${focused}", which is hidden`,
			)
		}
		expect(() => service.flow([service.on("x").focus("db").show("db")], { hide: ["db"] })).not.toThrow()
		// @ts-expect-error "db" is a node, so nothing can move into it
		expect(() => service.flow([service.on("x").move("a", "db")])).toThrow(/isn't a group/)
		expect(() => service.flow([service.on("x").send("client")])).toThrow(/at least two/)
		expect(() => arch.view(arch.row(arch.node("x", "X"), arch.node("x", "Y")))).toThrow(/duplicate ID "x"/)
		expect(() => arch.view(arch.node("x", "X"), [arch.edge("x", "y")])).toThrow(/unknown element "y"/)
	})

	it("type-checks element and view names", () => {
		const check = () => {
			// @ts-expect-error "typo" is not an element of the diagram
			service.on("x").focus("typo")
			// @ts-expect-error "sideways" is not a view
			service.on("x").view("sideways")
			service.on("x").focus("client->app").status("parked", "waiting").view("after")
		}
		expect(check).toBeTypeOf("function")
	})
})

describe("notes and badges", () => {
	const lanes = layoutView(
		arch.view(
			arch.group(
				"w1",
				"worker 1",
				arch.column(
					arch.node("t1", "task 1", { kind: "task" }),
					arch.node("t2", "task 2", { kind: "task" }),
					arch.node("svc", "Service", { sublabel: "details" }),
					arch.node("q", "Queue", { kind: "queue" }),
					arch.node("db", "Postgres", { kind: "database" }),
				),
			),
		),
	)
	const texts = lanes.nodes.map((n) => nodeText(n).box)
	const groupLabels = lanes.groups.flatMap((g) => groupLabelBox(g.label, g.box) ?? [])

	it("pins notes without covering a label, a group's label or another note", () => {
		const notes = [
			...placeNotes(lanes, { t1: "read()", t2: "a longer note", svc: "busy", q: "3 events", w1: "pinned" }),
		]
		expect(notes).toHaveLength(5)
		notes.forEach(([, box], i) => {
			for (const other of [...texts, ...groupLabels, ...notes.slice(i + 1).map(([, b]) => b)]) {
				expect(overlap(box, other)).toBe(0)
			}
		})
	})

	it("puts a node's note on its top edge, and a group's above its frame", () => {
		const layout = layoutView(before)
		const db = node(layout, "db")
		const note = placeNotes(layout, { db: "slow" }).get("db")
		if (!note) throw new Error("missing")
		expect(note.y).toBeLessThan(db.shape.y)
		expect(note.y + note.h).toBeGreaterThan(db.shape.y)
		const above = placeNotes(lanes, { w1: "busy" }).get("w1")
		const group = lanes.byId.get("w1")
		if (!group || !above) throw new Error("missing")
		expect(above.y + above.h).toBeLessThan(group.box.y)
	})

	it("keeps every status badge clear of text and of its own node's note", () => {
		for (const n of lanes.nodes) {
			const at = badgeCenter(n.shape, n.kind)
			const badge = inflate({ ...at, w: 0, h: 0 }, METRICS.badgeRadius)
			for (const text of texts) expect(overlap(badge, text)).toBe(0)
			const note = placeNotes(lanes, { [n.id]: "note" }).get(n.id)
			expect(note && overlap(badge, note)).toBe(0)
		}
	})

	it("keeps a queue's label clear of its slots", () => {
		const q = node(lanes, "q")
		expect(right(nodeText(q).box)).toBeLessThan(right(q.shape) - METRICS.queueSlots)
	})
})

describe("text size", () => {
	it("draws no text smaller than 11.5 units", () => {
		const sizes = Object.entries(METRICS).filter(([key]) => /(label|note)Size$/i.test(key))
		expect(sizes).toHaveLength(6)
		for (const [, size] of sizes) expect(size).toBeGreaterThanOrEqual(11.5)
	})
})

describe("a node that opens into a group in another view", () => {
	const zoom = arch.diagram({
		outside: arch.view(arch.row(arch.node("user", "User"), arch.node("job", "Build job"), arch.node("repo", "Repo")), [
			arch.edge("user", "job"),
			arch.edge("job", "repo", { label: "push" }),
		]),
		inside: arch.view(
			arch.row(
				arch.node("user", "User"),
				arch.group("job", "Build runner", arch.column(arch.node("fetch", "fetch"), arch.node("save", "save"))),
				arch.node("repo", "Repo"),
				arch.group("archive", "Archive"),
			),
			[arch.edge("user", "job"), arch.edge("save", "repo")],
		),
	})
	const outside = layoutView(zoom.spec.views.outside)
	const inside = layoutView(zoom.spec.views.inside)

	it("is found by ID across views", () => {
		expect([...morphingIds(zoom.spec.views)]).toEqual(["job"])
		expect(morphingIds(service.spec.views).size).toBe(0)
	})

	it("is laid out as a node in one view and a frame in the other, and edges attach to either", () => {
		const asNode = outside.byId.get("job")
		const asGroup = inside.byId.get("job")
		if (asNode?.type !== "node" || asGroup?.type !== "group") throw new Error("wrong forms")
		expect(routeEnd(edge(outside, "user->job").route).x).toBeCloseTo(asNode.shape.x)
		expect(routeEnd(edge(inside, "user->job").route).x).toBeCloseTo(asGroup.box.x)
		expect(inside.byId.get("fetch")?.parents).toEqual(["job"])
	})

	it("takes statuses, notes, labels, focus and packets in both forms", () => {
		const flow = zoom.flow([
			zoom.on("one").status("job", "active").note("job", "busy").label("job", "CI").focus("job").send("user", "job"),
			zoom.on("two").view("inside").focus("job").send("user", "job", "fetch"),
			zoom.on("three").view("outside").focus("job->repo"),
		])
		const [, one, two] = framesOf(flow)
		expect(one.status).toEqual({ job: "active" })
		expect(two.labels).toEqual({ job: "CI" })
		expect(layoutView(zoom.spec.views.inside, { labels: two.labels }).byId.get("job")?.label).toBe("CI")
		expect(emphasisOf(inside, ["job"])("fetch")).toBe("focus")
		expect(emphasisOf(outside, ["job"])("user->job")).toBe("dim")
		expect(placeNotes(outside, { job: "busy" }).get("job")).toBeDefined()
		expect(placeNotes(inside, { job: "busy" }).get("job")).toBeDefined()
	})

	it("only takes things moved into it in the views where it is a group", () => {
		expect(() => zoom.flow([zoom.on("x").view("inside").move("user", "job")])).not.toThrow()
		expect(() => zoom.flow([zoom.on("x").move("user", "job")])).toThrow(
			`step 1 ("x"): "user" is moved into "job", which is a node in view "outside", not a group`,
		)
		expect(() => zoom.flow([zoom.on("x").view("inside").move("user", "job"), zoom.on("y").view("outside")])).toThrow(
			/which is a node in view "outside"/,
		)
		expect(() =>
			zoom.flow([zoom.on("x").view("inside").move("user", "job"), zoom.on("y").view("outside").move("user", null)]),
		).not.toThrow()
	})

	it("is accepted by every step method, and only groups can be moved into", () => {
		const check = () => {
			zoom.on("x").focus("job").status("job", "active").note("job", "n").label("job", "l").send("user", "job")
			zoom.on("x").move("fetch", "archive").move("user", "job")
			// @ts-expect-error "repo" is a node in every view
			zoom.on("x").move("user", "repo")
			zoom.flow([], { moves: { user: "archive" } })
			// @ts-expect-error "user" is never a group
			zoom.flow([], { moves: { repo: "user" } })
		}
		expect(check).toBeTypeOf("function")
	})
})
