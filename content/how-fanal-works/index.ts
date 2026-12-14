import { chapter, group } from "@/lib/content"
import { bigPicture } from "./big-picture"
import { compile } from "./compile"
import { editor } from "./editor"
import { render } from "./render"
import { sampling } from "./sampling"
import { sceneFile } from "./scene-file"
import { sound } from "./sound"
import { timeline } from "./timeline"
import { tracks } from "./tracks"

// How fanal works: its code, trimmed, next to diagrams of the data moving through it. The files
// each section lists are paths in the fanal repository (~/git/fanal), at commit 32f4e54.
// A draft: visible in `bun dev` and /debug/storyboard, left out of the published site.
export default chapter(
	"how-fanal-works",
	"How fanal works",
	[
		group("scene", "A scene, from file to screen", [bigPicture, sceneFile]),
		group("engine", "The engine: steps, tracks, frames", [timeline, compile, tracks, sampling]),
		group("output", "Pixels, sound and the editor", [render, sound, editor]),
	],
	{
		description:
			"A tour of fanal, the Rune editor for explainer animations: from a scene file to tracks, frames, pixels and sound.",
		language: "rust",
		draft: true,
		order: 0,
		reviewOrder: [
			{ path: "docs/FORMAT.md", note: "What a scene file can say" },
			{ path: "scenes/hello.ron", note: "A small scene to read alongside" },
			{ path: "src/doc/mod.rs", note: "The scene as Rust types" },
			{ path: "src/engine/timeline.rs", note: "When each step starts" },
			{ path: "src/engine/compile.rs", note: "Actions become keys on tracks" },
			{ path: "src/engine/track.rs", note: "A value at any time" },
			{ path: "src/engine/feel.rs", note: "Crisp and gentle, as numbers" },
			{ path: "src/engine/sample.rs", note: "A frame at any time" },
			{ path: "src/render.rs", note: "A frame becomes Rune elements" },
			{ path: "src/look.rs", note: "The themes" },
			{ path: "src/audio/mod.rs", note: "Cues become a soundtrack" },
			{ path: "src/audio/synth.rs", note: "The built-in sounds" },
			{ path: "src/editor/mod.rs", note: "The editor's state and loop" },
			{ path: "src/editor/view.rs", note: "The editor's layout" },
			{ path: "src/main.rs", note: "The command line" },
		],
	},
)
