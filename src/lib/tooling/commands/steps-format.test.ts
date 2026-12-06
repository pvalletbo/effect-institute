import { describe, expect, it } from "vitest"
import { line, slot, stack } from "@/lib/animated-code/animation"
import { previewSteps } from "@/lib/animated-code/animation/preview"
import { compileComponentFlow, on } from "@/lib/animated-code/flow"
import { arch } from "@/lib/architecture/dsl"
import {
	annotateLine,
	architectureStepSummary,
	componentStateSummary,
	formatCodeStepBody,
	slotSummary,
	transcriptContext,
} from "./steps-format"

const animation = stack(
	"// header",
	line("sig", ["const x: ", slot("type", { num: "number", str: "string" }), " = read()"]),
	line("use", "log(x, x)"),
)

describe("transcriptContext", () => {
	const words = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]

	it("brackets the trigger word with three words either side", () => {
		expect(transcriptContext(words, 4, "five")).toBe("...two three four [five] six seven eight...")
		expect(transcriptContext(words, 0, "one")).toBe("[one] two three four...")
		expect(transcriptContext(words, 8, "nine")).toBe("...six seven eight [nine]")
	})

	it("brackets every word of a phrase", () => {
		expect(transcriptContext(words, 2, "three four five", 4)).toBe("one two [three four five] six seven eight...")
	})

	it("explains start and missing words", () => {
		expect(transcriptContext(words, -1, "start")).toBe("(section start)")
		expect(transcriptContext(words, -1, "ten")).toBe('"ten" (not found)')
	})
})

describe("annotateLine", () => {
	it("leaves unannotated lines alone", () => {
		expect(annotateLine("abc", [])).toBe("abc")
	})

	it("nests contained ranges and orders equal spans alphabetically", () => {
		expect(
			annotateLine("log(x, x)", [
				{ start: 0, end: 9, tag: "spotlight" },
				{ start: 4, end: 5, tag: "cursor" },
				{ start: 4, end: 5, tag: "bright" },
			]),
		).toBe("<spotlight>log(<bright><cursor>x</cursor></bright>, x)</spotlight>")
	})
})

describe("slotSummary", () => {
	it("lists all slots first, then only changes", () => {
		const [start, step] = previewSteps(animation, undefined, [on("x").slots({ type: "str" })])
		expect(slotSummary(start, {})).toBe("Slots: type=num")
		expect(slotSummary(step, start.slots)).toBe("Slots: type: num → str")
		expect(slotSummary(step, step.slots)).toBeUndefined()
	})
})

describe("formatCodeStepBody", () => {
	it("renders the base step without annotations or a summary", () => {
		const [start] = previewSteps(animation, undefined, [])
		expect(formatCodeStepBody(start, {})).toEqual([
			"Slots: type=num",
			"",
			"   1│ // header",
			"   2│ const x: number = read()",
			"   3│ log(x, x)",
		])
	})

	it("marks focus, nth/after-aware annotations, changed slots and missing targets", () => {
		const [start, step] = previewSteps(animation, undefined, [
			on("x")
				.slots({ type: "str" })
				.focus("use")
				.cursor("x", { after: "log(" })
				.bright("x", { nth: 3 })
				.squiggle("nope")
				.sound("pop"),
		])

		expect(formatCodeStepBody(step, start.slots)).toEqual([
			"Slots: type: num → str",
			"",
			"   1│ // header",
			"   2│ const x: string = read()",
			"    Δ const x: «string» = read()",
			"▸  3│ log(<cursor>x</cursor>, <bright>x</bright>)",
			"",
			'  cursor: "x" (after="log(") L3:4-5 | sound: pop | squiggle: "nope" (not found!)',
		])
	})

	it("says when the cursor target is missing", () => {
		const [, step] = previewSteps(animation, undefined, [on("x").cursor("missing")])
		expect(formatCodeStepBody(step, step.slots).at(-1)).toBe('  cursor: "missing" (not found!)')
	})
})

describe("componentStateSummary", () => {
	it("shows full state first, then changed keys", () => {
		expect(componentStateSummary(0, { a: 1, b: "x" }, {})).toBe('State: a=1, b="x"')
		expect(componentStateSummary(1, { a: 2, b: "x" }, { a: 1, b: "x" })).toBe("State: a: 1 → 2")
		expect(componentStateSummary(1, { a: 1 }, { a: 1 })).toBeUndefined()
	})
})

describe("architectureStepSummary", () => {
	const diagram = arch.diagram({
		one: arch.view(arch.row(arch.node("a", "A"), arch.group("g", "G", arch.row(arch.node("b", "B"))))),
		two: arch.view(arch.row(arch.node("a", "A"), arch.node("b", "B"))),
	})
	const flow = diagram.flow(
		[
			diagram.on("x").show("b").status("a", "active").note("g", "busy").focus("a").send("a", "b"),
			diagram.on("y").view("two").status("a", "normal").note("g", null).label("b", "Bee"),
		],
		{ hide: ["b"] },
	)
	const snapshots = compileComponentFlow({ name: flow.name, base: flow.base, flow: flow.flow }).snapshots.map(
		(s) => s.state,
	)

	it("describes the starting frame, then only what each step changes", () => {
		expect(architectureStepSummary(0, snapshots[0], {})).toBe("Diagram: view=one (views: one, two) · hidden: b")
		expect(architectureStepSummary(1, snapshots[1], snapshots[0])).toBe(
			'Diagram: show: b · status: a=active · note: g="busy" · focus: a · send: a → b',
		)
		expect(architectureStepSummary(2, snapshots[2], snapshots[1])).toBe(
			'Diagram: view: one → two · status: a=normal · note: g=∅ · label: b="Bee"',
		)
	})

	it("lists each step's moves, including back into the same group, and what goes home", () => {
		const t = <const Id extends string>(id: Id) => arch.node(id, id, { kind: "task" })
		const queue = arch.diagram(
			arch.view(arch.row(arch.group("q", "Queue", arch.row(t("a"), t("b"))), arch.group("done", "Done"))),
		)
		const moves = queue.flow([
			queue.on("one").move("a", "done").move("b", "done"),
			queue.on("two").move("a", "q"),
			queue.on("three").move("b", "done"),
			queue.on("four").move("a", null),
		])
		const states = compileComponentFlow({ name: moves.name, base: moves.base, flow: moves.flow }).snapshots.map(
			(s) => s.state,
		)
		const line = (i: number) => architectureStepSummary(i, states[i], states[i - 1])
		expect(line(1)).toBe("Diagram: move: a → done, b → done")
		expect(line(2)).toBe("Diagram: move: a → q")
		expect(line(3)).toBe("Diagram: move: b → done")
		expect(line(4)).toBe("Diagram: move: a → (home)")
	})
})
