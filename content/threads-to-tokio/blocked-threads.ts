import { on, section } from "@/lib/content"
import { handlerCode } from "./code"
import { server } from "./diagrams"

export const blockedThreads = section("blocked-threads", {
	transcript: `
		The trouble is that these threads spend most of their time **waiting**.
		A call to \`read\` blocks until the phone sends data, and the database call blocks until Postgres answers.
		A blocked thread can't do anything else, yet it keeps its own stack, two megabytes by default, and a place in the kernel's scheduler.

		When ten thousand couriers came online, we had ten thousand threads, most of them asleep, and every switch between them went through the kernel.
	`,

	code: {
		animation: handlerCode,
		flow: [
			on("read").focus("read").status("stream.read(&mut buf)", "running"),
			on("Postgres").focus("save").status("db::save_location(&update)", "running"),
			on("stack").status.clear().focus("buf").cursor("[0u8; 1024]"),
			on("ten").focus.all().cursor.clear(),
		],
	},

	component: server.flow(
		[
			server.on("waiting").status({ c1: "blocked", c2: "blocked", c3: "blocked" }).focus("threads"),
			server.on("read").note("c1", "read()").focus("c1"),
			server.on("Postgres").note("c2", "query").focus("c2", "db").send("c2", "db"),
			server.on("stack").note("c1", null).note("c2", null).note("threads", "2 MB stack each").focus("threads"),
			server.on("scheduler").show("kernel").focus("kernel", "kernel->threads"),
			server.on("ten").label("couriers", "10,000 couriers").label("threads", "10,000 OS threads"),
			server.on("asleep").status({ c1: "waiting", c2: "waiting", c3: "waiting" }),
			server.on("switch").focus("kernel", "threads").send("kernel", "c1").send("kernel", "c2").send("kernel", "c3"),
		],
		{ view: "threads", hide: ["kernel"] },
	),
})
