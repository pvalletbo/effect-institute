import { line, on, section, slot, stack } from "@/lib/content"
import { blocking } from "./diagrams"

export const blockingWork = section("blocking-work", {
	transcript: `
		One rule carries over from the old world: blocking code still blocks.
		If a task runs something slow and synchronous, like estimating a courier's arrival time, it holds on to its worker thread, and every task queued behind it has to wait.

		Work like that belongs in \`spawn_blocking\`.
		It runs the closure on a separate pool of threads meant for blocking calls, and the task waits for the result without holding up anyone else.
	`,

	code: {
		animation: stack(
			slot.optional("taskUse", stack(line("use", "use tokio::task;"), line("useBlank", ""))),
			line("sig", "async fn arrival(route: Route) -> anyhow::Result<Duration> {"),
			line("calc", [
				"    let eta = ",
				slot.optional("pool", "task::spawn_blocking(move || "),
				"estimate(&route)",
				slot.optional("pool", ").await?"),
				";",
			]),
			line("ok", "    Ok(eta)"),
			line("close", "}"),
		),
		flow: [
			on("blocks").focus("calc").status("estimate(&route)", "running"),
			on("spawn_blocking")
				.slots({ pool: "shown", taskUse: "shown" })
				.status.clear()
				.focus("use", "calc")
				.cursor("task::spawn_blocking"),
			on("closure").focus("calc").cursor("move ||"),
			on("result").focus("calc").cursor(".await?"),
		],
	},

	component: blocking.flow(
		[
			blocking.on("estimating").status("c1", "blocked").note("c1", "estimate()").focus("c1"),
			blocking.on("holds").status("w1", "blocked").focus("w1"),
			blocking.on("wait").status("c2", "waiting").note("c2", "stuck").focus("w1"),
			blocking.on("spawn_blocking").show("pool").focus("pool", "workers->pool"),
			blocking.on("closure").note("c1", null).status("bt", "active").note("bt", "estimate()").send("c1", "bt"),
			blocking
				.on("task", { after: "calls" })
				.move("c1", "parked")
				.status({ c1: "waiting", w1: "normal", c2: "active" })
				.note("c2", null),
			blocking.on("result").send("bt", "parked"),
			blocking.on("anyone").status({ bt: "success", c1: "normal" }).note("bt", null).move("c1", "w1").sound("success"),
		],
		{ status: { c1: "active", c3: "active" }, hide: ["pool"] },
	),
})
