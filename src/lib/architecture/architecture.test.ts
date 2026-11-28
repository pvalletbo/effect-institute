import { describe, expect, it } from "vitest"
import { compileComponentFlow } from "@/lib/animated-code/flow"
import { arch } from "./dsl"
import { emphasisOf, hiddenIds, layoutView, METRICS, notePlacement, packetCurves, pointAt, route } from "./layout"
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
		const moved = layoutView(after, { moves: { a: "parked" } })
		const parkedBefore = still.byId.get("parked")
		const parkedAfter = moved.byId.get("parked")
		const a = moved.byId.get("a")
		if (!parkedBefore || !parkedAfter || !a) throw new Error("missing elements")
		expect(a.parents).toEqual(["parked"])
		expect(parkedAfter.box.w).toBeGreaterThan(parkedBefore.box.w)
	})

	it("routes edges side to side or top to bottom", () => {
		const right = route({ x: 0, y: 0, w: 10, h: 10 }, { x: 50, y: 0, w: 10, h: 10 })
		expect(right.p0).toEqual({ x: 10, y: 5 })
		expect(right.p3).toEqual({ x: 50, y: 5 })
		const down = route({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 40, w: 10, h: 10 })
		expect(down.p0).toEqual({ x: 5, y: 10 })
		expect(down.p3).toEqual({ x: 5, y: 40 })
		expect(pointAt(right, 0)).toEqual(right.p0)
		expect(pointAt(right, 1)).toEqual(right.p3)
	})

	it("routes packets through every hop that exists", () => {
		const layout = layoutView(before)
		expect(packetCurves(layout, ["client", "app", "a", "db"])).toHaveLength(3)
		expect(packetCurves(layout, ["client", "nowhere", "db"])).toHaveLength(0)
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
		expect(four.moves).toEqual({ a: "parked" })
		expect(four.hidden).toEqual(["b", "db"])
	})

	it("ships the diagram and one viewBox that fits every step", () => {
		const flow = service.flow([service.on("switch").view("after").move("a", "parked")])
		const state = flow.base as unknown as ArchitectureState
		const [x, y, w, h] = state.viewBox
		for (const layout of [layoutView(before), layoutView(after, { moves: { a: "parked" } })]) {
			expect(layout.bounds.x).toBeGreaterThanOrEqual(x)
			expect(layout.bounds.y).toBeGreaterThanOrEqual(y)
			expect(layout.bounds.x + layout.bounds.w).toBeLessThanOrEqual(x + w)
			expect(layout.bounds.y + layout.bounds.h).toBeLessThanOrEqual(y + h)
		}
		expect(state.diagram.views.after).toBe(after)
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

describe("notePlacement", () => {
	const lanes = arch.view(
		arch.group("w1", "worker 1", arch.row({ gap: 6 }, arch.node("t", "task 1", { kind: "task" }))),
	)

	it("pins a note to a node's top edge when nothing is in the way", () => {
		const layout = layoutView(before)
		const db = layout.byId.get("db")
		const note = notePlacement(layout, "db", "slow")
		if (db?.type !== "node" || !note) throw new Error("missing")
		expect(note.y).toBeCloseTo(db.shape.y - METRICS.noteHeight / 2)
	})

	it("drops a note to the bottom edge rather than cover its group's label", () => {
		const layout = layoutView(lanes)
		const task = layout.byId.get("t")
		const note = notePlacement(layout, "t", "a long note here")
		if (task?.type !== "node" || !note) throw new Error("missing")
		expect(note.y).toBeCloseTo(task.shape.y + task.shape.h - METRICS.noteHeight / 2)
	})

	it("puts a group's note above its frame", () => {
		const layout = layoutView(lanes)
		const group = layout.byId.get("w1")
		const note = notePlacement(layout, "w1", "busy")
		if (!group || !note) throw new Error("missing")
		expect(note.y + note.h).toBeLessThan(group.box.y)
	})
})
