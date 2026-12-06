import { describe, expect, it } from "vitest"
import { chooseVisual, planVisualSchedule, resolveVisual, segmentIndexAt, type VisualSchedule } from "./visualSchedule"

const plan = (diagram: number[] | null, code: number[] | null, minDwell?: number) =>
	planVisualSchedule({ diagram, code }, minDwell).segments.map((s) => [s.start, s.visual])

describe("planVisualSchedule", () => {
	it("shows the only visual a section has", () => {
		expect(plan(null, [0, 1, 2])).toEqual([[0, "code"]])
		expect(plan([0, 1, 2], null)).toEqual([[0, "diagram"]])
		expect(plan(null, null)).toEqual([])
	})

	it("starts on whichever visual steps first, and the diagram on a tie or without timings", () => {
		expect(plan([0, 5], [0, 2])[0]).toEqual([0, "code"])
		expect(plan([0, 2], [0, 5])[0]).toEqual([0, "diagram"])
		expect(plan([0, 2], [0, 2])[0]).toEqual([0, "diagram"])
		expect(plan([], [])).toEqual([[0, "diagram"]])
	})

	it("switches to the visual whose step fires", () => {
		expect(plan([0, 1, 10], [0, 5, 6])).toEqual([
			[0, "diagram"],
			[5, "code"],
			[10, "diagram"],
		])
	})

	it("alternates when both visuals step on the same word", () => {
		// blocked-threads: every code step is also a diagram step
		expect(plan([0, 3, 4, 8, 13, 16, 17, 22], [0, 4, 8, 13, 17])).toEqual([
			[0, "diagram"],
			[4, "code"],
			[8, "diagram"],
			[13, "code"],
			[16, "diagram"],
			[17.25, "code"],
			[22, "diagram"],
		])
	})

	it("treats steps a few milliseconds apart as simultaneous", () => {
		expect(plan([0, 1, 5.02], [0, 5])).toEqual([
			[0, "diagram"],
			[5, "code"],
		])
	})

	it("holds a visual for the minimum dwell before switching", () => {
		expect(plan([0, 1, 4.5], [0, 4], 1.25)).toEqual([
			[0, "diagram"],
			[4, "code"],
			[5.25, "diagram"],
		])
	})

	it("drops a delayed switch when a later step asks for the visual already showing", () => {
		// code at 4, diagram at 4.5 (delayed to 5.25), code again at 5: stay on the code
		expect(plan([0, 1, 4.5], [0, 4, 5], 1.25)).toEqual([
			[0, "diagram"],
			[4, "code"],
		])
	})

	it("ignores the base step and unordered input", () => {
		expect(plan([0, 8, 2], [0, 5])).toEqual([
			[0, "diagram"],
			[5, "code"],
			[8, "diagram"],
		])
	})
})

describe("segmentIndexAt", () => {
	const schedule = planVisualSchedule({ diagram: [0, 1, 10], code: [0, 5] })

	it("finds the segment playing at a time", () => {
		expect(segmentIndexAt(schedule, 0)).toBe(0)
		expect(segmentIndexAt(schedule, 4.99)).toBe(0)
		expect(segmentIndexAt(schedule, 5)).toBe(1)
		expect(segmentIndexAt(schedule, 9)).toBe(1)
		expect(segmentIndexAt(schedule, 100)).toBe(2)
	})

	it("returns -1 for an empty schedule", () => {
		expect(segmentIndexAt({ segments: [] }, 3)).toBe(-1)
	})
})

describe("manual choice", () => {
	const schedule: VisualSchedule = planVisualSchedule({ diagram: [0, 1, 10], code: [0, 5] })

	it("holds until the next automatic switch", () => {
		const choice = chooseVisual(schedule, 0, "s1", "code")
		expect(choice).toEqual({ sectionId: "s1", segment: 0, visual: "code" })
		expect(resolveVisual(schedule, 0, "s1", choice)).toBe("code")
		// The code steps at 5: the narration switches anyway, and the choice is spent
		expect(resolveVisual(schedule, 1, "s1", choice)).toBe("code")
		expect(resolveVisual(schedule, 2, "s1", choice)).toBe("diagram")
	})

	it("ends when the section changes", () => {
		const choice = chooseVisual(schedule, 0, "s1", "code")
		expect(resolveVisual(schedule, 0, "s2", choice)).toBe("diagram")
	})

	it("stores nothing when the choice matches the narration", () => {
		expect(chooseVisual(schedule, 0, "s1", "diagram")).toBeNull()
		expect(resolveVisual(schedule, 0, "s1", null)).toBe("diagram")
	})

	it("resolves to nothing for a section without visuals", () => {
		expect(resolveVisual({ segments: [] }, -1, "s1", null)).toBeNull()
	})
})
