// @vitest-environment jsdom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { expect, it, vi } from "vitest"
import { compileComponentFlow } from "@/lib/animated-code/flow"
import { arch } from "@/lib/architecture/dsl"
import { METRICS } from "@/lib/architecture/metrics"
import type { ArchitectureState } from "@/lib/architecture/types"
import { ArchitectureDiagram } from "./ArchitectureDiagram"
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock("motion/react", async (original) => ({
	...(await original<typeof import("motion/react")>()),
	useReducedMotion: () => true,
}))

it("puts everything in its new place at once when people prefer reduced motion", async () => {
	const diagram = arch.diagram({
		before: arch.view(arch.node("t1", "thread 1", { kind: "thread" })),
		after: arch.view(arch.node("t1", "task 1", { kind: "task" })),
	})
	const flow = diagram.flow([diagram.on("one").view("after").status("t1", "active")])
	const states = compileComponentFlow({ name: flow.name, base: flow.base, flow: flow.flow }).snapshots.map(
		(s) => s.state as unknown as ArchitectureState,
	)
	const container = document.createElement("div")
	document.body.appendChild(container)
	const root = createRoot(container)
	const render = async (step: number) => {
		await act(async () => {
			root.render(<ArchitectureDiagram state={states[step]} step={step} totalSteps={states.length} />)
		})
		// Far less than the spring takes
		await new Promise((resolve) => setTimeout(resolve, 60))
	}
	const height = () =>
		Number.parseFloat(container.querySelector('[data-arch-node="t1"] rect')?.getAttribute("height") ?? "")

	await render(0)
	expect(height()).toBe(METRICS.nodeHeight)
	await render(1)
	expect(height()).toBe(METRICS.taskHeight)
	// The badge's own disc, and no pulse around it
	expect(container.querySelectorAll('[data-arch-badge="active"] circle')).toHaveLength(1)
	await act(async () => root.unmount())
})
