import { describe, expect, it } from "vitest"
import { normalizeWord } from "./normalize"

describe("normalizeWord", () => {
	it("lowercases and strips common punctuation", () => {
		expect(normalizeWord("TypeScript.")).toBe("typescript")
	})

	it("strips angle brackets for generic-looking words", () => {
		expect(normalizeWord("Promise<Order>")).toBe("promiseorder")
	})

	it("handles code-like words", () => {
		expect(normalizeWord("Cache.sync")).toBe("cachesync")
		expect(normalizeWord("new Date()")).toBe("new date")
	})
})
