import { change, changelog, release } from "@/lib/changelog"

export default changelog([
	release("2026-11-28", [
		change(
			"feature",
			"Added **architecture diagrams**: nodes, groups and edges that move with the narration, and morph between before and after views.",
		),
		change("content", "Added a Rust lesson with diagrams: **From threads to Tokio tasks**."),
		change("feature", "Code can now be highlighted as **Kotlin** or **Rust** as well as TypeScript."),
		change("content", "Added an example chapter with one Kotlin and one Rust walkthrough."),
	]),
])
