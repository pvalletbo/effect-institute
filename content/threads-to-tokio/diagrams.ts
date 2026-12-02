import { arch } from "@/lib/content"

// Elements shared by several views keep the same ID, so switching views morphs them:
// the connection handlers c1–c3 start as OS threads and become Tokio tasks.

const couriers = arch.node("couriers", "Couriers", { kind: "client", stack: true, sublabel: "phone apps" })
const db = arch.node("db", "Postgres", { kind: "database" })
const listener = arch.node("listener", "TcpListener", { sublabel: "accept loop" })

const task = <const Id extends string>(id: Id, label: string) => arch.node(id, label, { kind: "task" })

/** Before: one OS thread per connection */
const threads = arch.view(
	arch.row(
		couriers,
		arch.group(
			"process",
			"server process",
			arch.row(
				arch.column({ gap: 28 }, listener, arch.node("kernel", "kernel", { sublabel: "scheduler" })),
				arch.group(
					"threads",
					"OS threads",
					arch.column(
						arch.node("c1", "thread 1", { kind: "thread", sublabel: "courier #1" }),
						arch.node("c2", "thread 2", { kind: "thread", sublabel: "courier #2" }),
						arch.node("c3", "thread 3", { kind: "thread", sublabel: "courier #3" }),
					),
				),
			),
		),
		db,
	),
	[
		arch.edge("couriers", "listener"),
		arch.edge("listener", "c1", { dashed: true }),
		arch.edge("listener", "c2", { dashed: true }),
		arch.edge("listener", "c3", { dashed: true }),
		arch.edge("kernel", "threads", { dashed: true }),
		arch.edge("c1", "db"),
		arch.edge("c2", "db"),
		arch.edge("c3", "db"),
	],
)

/** After: tasks multiplexed onto a few worker threads */
const tokio = arch.view(
	arch.row(
		couriers,
		arch.group(
			"process",
			"tokio runtime",
			arch.row(
				listener,
				arch.column(
					{ gap: 28 },
					arch.group(
						"workers",
						"worker threads",
						arch.column(
							arch.group("w1", "worker 1", arch.row({ gap: 6 }, task("c1", "task 1"), task("c2", "task 2"))),
							arch.group("w2", "worker 2", arch.row({ gap: 6 }, task("c3", "task 3"), task("c4", "task 4"))),
						),
					),
					arch.group("parked", "parked", arch.row({ gap: 6 }, task("c5", "task 5"), task("c6", "task 6"))),
				),
			),
		),
		db,
	),
	[
		arch.edge("couriers", "listener"),
		arch.edge("listener", "workers", { label: "spawn" }),
		arch.edge("parked", "workers", { label: "wake", dashed: true }),
		arch.edge("workers", "db"),
	],
)

/** Close-up of one task's life on a worker thread */
const lifecycle = arch.view(
	arch.row(
		arch.group("queue", "run queue", arch.row({ gap: 6 }, task("c2", "task 2"), task("c3", "task 3"))),
		arch.group("w1", "worker thread", arch.row({ gap: 6 }, task("c1", "task 1"))),
		arch.group("parked", "parked"),
		arch.node("io", "I/O driver", { sublabel: "epoll / kqueue" }),
	),
	[
		arch.edge("queue", "w1", { label: "next" }),
		arch.edge("w1", "parked", { label: "await", dashed: true }),
		arch.edge("io", "parked", { label: "wake" }),
	],
)

/** Workers plus the separate pool for blocking calls */
const pool = arch.view(
	arch.row(
		{ gap: 110 },
		arch.column(
			{ gap: 28 },
			arch.group(
				"workers",
				"worker threads",
				arch.column(
					arch.group("w1", "worker 1", arch.row({ gap: 6 }, task("c1", "task 1"), task("c2", "task 2"))),
					arch.group("w2", "worker 2", arch.row({ gap: 6 }, task("c3", "task 3"), task("c4", "task 4"))),
				),
			),
			arch.group("parked", "parked"),
		),
		arch.group("pool", "blocking pool", arch.column(arch.node("bt", "blocking thread", { kind: "thread" }))),
	),
	[
		arch.edge("workers", "pool", { label: "spawn_blocking", dashed: true }),
		arch.edge("pool", "parked", { label: "wake" }),
	],
)

export const server = arch.diagram({ threads, tokio })
export const scheduler = arch.diagram({ lifecycle })
export const blocking = arch.diagram({ pool })
