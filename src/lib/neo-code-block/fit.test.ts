import { describe, expect, it } from "vitest"
import { compile, line, slot, stack } from "@/lib/animated-code/animation"
import { Status } from "@/lib/animated-code/annotations"
import { fitFontSize, lineExtents, STATUS_SLOT_PX } from "./fit"

/** Commit Mono-like metrics: 0.6em per character, plus 0.36px of inherited letter spacing */
const mono = (chars: number) => ({ perPx: 0.6 * chars, fixedPx: 0.36 * chars })

describe("fitFontSize", () => {
	it("keeps the largest size when every line fits", () => {
		expect(fitFontSize({ width: 736, lines: [mono(50), mono(12)], min: 10, max: 19 })).toEqual({
			fontSize: 19,
			overflows: false,
		})
	})

	it("shrinks to the largest step at which the longest line fits", () => {
		// 75 characters in 726px: (726 - 27) / 45 = 15.53
		const fit = fitFontSize({ width: 726, lines: [mono(40), mono(75)], min: 10, max: 19 })
		expect(fit).toEqual({ fontSize: 15.5, overflows: false })
		expect(mono(75).perPx * fit.fontSize + mono(75).fixedPx).toBeLessThanOrEqual(726)
	})

	it("keeps a size that lands exactly on a step", () => {
		expect(fitFontSize({ width: 300, lines: [{ perPx: 24, fixedPx: 0 }], min: 10, max: 19 }).fontSize).toBe(12.5)
	})

	it("stops at the smallest size and reports the overflow", () => {
		expect(fitFontSize({ width: 336, lines: [mono(64)], min: 10, max: 14 })).toEqual({
			fontSize: 10,
			overflows: true,
		})
	})

	it("counts fixed-size extras such as status icons", () => {
		const text = mono(50)
		const withStatus = { ...text, fixedPx: text.fixedPx + STATUS_SLOT_PX }
		const plain = fitFontSize({ width: 400, lines: [text], min: 10, max: 19 }).fontSize
		const withIcon = fitFontSize({ width: 400, lines: [withStatus], min: 10, max: 19 }).fontSize
		expect(withIcon).toBeLessThan(plain)
	})

	it("uses the largest size before the box has a width", () => {
		expect(fitFontSize({ width: 0, lines: [mono(200)], min: 10, max: 19 })).toEqual({ fontSize: 19, overflows: false })
	})

	it("ignores empty lines", () => {
		expect(fitFontSize({ width: 100, lines: [{ perPx: 0, fixedPx: 0 }], min: 10, max: 19 }).fontSize).toBe(19)
	})

	it("never goes above the largest size when the smallest is larger", () => {
		expect(fitFontSize({ width: 100, lines: [mono(64)], min: 12, max: 11 })).toEqual({ fontSize: 11, overflows: true })
	})
})

describe("lineExtents", () => {
	it("collects every line of every frame, so the size holds still between steps", () => {
		const data = compile({
			animation: stack(
				line("sig", "fn main() {"),
				line("call", ["    ", slot("call", { short: "run();", long: "run_with_a_much_longer_name(config);" })]),
				slot.optional("extra", line("extra", "    extra();")),
				line("close", "}"),
			),
			snapshots: [
				{ slots: { call: "short", extra: "hidden" }, annotations: [] },
				{ slots: { call: "long", extra: "shown" }, annotations: [] },
			],
		})

		const texts = lineExtents(data).map((extent) => extent.text)
		expect(texts).toContain("    run();")
		expect(texts).toContain("    run_with_a_much_longer_name(config);")
		expect(texts).toContain("    extra();")
		// Lines that look the same in both frames are measured once
		expect(texts.filter((text) => text === "fn main() {")).toHaveLength(1)
	})

	it("adds room for status icons on the frames that show them", () => {
		const data = compile({
			animation: stack(line("call", "doSomething()")),
			snapshots: [
				{ slots: {}, annotations: [] },
				{ slots: {}, annotations: [new Status({ text: "doSomething()", status: "error" })] },
			],
		})

		expect(lineExtents(data)).toEqual([
			{ text: "doSomething()", extraPx: 0 },
			{ text: "doSomething()", extraPx: STATUS_SLOT_PX },
		])
	})
})
