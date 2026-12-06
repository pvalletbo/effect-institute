// @vitest-environment jsdom
/**
 * NeoCodeBlock sizes its font so the longest line of any frame fits its width. jsdom has no
 * layout, so these tests give the block an explicit width and stub text measurement with a
 * monospace font: 0.6em per character.
 */
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { compile, line, slot, stack } from "@/lib/animated-code/animation"
import type { CodeSlideshow } from "@/lib/animated-code/slideshow"
import { NeoCodeBlock } from "./NeoCodeBlock"

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

window.matchMedia ??= ((query: string) => ({
	matches: false,
	media: query,
	addEventListener: () => {},
	removeEventListener: () => {},
	addListener: () => {},
	removeListener: () => {},
	onchange: null,
	dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia

globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
}

/** Width of a measurement probe's text in a 0.6em monospace font; nothing else has a size */
function fakeRect(this: HTMLElement): DOMRect {
	const sized = this.parentElement?.style.fontSize ? this.parentElement : null
	const width = sized ? (this.textContent ?? "").length * 0.6 * parseFloat(sized.style.fontSize) : 0
	return { x: 0, y: 0, top: 0, left: 0, right: width, bottom: 0, width, height: 0, toJSON: () => ({}) }
}

const MAX = 19
let restore: () => void

beforeAll(() => {
	const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(fakeRect)
	restore = () => spy.mockRestore()
})
afterAll(() => restore())

function slideshow(longCall: string): CodeSlideshow {
	return compile({
		animation: stack(
			line("sig", "fn main() {"),
			line("call", ["    ", slot("call", { short: "run();", long: longCall })]),
			line("close", "}"),
		),
		snapshots: [
			{ slots: { call: "short" }, annotations: [] },
			{ slots: { call: "long" }, annotations: [] },
		],
	})
}

async function render(data: CodeSlideshow, width: number, snapshot = 0) {
	const container = document.createElement("div")
	document.body.appendChild(container)
	let root: Root | undefined
	await act(async () => {
		root = createRoot(container)
		root.render(<NeoCodeBlock data={data} snapshot={snapshot} style={{ width: `${width}px` }} maxFontSize={MAX} />)
	})
	const pre = container.querySelector("pre") as HTMLPreElement
	return {
		pre,
		fontSize: () => parseFloat(pre.style.fontSize),
		unmount: () => {
			root?.unmount()
			container.remove()
		},
	}
}

describe("NeoCodeBlock fitting", () => {
	it("keeps the largest size when the code fits", async () => {
		const block = await render(slideshow("run_twice();"), 800)
		expect(block.fontSize()).toBe(MAX)
		expect(block.pre.hasAttribute("data-code-overflow")).toBe(false)
		block.unmount()
	})

	it("fits the longest line of any frame, even one the current frame doesn't show", async () => {
		// 60 characters at 0.6em in 450px, less 1px of slack: f <= 12.47, snapped down to 12.25
		const block = await render(slideshow("x".repeat(56)), 450, 0)
		expect(block.fontSize()).toBe(12.25)
		expect(block.pre.hasAttribute("data-code-overflow")).toBe(false)
		block.unmount()
	})

	it("places rows by the fitted line height", async () => {
		const block = await render(slideshow("x".repeat(56)), 450, 0)
		const rows = [...block.pre.querySelectorAll<HTMLElement>("[data-line-container-id]")]
		expect(rows[2].style.transform).toContain(`${2 * (12.25 * 1.55)}px`)
		block.unmount()
	})

	it("stops at the smallest size and cuts off what still doesn't fit", async () => {
		const block = await render(slideshow("x".repeat(200)), 450, 1)
		expect(block.fontSize()).toBe(10)
		expect(block.pre.hasAttribute("data-code-overflow")).toBe(true)
		expect(block.pre.querySelector("[data-code-overflow-fade]")).not.toBeNull()
		expect((block.pre.parentElement as HTMLElement).style.overflowX).toBe("clip")
		block.unmount()
	})
})
