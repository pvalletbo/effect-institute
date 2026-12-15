// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const URL = "https://github.com/acme/orders/pull/42/files"

const load = async (standalone: boolean) => {
	vi.resetModules()
	vi.doMock("./standalone", () => ({ STANDALONE: standalone }))
	return (await import("./open-link")).openLink
}

const open = vi.fn()
beforeEach(() => {
	open.mockReset()
	vi.stubGlobal("open", open)
})
afterEach(() => vi.unstubAllGlobals())

describe("openLink", () => {
	it("opens a tab on the site", async () => {
		const openLink = await load(false)
		expect(openLink(URL)).toBe("opened")
		expect(open).toHaveBeenCalledWith(URL, "_blank", "noopener,noreferrer")
	})

	it("opens a tab from a lesson where it can, and cuts its way back", async () => {
		const tab = { opener: window }
		open.mockReturnValue(tab)
		const openLink = await load(true)
		expect(openLink(URL)).toBe("opened")
		expect(tab.opener).toBeNull()
	})

	it("copies the link where the frame can't open tabs", async () => {
		open.mockReturnValue(null)
		let copied = ""
		document.execCommand = vi.fn(() => {
			copied = (document.activeElement as HTMLTextAreaElement).value
			return true
		})
		const openLink = await load(true)
		expect(openLink(URL)).toBe("copied")
		expect(copied).toBe(URL)
		expect(document.querySelector("textarea")).toBeNull()
	})

	it("says when it could do neither", async () => {
		open.mockReturnValue(null)
		document.execCommand = vi.fn(() => false)
		const openLink = await load(true)
		expect(openLink(URL)).toBe("failed")
	})
})
