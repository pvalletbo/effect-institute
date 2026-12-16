import { describe, expect, it } from "vitest"
import type { CodeSlideshow } from "@/lib/animated-code/slideshow"
import { longestCodeLine } from "./codeWidth"

const token = (text: string) => ({ text, color: "#fff" })

describe("longestCodeLine", () => {
	it("measures static code, with tabs as four spaces", () => {
		expect(longestCodeLine({ code: "fn main() {\n\tprintln!()\n}", slideshowData: undefined })).toBe(14)
	})

	it("takes each part of an animated line at its longest rendering", () => {
		const slideshowData = {
			template: {
				lines: {
					a: {
						partOrder: ["head", "tail"],
						parts: {
							head: { tokens: [token("let x = ")], animateEntry: false, crossfade: false },
							tail: {
								tokens: [token("1")],
								animateEntry: false,
								crossfade: true,
								versions: { long: [token("compute("), token("input)")] },
							},
						},
					},
				},
			},
			frames: [],
		} as unknown as CodeSlideshow
		expect(longestCodeLine({ code: "short", slideshowData })).toBe("let x = compute(input)".length)
	})
})
