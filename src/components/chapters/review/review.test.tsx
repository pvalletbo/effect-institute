// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vitest"
import { ReviewFile, ReviewGuide, ReviewGuideFile, ReviewSourceInfo, SectionId } from "@/lib/tooling/types"
import { ReviewGuideList } from "./ReviewGuideList"
import { SectionFiles } from "./SectionFiles"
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

const PR = "https://github.com/o/r/pull/1/files"

describe("SectionFiles", () => {
	it("links each file in a new tab, with its lines and note", () => {
		const el = render(
			<SectionFiles
				files={[
					new ReviewFile({ path: "crates/cli/src/ssh/export.rs", lines: [87, 96], note: "The lease", url: `${PR}#a` }),
					new ReviewFile({ path: "src/old.rs", lines: [4, 4], side: "old", url: `${PR}#b` }),
				]}
			/>,
		)
		const links = [...el.querySelectorAll("a")]
		expect(links.map((a) => [a.getAttribute("href"), a.target, a.rel])).toEqual([
			[`${PR}#a`, "_blank", "noopener noreferrer"],
			[`${PR}#b`, "_blank", "noopener noreferrer"],
		])
		expect(links[0].textContent).toBe("…/cli/src/ssh/export.rs87–96The lease")
		expect(links[1].textContent).toBe("src/old.rs4old")
	})

	it("shows plain paths without a source", () => {
		const el = render(<SectionFiles files={[new ReviewFile({ path: "a/b.rs" })]} />)
		expect(el.querySelector("a")).toBeNull()
		expect(el.textContent).toContain("a/b.rs")
	})

	it("renders nothing without files", () => {
		expect(render(<SectionFiles files={[]} />).innerHTML).toBe("")
	})
})

describe("ReviewGuideList", () => {
	const guide = new ReviewGuide({
		source: new ReviewSourceInfo({ kind: "pullRequest", url: PR, label: "o/r#1" }),
		files: [
			new ReviewGuideFile({
				path: "src/a.rs",
				note: "Start here",
				url: `${PR}#a`,
				sectionIds: [SectionId.make("two"), SectionId.make("three")],
			}),
			new ReviewGuideFile({ path: "Cargo.lock", sectionIds: [] }),
		],
	})
	const sections = [{ id: SectionId.make("one") }, { id: SectionId.make("two") }, { id: SectionId.make("three") }]

	it("lists files in order with notes, links and covering sections", () => {
		const onSelect = vi.fn()
		const el = render(
			<ReviewGuideList guide={guide} sections={sections} activeSectionId="two" onSelectSection={onSelect} />,
		)
		const rows = [...el.querySelectorAll("li")]
		expect(rows.map((row) => row.textContent)).toEqual(["01src/a.rs§2§3Start here", "02Cargo.locknot narrated"])
		expect(el.querySelector(`a[href="${PR}"]`)?.textContent).toBe("o/r#1")
		expect(rows[0].querySelector("a")?.getAttribute("href")).toBe(`${PR}#a`)
		act(() => el.querySelector<HTMLButtonElement>('button[aria-label="Go to section 3"]')?.click())
		expect(onSelect).toHaveBeenCalledWith(2)
	})

	it("shows section numbers as labels without a handler", () => {
		const el = render(<ReviewGuideList guide={guide} sections={sections} />)
		expect(el.querySelectorAll("button")).toHaveLength(0)
		expect(el.textContent).toContain("§2§3")
	})
})
