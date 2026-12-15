import { afterEach, describe, expect, it, vi } from "vitest"
import { browserStorage } from "./browser-storage"

afterEach(() => vi.unstubAllGlobals())

describe("browserStorage", () => {
	it("is the page's localStorage", () => {
		const localStorage = {}
		vi.stubGlobal("window", { localStorage })
		expect(browserStorage()).toBe(localStorage)
	})

	it("is null on the server", () => {
		expect(browserStorage()).toBeNull()
	})

	it("is null in a sandboxed frame, where reading it throws", () => {
		vi.stubGlobal("window", {
			get localStorage() {
				throw new DOMException("The document is sandboxed", "SecurityError")
			},
		})
		expect(browserStorage()).toBeNull()
	})
})
