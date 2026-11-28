import { chapter, group } from "@/lib/content"
import { kotlinTimeout } from "./kotlin-timeout"
import { rustErrorHandling } from "./rust-error-handling"

// A sample chapter showing Kotlin and Rust code animations. It is a draft (visible in `bun dev`
// only) because it has no narration yet. Delete it once you have chapters of your own.
export default chapter(
	"example",
	"Example walkthrough",
	[
		group("kotlin-service", "Kotlin service", [kotlinTimeout]),
		group("rust-service", "Rust service", [rustErrorHandling]),
	],
	{
		description: "Two small backend changes, one in Kotlin and one in Rust.",
		draft: true,
	},
)
