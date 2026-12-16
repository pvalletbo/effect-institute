import { describe, expect, it } from "vitest"
import { estimatedLength, lessonTime } from "./lessonTime"

const section = (lastEnd: number | null, audio = true) => ({
	audioFile: audio ? "a.webm" : undefined,
	wordTimings: lastEnd === null ? [] : [{ end: lastEnd / 2 }, { end: lastEnd }],
})

describe("lessonTime", () => {
	it("estimates a section from its last word, and gives none to a section without narration", () => {
		expect(estimatedLength(section(10))).toBeCloseTo(10.6)
		expect(estimatedLength(section(10, false))).toBe(0)
		expect(estimatedLength(section(null))).toBe(0)
	})

	it("counts the sections before the active one, then the time into it", () => {
		const sections = [section(10), section(20), section(30)]
		const time = lessonTime(sections, 1, { currentTime: 5, duration: 21 })
		expect(time.lengths).toEqual([10.6, 21, 30.6])
		expect(time.elapsed).toBeCloseTo(15.6)
		expect(time.total).toBeCloseTo(62.2)
	})

	it("uses the estimate while the active section's audio isn't loaded", () => {
		const time = lessonTime([section(10), section(20)], 0, { currentTime: 0, duration: 0 })
		expect(time.lengths).toEqual([10.6, 20.6])
		expect(time.elapsed).toBe(0)
	})
})
