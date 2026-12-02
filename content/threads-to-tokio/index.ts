import { chapter, group } from "@/lib/content"
import { asyncHandler } from "./async-handler"
import { blockedThreads } from "./blocked-threads"
import { blockingWork } from "./blocking-work"
import { spawningTasks } from "./spawning-tasks"
import { threadPerConnection } from "./thread-per-connection"

// A draft until it has narration: visible in `bun dev` and /debug/storyboard, left out of the published site.
export default chapter(
	"threads-to-tokio",
	"From threads to Tokio tasks",
	[
		group("before", "Before: a thread per connection", [threadPerConnection, blockedThreads]),
		group("after", "After: Tokio tasks", [asyncHandler, spawningTasks, blockingWork]),
	],
	{
		description: "How the courier tracking service moved from one OS thread per connection to Tokio tasks.",
		language: "rust",
		draft: true,
		order: 1,
	},
)
