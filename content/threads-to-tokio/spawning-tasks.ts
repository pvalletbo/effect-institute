import { on, section } from "@/lib/content"
import { mainCode } from "./code"
import { server } from "./diagrams"

export const spawningTasks = section("spawning-tasks", {
	transcript: `
		In \`main\`, two things change.
		The \`#[tokio::main]\` attribute starts the Tokio runtime, accepting a connection becomes an \`.await\`, and \`thread::spawn\` becomes \`tokio::spawn\`.

		A connection no longer gets a thread of its own.
		It becomes a **task**: a small state machine that the runtime schedules onto a few worker threads, one per CPU core by default.
		Ten thousand couriers are now ten thousand tasks, each only as big as the data it keeps across an \`.await\`, sharing a handful of threads.
	`,

	code: {
		animation: mainCode,
		flow: [
			on("main").focus("main").cursor("fn main"),
			on("#[tokio::main]").slots({ attr: "shown", asyncMain: "shown" }).focus("attr", "main").cursor("#[tokio::main]"),
			on("accepting")
				.slots({
					netCrate: "tokio",
					awaitBind: "shown",
					loopHead: "loop",
					tuple: "shown",
					acceptFrom: "tokio",
					okLine: "hidden",
				})
				.focus.range("bind", "accept")
				.cursor("listener.accept().await"),
			on("tokio::spawn")
				.slots({ spawnPath: "tokio", closure: "hidden", threadUse: "hidden" })
				.burn("thread")
				.sound("fire")
				.focus("spawn")
				.cursor("tokio::spawn"),
			on("task").focus("spawn").cursor("handle(stream)"),
			on("Ten").focus.all().cursor.clear(),
		],
	},

	component: server.flow(
		[
			server.on("main").focus("process"),
			server
				.on("runtime")
				.view("tokio")
				.status({ c1: "active", c3: "active", c5: "waiting", c6: "waiting" })
				.focus("process"),
			server.on("tokio::spawn").send("couriers", "listener", "workers"),
			server.on("task").focus("workers", "parked"),
			server.on("worker").focus("workers").note("workers", "1 per CPU core"),
			server.on("Ten").label("couriers", "10,000 couriers").note("parked", "thousands more"),
			server.on("handful").note("workers", "a handful"),
		],
		{ view: "threads" },
	),
})
