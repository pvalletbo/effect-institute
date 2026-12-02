import { on, section } from "@/lib/content"
import { handlerCode } from "./code"
import { scheduler } from "./diagrams"

export const asyncHandler = section("async-handler", {
	transcript: `
		The fix starts in the handler.
		It becomes an \`async fn\`, and \`read\` and \`write_all\` now come from \`tokio::io\` instead of \`std::io\`.
		Every call that used to block ends in \`.await\`.

		When the data isn't there yet, \`.await\` doesn't block the thread.
		The task is **parked**, and the worker thread moves on to the next task in its queue.
		The I/O driver watches the socket, and when data arrives it wakes the task, which goes back in the queue to continue where it left off.
	`,

	code: {
		animation: handlerCode,
		flow: [
			on("async").slots({ async: "shown" }).focus("sig").cursor("async fn"),
			on("tokio::io")
				.slots({ ioCrate: "tokio", asyncIo: "shown", netCrate: "tokio" })
				.focus("io", "net")
				.cursor("tokio::io"),
			on("await")
				.slots({ awaitRead: "shown", awaitSave: "shown", awaitWrite: "shown" })
				.focus("read", "save", "write")
				.cursor(".await"),
			on("await", { nth: 2 }).focus("read").cursor(".await"),
			on("parked").focus("read").status("stream.read(&mut buf).await", "running"),
			on("wakes").status.clear().focus("read").cursor(".await"),
			on("continue").focus("parse").cursor("Location::parse"),
		],
	},

	component: scheduler.flow(
		[
			scheduler.on("handler").focus("w1"),
			scheduler.on("block", { after: "doesn't" }).focus("w1", "c1"),
			scheduler.on("parked").move("c1", "parked").status("c1", "waiting"),
			scheduler.on("next").move("c2", "w1").status("c2", "active").focus("w1"),
			scheduler.on("watches").status("io", "active").focus("io", "parked", "io->parked"),
			scheduler.on("wakes").send("io", "parked").note("c1", "ready"),
			scheduler
				.on("queue", { after: "back" })
				.move("c1", "queue")
				.status({ c1: "normal", io: "normal" })
				.note("c1", null),
		],
		{ status: { c1: "active" } },
	),
})
