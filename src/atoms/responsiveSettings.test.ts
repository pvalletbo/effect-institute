import { describe, expect, it } from "vitest"
import { calculateSettings, isPhoneViewport } from "./responsiveSettings"

describe("isPhoneViewport", () => {
	it("treats phones as phones in both orientations", () => {
		// iPhone 15 Pro
		expect(isPhoneViewport({ width: 393, height: 852, isTouch: true })).toBe(true)
		expect(isPhoneViewport({ width: 852, height: 393, isTouch: true })).toBe(true)
		// A typical Android phone
		expect(isPhoneViewport({ width: 412, height: 915, isTouch: true })).toBe(true)
		expect(isPhoneViewport({ width: 915, height: 412, isTouch: true })).toBe(true)
	})

	it("keeps iPads on the desktop layout", () => {
		expect(isPhoneViewport({ width: 768, height: 1024, isTouch: true })).toBe(false)
		expect(isPhoneViewport({ width: 1024, height: 768, isTouch: true })).toBe(false)
		expect(isPhoneViewport({ width: 1366, height: 1024, isTouch: true })).toBe(false)
	})

	it("treats any viewport narrower than 768 as a phone", () => {
		expect(isPhoneViewport({ width: 767, height: 900, isTouch: false })).toBe(true)
		expect(isPhoneViewport({ width: 744, height: 1133, isTouch: true })).toBe(true)
	})

	it("keeps short desktop windows on the desktop layout", () => {
		expect(isPhoneViewport({ width: 1440, height: 900, isTouch: false })).toBe(false)
		expect(isPhoneViewport({ width: 1200, height: 500, isTouch: false })).toBe(false)
		expect(isPhoneViewport({ width: 768, height: 600, isTouch: false })).toBe(false)
	})
})

describe("calculateSettings", () => {
	it("maps phones to the mobile breakpoint", () => {
		expect(calculateSettings(852, 393, true).breakpoint).toBe("mobile")
		expect(calculateSettings(852, 393, false).breakpoint).toBe("narrow")
	})

	it("keeps the desktop breakpoints unchanged", () => {
		expect(calculateSettings(1440, 900, false)).toEqual({
			fontSize: 19,
			lineHeightRatio: 1.55,
			lineHeightPx: 19 * 1.55,
			leftMaxWidth: "640px",
			breakpoint: "full",
		})
		expect(calculateSettings(1300, 900, false).breakpoint).toBe("medium")
		expect(calculateSettings(1000, 900, false).breakpoint).toBe("narrow")
		expect(calculateSettings(1024, 768, true).breakpoint).toBe("narrow")
	})
})
