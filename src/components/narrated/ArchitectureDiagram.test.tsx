// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vitest"
import { compileComponentFlow } from "@/lib/animated-code/flow"
import { arch } from "@/lib/architecture/dsl"
import type { ArchitectureState } from "@/lib/architecture/types"
import { ArchitectureDiagram, fillsContainer } from "./ArchitectureDiagram"
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const diagram = arch.diagram({
	before: arch.view(
		arch.row(
			arch.node("client", "Client", { kind: "client", stack: true }),
			arch.group("pool", "Threads", arch.column(arch.node("t1", "thread 1", { kind: "thread" }))),
			arch.node("db", "Postgres", { kind: "database" }),
		),
		[arch.edge("client", "t1"), arch.edge("t1", "db")],
	),
	after: arch.view(
		arch.row(
			arch.node("client", "Client", { kind: "client", stack: true }),
			arch.group("runtime", "Runtime", arch.row(arch.node("t1", "task 1", { kind: "task" }))),
			arch.node("db", "Postgres", { kind: "database" }),
		),
		[arch.edge("client", "runtime"), arch.edge("runtime", "db")],
	),
})

const flow = diagram.flow(
	[
		diagram.on("one").show("db").status("t1", "blocked").note("t1", "read()").focus("t1").send("client", "t1"),
		diagram.on("two").view("after").status("t1", "active").note("t1", null),
	],
	{ hide: ["db"] },
)
const states = compileComponentFlow({ name: flow.name, base: flow.base, flow: flow.flow }).snapshots.map(
	(s) => s.state as unknown as ArchitectureState,
)

let root: Root | undefined
let container: HTMLDivElement

async function render(step: number) {
	await act(async () => {
		root?.render(<ArchitectureDiagram state={states[step]} step={step} totalSteps={states.length} />)
	})
}

async function mount(step: number) {
	container = document.createElement("div")
	document.body.appendChild(container)
	await act(async () => {
		root = createRoot(container)
	})
	await render(step)
}

afterEach(async () => {
	await act(async () => root?.unmount())
	container.remove()
})

const node = (id: string) => container.querySelector(`[data-arch-node="${id}"]`)

describe("ArchitectureDiagram", () => {
	it("draws every node, group and edge of the starting view, marking hidden ones", async () => {
		await mount(0)
		expect(container.querySelectorAll("[data-arch-node]")).toHaveLength(3)
		expect(container.querySelector('[data-arch-group="pool"]')).not.toBeNull()
		expect(container.querySelectorAll("[data-arch-edge]")).toHaveLength(2)
		expect(node("db")?.getAttribute("data-hidden")).toBe("true")
		expect(container.querySelector('[data-arch-edge="t1->db"]')?.getAttribute("data-hidden")).toBe("true")
		expect(node("client")?.getAttribute("data-kind")).toBe("client")
		expect(container.querySelector("svg")?.getAttribute("viewBox")).toBe(states[0].viewBox.join(" "))
	})

	it("shows statuses, notes, spotlights and packets for a step", async () => {
		await mount(0)
		await render(1)
		expect(node("db")?.getAttribute("data-hidden")).toBe("false")
		expect(node("t1")?.getAttribute("data-status")).toBe("blocked")
		expect(node("t1")?.getAttribute("data-emphasis")).toBe("focus")
		expect(node("client")?.getAttribute("data-emphasis")).toBe("dim")
		expect(container.querySelector('[data-arch-note="t1"]')?.textContent).toBe("read()")
		expect(container.querySelectorAll("[data-arch-packet]")).toHaveLength(1)
	})

	it("switches views, keeping shared elements and swapping the rest", async () => {
		await mount(1)
		await render(2)
		expect(node("t1")?.getAttribute("data-kind")).toBe("task")
		expect(node("t1")?.getAttribute("data-status")).toBe("active")
		expect(container.querySelector('[data-arch-group="runtime"]')).not.toBeNull()
		expect(container.querySelector('[data-arch-edge="runtime->db"]')).not.toBeNull()
		expect(container.querySelectorAll("[data-arch-packet]")).toHaveLength(0)
	})

	it("shows a status as a badge with its own shape, and explains it in a legend", async () => {
		await mount(1)
		expect(node("t1")?.querySelector('[data-arch-badge="blocked"]')).not.toBeNull()
		const legend = container.querySelector("[data-arch-legend]")
		expect([...(legend?.querySelectorAll("li") ?? [])].map((li) => li.textContent)).toEqual(["running", "blocked"])
		const glyphs = [...(legend?.querySelectorAll("path") ?? [])].map((path) => path.getAttribute("d"))
		expect(new Set(glyphs).size).toBe(glyphs.length)
	})
})

/** Compiled states of a flow, as the component receives them */
const statesOf = (f: {
	name: string
	base: Record<string, unknown>
	flow: Parameters<typeof compileComponentFlow>[0]["flow"]
}) => compileComponentFlow(f).snapshots.map((s) => s.state as unknown as ArchitectureState)

async function show(state: ArchitectureState) {
	await act(async () => {
		root?.render(<ArchitectureDiagram state={state} step={0} totalSteps={1} />)
	})
}

describe("ArchitectureDiagram in a narrow container", () => {
	const wide = arch.diagram(
		arch.view(
			arch.row(
				arch.node("client", "Client", { kind: "client" }),
				arch.node("gateway", "API gateway"),
				arch.group("pool", "Workers", arch.column(arch.node("w1", "worker 1"), arch.node("w2", "worker 2"))),
				arch.node("db", "Postgres", { kind: "database" }),
			),
			[arch.edge("client", "gateway"), arch.edge("gateway", "pool"), arch.edge("pool", "db")],
		),
	)
	const [state] = statesOf(wide.flow([wide.on("x")]))

	const withWidth = async (width: number) => {
		const spy = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width)
		try {
			await mount(0)
			await show(state)
		} finally {
			spy.mockRestore()
		}
	}

	it("keeps the layout as written in a wide container", async () => {
		await withWidth(1000)
		expect(container.querySelector("[data-arch-view]")?.getAttribute("data-arch-level")).toBe("0")
		expect(container.querySelector("svg")?.getAttribute("viewBox")).toBe(state.viewBox.join(" "))
	})

	it("turns rows into columns where the text would be too small, with the same elements", async () => {
		// jsdom has no layout: the drawing gets this width and the default height cap
		await withWidth(330)
		const arrangements = state.arrangements ?? []
		expect(arrangements.length).toBeGreaterThan(1)
		expect(container.querySelector("[data-arch-view]")?.getAttribute("data-arch-level")).toBe("1")
		expect(container.querySelector("svg")?.getAttribute("viewBox")).toBe(arrangements[1].viewBox.join(" "))
		expect(container.querySelectorAll("[data-arch-node]")).toHaveLength(5)
		expect(container.querySelector('[data-arch-edge="pool->db"]')).not.toBeNull()
	})
})

describe("fillsContainer", () => {
	/** A root whose box ends at `bottom` and whose content ends at `content`, with 8px padding */
	function measured({ bottom, content, box = 0 }: { bottom: number; content: number; box?: number }) {
		const element = document.createElement("div")
		element.style.paddingBottom = "8px"
		const drawing = document.createElement("div")
		const legend = document.createElement("div")
		element.append(drawing, legend)
		document.body.append(element)
		const rect = (b: number) => () => ({ bottom: b }) as DOMRect
		element.getBoundingClientRect = rect(bottom)
		legend.getBoundingClientRect = rect(content)
		Object.defineProperty(drawing, "clientHeight", { value: box })
		return { element, drawing }
	}

	it("flows when the container's height comes from the diagram", () => {
		const { element, drawing } = measured({ bottom: 300, content: 292 })
		expect(fillsContainer(element, drawing, false)).toBe(false)
	})

	it("fills a container of definite height, larger or smaller than the diagram", () => {
		const roomy = measured({ bottom: 600, content: 292 })
		expect(fillsContainer(roomy.element, roomy.drawing, false)).toBe(true)
		const tight = measured({ bottom: 200, content: 292 })
		expect(fillsContainer(tight.element, tight.drawing, false)).toBe(true)
	})

	it("keeps filling while the drawing gets height, and stops when it collapses", () => {
		const filled = measured({ bottom: 600, content: 592, box: 540 })
		expect(fillsContainer(filled.element, filled.drawing, true)).toBe(true)
		const collapsed = measured({ bottom: 60, content: 52, box: 0 })
		expect(fillsContainer(collapsed.element, collapsed.drawing, true)).toBe(false)
	})
})

describe("a node that opens into a group", () => {
	const zoom = arch.diagram({
		outside: arch.view(arch.row(arch.node("user", "User"), arch.node("job", "Build job"), arch.node("repo", "Repo")), [
			arch.edge("user", "job"),
			arch.edge("job", "repo"),
		]),
		inside: arch.view(
			arch.row(
				arch.node("user", "User"),
				arch.group("job", "Build runner", arch.column(arch.node("fetch", "fetch"), arch.node("save", "save"))),
				arch.node("repo", "Repo"),
			),
			[arch.edge("user", "job"), arch.edge("save", "repo")],
		),
	})
	const states = statesOf(
		zoom.flow([
			zoom.on("one").status("job", "active").note("job", "fresh VM").focus("job"),
			zoom.on("two").view("inside").focus("job"),
			zoom.on("three").view("outside").label("job", "the job"),
		]),
	)

	async function render(step: number) {
		await act(async () => {
			root?.render(<ArchitectureDiagram state={states[step]} step={step} totalSteps={states.length} />)
		})
	}
	const morph = () => container.querySelector('[data-arch-morph="job"]')

	it("stays one element that changes form, keeping its status and note", async () => {
		await mount(0)
		await render(1)
		const element = morph()
		expect(element?.getAttribute("data-arch-node")).toBe("job")
		expect(element?.getAttribute("data-arch-group")).toBeNull()
		expect(element?.getAttribute("data-status")).toBe("active")
		expect(element?.getAttribute("data-emphasis")).toBe("focus")

		await render(2)
		expect(morph()).toBe(element)
		expect(element?.getAttribute("data-arch-group")).toBe("job")
		expect(element?.getAttribute("data-arch-node")).toBeNull()
		expect(element?.querySelector('[data-arch-badge="active"]')).not.toBeNull()
		expect(container.querySelector('[data-arch-note="job"]')?.textContent).toBe("fresh VM")
		expect(container.querySelector('[data-arch-node="fetch"]')?.getAttribute("data-emphasis")).toBe("focus")
		expect(container.querySelector('[data-arch-edge="user->job"]')).not.toBeNull()
		expect(element?.textContent).toContain("BUILD RUNNER")

		await render(3)
		expect(morph()).toBe(element)
		expect(element?.getAttribute("data-arch-node")).toBe("job")
		expect(element?.textContent).toContain("the job")
	})

	it("draws it under the edges in both forms, and the nodes inside on top", async () => {
		await mount(0)
		await render(2)
		const svg = container.querySelector("svg")
		const order = [...(svg?.querySelectorAll("[data-arch-morph], [data-arch-edge], [data-arch-node]") ?? [])].map(
			(e) => e.getAttribute("data-arch-morph") ?? e.getAttribute("data-arch-edge") ?? e.getAttribute("data-arch-node"),
		)
		expect(order.indexOf("job")).toBeLessThan(order.indexOf("user->job"))
		expect(order.indexOf("user->job")).toBeLessThan(order.indexOf("fetch"))
	})
})
