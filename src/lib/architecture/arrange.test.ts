import { describe, expect, it } from "vitest"
import { compileComponentFlow } from "@/lib/animated-code/flow"
import { arrangeView, chooseLevel, NARROW, smallestTextPx, turnLevels, turnView, viewArrangements } from "./arrange"
import { arch, flowArrangements, framesViewBox } from "./dsl"
import { bottom, right, routeEnd, routeStart } from "./geometry"
import { layoutView } from "./layout"
import { METRICS } from "./metrics"
import type { ArchArrangement, ArchFrame, ArchGroupSpec, ArchItemSpec, ArchitectureState } from "./types"

// A pipeline written for a wide panel: two inputs stacked beside the flow, a framed group whose
// contents run in a row, a framed column, and an output
const pipeline = arch.view(
	arch.row(
		{ gap: 60 },
		arch.column(arch.node("phone", "phone"), arch.node("laptop", "laptop")),
		arch.group(
			"api",
			"API",
			arch.row(arch.node("router", "router"), arch.node("handler", "handler"), arch.node("cache", "cache")),
		),
		arch.group("workers", "Workers", arch.column(arch.node("w1", "worker 1"), arch.node("w2", "worker 2"))),
		arch.node("db", "Postgres", { kind: "database" }),
	),
	[
		arch.edge("phone", "api"),
		arch.edge("laptop", "api"),
		arch.edge("router", "handler"),
		arch.edge("api", "workers", { label: "jobs" }),
		arch.edge("workers", "db"),
	],
)

/** The tree as a compact string: rows as [a b], columns as (a / b), framed groups as id{...} */
function shape(item: ArchItemSpec): string {
	if (item.type === "node") return item.id
	const inner = item.children.map(shape).join(item.direction === "row" ? " " : " / ")
	const arranged = item.direction === "row" ? `[${inner}]` : `(${inner})`
	return item.framed ? `${item.id}${arranged}` : arranged
}

const ids = (root: ArchGroupSpec) => [...layoutView({ root, edges: [] }).byId.keys()].sort()

describe("turnView", () => {
	it("leaves level 0 as written", () => {
		expect(turnView(pipeline, 0)).toBe(pipeline)
		expect(shape(pipeline.root)).toBe("[(phone / laptop) api[router handler cache] workers(w1 / w2) db]")
	})

	it("turns the outermost row into a column, and the columns beside its flow into rows", () => {
		const turned = turnView(pipeline, 1)
		// The framed column keeps its arrangement; the row inside a group waits for the next level
		expect(shape(turned.root)).toBe("([phone laptop] / api[router handler cache] / workers(w1 / w2) / db)")
		expect(turned.root.gap).toBeUndefined()
		expect(shape(turnView(pipeline, 2).root)).toBe(
			"([phone laptop] / api(router / handler / cache) / workers(w1 / w2) / db)",
		)
	})

	it("counts its levels, and gives the deepest for any level past them, memoized", () => {
		expect(turnLevels(pipeline)).toBe(2)
		expect(turnView(pipeline, 1)).toBe(turnView(pipeline, 1))
		expect(turnView(pipeline, 7)).toBe(turnView(pipeline, 2))
		expect(turnLevels(arch.view(arch.column(arch.node("a", "A"), arch.node("b", "B"))))).toBe(0)
	})

	it("keeps every ID, its frame and its edges", () => {
		for (const level of [1, 2]) {
			const turned = turnView(pipeline, level)
			expect(ids(turned.root)).toEqual(ids(pipeline.root))
			expect(turned.edges).toBe(pipeline.edges)
			const layout = layoutView(turned)
			expect(layout.byId.get("w1")?.parents).toEqual(["workers"])
			expect(layout.edges.map((e) => e.id)).toEqual(pipeline.edges.map((e) => e.id))
		}
	})

	it("re-routes edges between elements that are now stacked from top to bottom", () => {
		const layout = layoutView(turnView(pipeline, 1))
		const workers = layout.byId.get("workers")
		const db = layout.byId.get("db")
		const edge = layout.edges.find((e) => e.id === "workers->db")
		if (!workers || !db || !edge) throw new Error("missing")
		expect(routeStart(edge.route).y).toBeCloseTo(bottom(workers.box))
		expect(routeEnd(edge.route).y).toBeCloseTo(db.type === "node" ? db.shape.y : db.box.y)
		// Stacked, so the diagram is now taller than wide
		expect(layout.bounds.h).toBeGreaterThan(layout.bounds.w)
		expect(right(workers.box)).toBeLessThan(layout.bounds.x + layout.bounds.w)
	})

	it("keeps what the author marks to keep", () => {
		expect(turnView({ ...pipeline, narrow: "keep" }, 2).root).toBe(pipeline.root)
		const kept = arch.view(
			arch.row(
				{ narrow: "keep" },
				arch.node("a", "A"),
				arch.group("g", "G", arch.row(arch.node("b", "B"), arch.node("c", "C"))),
			),
		)
		// The kept row doesn't count as a level, so the row inside turns first
		expect(turnLevels(kept)).toBe(1)
		expect(shape(turnView(kept, 1).root)).toBe("[a g(b / c)]")
		const besideKept = arch.view(
			arch.row(arch.column({ narrow: "keep" }, arch.node("a", "A"), arch.node("b", "B")), arch.node("c", "C")),
		)
		expect(shape(turnView(besideKept, 1).root)).toBe("((a / b) / c)")
		const framed = arch.view(
			arch.group("g", "G", arch.row({ narrow: "keep" }, arch.node("a", "A"), arch.node("b", "B"))),
		)
		expect(turnLevels(framed)).toBe(0)
	})
})

describe("chooseLevel", () => {
	// Level 0 is wide, level 1 tall and narrow, level 2 taller still
	const levels: ArchArrangement[] = [
		{ level: 0, viewBox: [-400, -100, 800, 200] },
		{ level: 1, viewBox: [-170, -220, 340, 440] },
		{ level: 2, viewBox: [-140, -300, 280, 600] },
	]
	const desktop = { w: 728, h: 396 }
	const panel = { w: 346, h: 420 }

	it("keeps the layout as written in a wide container, even when its text is small", () => {
		expect(chooseLevel(levels, desktop)).toBe(0)
		expect(chooseLevel(levels, { w: 500, h: 400 })).toBe(0)
		expect(smallestTextPx(levels[0].viewBox, { w: 500, h: 400 })).toBeLessThan(NARROW.readablePx)
	})

	it("keeps it in a narrow container when its text is readable there", () => {
		const small: ArchArrangement[] = [{ level: 0, viewBox: [-150, -60, 300, 120] }, levels[1]]
		expect(chooseLevel(small, panel)).toBe(0)
	})

	it("turns as few levels as make the text readable", () => {
		expect(smallestTextPx(levels[0].viewBox, panel)).toBeLessThan(NARROW.readablePx)
		expect(smallestTextPx(levels[1].viewBox, panel)).toBeGreaterThanOrEqual(NARROW.readablePx)
		expect(chooseLevel(levels, panel)).toBe(1)
		// Even though level 2 is readable too
		expect(chooseLevel(levels, { w: 300, h: 640 })).toBe(1)
	})

	it("takes the level with the largest text when none is readable, if it clearly helps", () => {
		const tiny = { w: 200, h: 260 }
		expect(chooseLevel(levels, tiny)).toBe(1)
		const barely: ArchArrangement[] = [levels[0], { level: 1, viewBox: [-350, -150, 700, 300] }]
		expect(chooseLevel(barely, tiny)).toBe(0)
	})

	it("doesn't flip back and forth at a boundary", () => {
		const boundary = NARROW.maxAspect * 420
		const justWide = { w: boundary + 4, h: 420 }
		const justNarrow = { w: boundary - 4, h: 420 }
		expect(chooseLevel(levels, justWide)).toBe(0)
		expect(chooseLevel(levels, justNarrow)).toBe(1)
		// Coming from the other side, a few pixels aren't enough
		expect(chooseLevel(levels, justWide, 1)).toBe(1)
		expect(chooseLevel(levels, justNarrow, 0)).toBe(0)
		// Well past the boundary, it switches
		expect(chooseLevel(levels, { w: boundary * 1.1, h: 420 }, 1)).toBe(0)
		expect(chooseLevel(levels, { w: boundary * 0.9, h: 420 }, 0)).toBe(1)
	})

	it("needs a measured container and more than one level", () => {
		expect(chooseLevel(levels, { w: 0, h: 0 })).toBe(0)
		expect(chooseLevel(levels.slice(0, 1), panel)).toBe(0)
		expect(chooseLevel([], panel)).toBe(0)
	})
})

describe("arrangeView", () => {
	it("is a pure function of the view and the container", () => {
		const phone = { w: 360, h: 520 }
		expect(arrangeView(pipeline, phone)).toEqual(arrangeView(pipeline, phone))
		expect(arrangeView(pipeline, phone).level).toBeGreaterThan(0)
		expect(arrangeView(pipeline, { w: 1200, h: 500 })).toEqual({ level: 0, view: pipeline })
		const [written, ...turned] = viewArrangements(pipeline)
		const text = (a: ArchArrangement) => smallestTextPx(a.viewBox, phone)
		expect(Math.max(...turned.map(text))).toBeGreaterThan(text(written) * 1.5)
	})
})

describe("flowArrangements", () => {
	const diagram = arch.diagram({
		wide: pipeline,
		kept: arch.view(arch.row(arch.node("phone", "phone"), arch.node("db", "Postgres")), [], { narrow: "keep" }),
	})
	const states = (flow: ReturnType<typeof diagram.flow>) =>
		compileComponentFlow({ name: flow.name, base: flow.base, flow: flow.flow }).snapshots.map(
			(s) => s.state as unknown as ArchitectureState,
		)

	it("ships a viewBox for every level that fits every frame at that level", () => {
		const flow = diagram.flow([diagram.on("one").note("w1", "busy"), diagram.on("two").view("kept")])
		const [start] = states(flow)
		const arrangements = start.arrangements ?? []
		expect(arrangements.map((a) => a.level)).toEqual([0, 1, 2])
		expect(arrangements[0].viewBox).toEqual(start.viewBox)
		const frames = states(flow).map((s) => s.frame)
		for (const { level, viewBox } of arrangements) {
			const [x, y, w, h] = viewBox
			expect([x, y]).toEqual([-w / 2, -h / 2])
			for (const frame of frames) {
				const bounds = layoutView(turnView(diagram.spec.views[frame.view], level), frame).bounds
				expect(bounds.w).toBeLessThanOrEqual(w)
				expect(bounds.h).toBeLessThanOrEqual(h)
			}
		}
		expect(arrangements[1].viewBox[3]).toBeGreaterThan(arrangements[1].viewBox[2])
	})

	it("has only the layout as written when nothing can turn", () => {
		const flow = diagram.flow([diagram.on("one")], { view: "kept" })
		expect(states(flow)[0].arrangements).toEqual([{ level: 0, viewBox: states(flow)[0].viewBox }])
		const frames: ArchFrame[] = [states(flow)[0].frame]
		expect(flowArrangements(diagram.spec, frames)).toEqual([{ level: 0, viewBox: framesViewBox(diagram.spec, frames) }])
	})

	it("keeps the smallest text at least as large as a narrow container needs, on a real-sized example", () => {
		const flow = diagram.flow([diagram.on("one")])
		const arrangements = states(flow)[0].arrangements ?? []
		const level = chooseLevel(arrangements, { w: 346, h: 420 })
		const chosen = arrangements.find((a) => a.level === level)
		if (!chosen) throw new Error("missing")
		expect(level).toBeGreaterThan(0)
		expect(smallestTextPx(chosen.viewBox, { w: 346, h: 420 })).toBeGreaterThan(
			smallestTextPx(arrangements[0].viewBox, { w: 346, h: 420 }),
		)
		expect(METRICS.groupLabelSize).toBe(11.5)
	})
})
