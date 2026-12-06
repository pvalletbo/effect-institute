// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { SectionData } from "@/atoms/narration"
import { ReviewFile, ReviewGuide, ReviewGuideFile, SectionId } from "@/lib/tooling/types"
import { PhoneReviewSheet } from "./PhoneReviewSheet"

vi.mock("@/sounds/AppSounds", () => ({ appSounds: { playClick: () => {} } }))
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let container: HTMLDivElement | undefined

function render(node: React.ReactNode) {
	container = document.createElement("div")
	document.body.append(container)
	root = createRoot(container)
	act(() => root?.render(node))
	return container
}

afterEach(() => {
	act(() => root?.unmount())
	container?.remove()
})

const URL = "https://github.com/o/r/blob/main"

const section = (id: string, files?: ReviewFile[]) => ({ id: SectionId.make(id), files }) as unknown as SectionData

const sections = [
	section("one"),
	section("two", [new ReviewFile({ path: "src/a/b/c.rs", lines: [3, 9], note: "The lease", url: `${URL}/c#L3` })]),
]

const guide = new ReviewGuide({
	files: [
		new ReviewGuideFile({ path: "src/a/b/c.rs", url: `${URL}/c`, sectionIds: [SectionId.make("two")] }),
		new ReviewGuideFile({ path: "Cargo.toml", sectionIds: [] }),
	],
})

function renderSheet(active: SectionData) {
	const onClose = vi.fn()
	const onSelectSection = vi.fn()
	const el = render(
		<PhoneReviewSheet
			guide={guide}
			sections={sections}
			activeSection={active}
			onSelectSection={onSelectSection}
			onClose={onClose}
		/>,
	)
	return { el, onClose, onSelectSection }
}

describe("PhoneReviewSheet", () => {
	it("lists the current section's files, then the guide", () => {
		const { el } = renderSheet(sections[1])
		const current = el.querySelector("[data-phone-sheet-section]")
		// SectionFiles' own "Files" label stays in the DOM; the sheet hides it with CSS
		expect(current?.textContent).toBe("This section§2Files…/a/b/c.rs3–9The lease")
		expect(current?.querySelector("a")?.getAttribute("href")).toBe(`${URL}/c#L3`)
		expect([...el.querySelectorAll("ol > li")].map((li) => li.textContent)).toEqual([
			"01src/a/b/c.rs§2",
			"02Cargo.tomlnot narrated",
		])
		for (const link of el.querySelectorAll("a")) expect(link.target).toBe("_blank")
	})

	it("leaves out the section part when the section lists no files", () => {
		const { el } = renderSheet(sections[0])
		expect(el.querySelector("[data-phone-sheet-section]")).toBeNull()
		expect(el.querySelectorAll("ol > li")).toHaveLength(2)
	})

	it("closes from the X, the backdrop and Escape", () => {
		const { el, onClose } = renderSheet(sections[1])
		act(() => el.querySelector<HTMLButtonElement>("[data-phone-sheet-close]")?.click())
		act(() => el.querySelector<HTMLElement>("[data-phone-sheet-backdrop]")?.click())
		act(() => {
			window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
		})
		expect(onClose).toHaveBeenCalledTimes(3)
	})

	it("goes to a section from the guide", () => {
		const { el, onSelectSection } = renderSheet(sections[0])
		act(() => el.querySelector<HTMLButtonElement>('button[aria-label="Go to section 2"]')?.click())
		expect(onSelectSection).toHaveBeenCalledWith(1)
	})
})
