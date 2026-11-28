import { on, section } from "@/lib/content"
import { mainCode } from "./code"
import { server } from "./diagrams"

export const threadPerConnection = section("thread-per-connection", {
	transcript: `
		Our courier tracking service started out simple.
		A \`TcpListener\` accepts connections from the couriers' phones.
		For every connection, \`thread::spawn\` starts a new operating system **thread**, and that thread handles the whole exchange: it reads the location update, saves it to Postgres, and sends a reply.

		One connection, one thread.
		It worked well while a few hundred couriers were online.
	`,

	code: {
		animation: mainCode,
		flow: [
			on("TcpListener").focus("bind").cursor("TcpListener::bind"),
			on("accepts").focus("loop").cursor("listener.incoming()"),
			on("thread::spawn").focus("spawn").cursor("thread::spawn"),
			on("handles").focus("spawn").cursor("handle(stream)"),
			on("One").focus.all().cursor.clear(),
		],
	},

	component: server.flow(
		[
			server.on("TcpListener").focus("listener"),
			server.on("connections").focus("couriers", "listener").send("couriers", "listener"),
			server.on("thread", { after: "system" }).show("c1").status("c1", "active").send("listener", "c1"),
			server.on("reads").focus("c1").note("c1", "read()"),
			server.on("Postgres").note("c1", "save()").send("c1", "db"),
			server.on("reply").note("c1", null).status("c1", "success"),
			server
				.on("One")
				.show("c2", "c3")
				.status({ c1: "active", c2: "active", c3: "active" })
				.note("threads", "1 per connection")
				.focus("threads"),
			server.on("hundred").clear().note("couriers", "a few hundred"),
		],
		{ view: "threads", hide: ["c1", "c2", "c3", "kernel"] },
	),
})
