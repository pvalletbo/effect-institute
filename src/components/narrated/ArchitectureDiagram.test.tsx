// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it } from "vitest"
import { compileComponentFlow } from "@/lib/animated-code/flow"
import { arch } from "@/lib/architecture/dsl"
import type { ArchitectureState } from "@/lib/architecture/types"
import { ArchitectureDiagram } from "./ArchitectureDiagram"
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
