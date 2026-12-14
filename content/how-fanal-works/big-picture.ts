import { line, on, section, stack } from "@/lib/content"
import { pipeline } from "./diagrams"

/** fanal's src/main.rs: the module list, with what each module does */
const modules = stack(
	line("head", "//! Fanal: an editor for explainer animations."),
	line("blank", ""),
	line("audio", "mod audio;  // sounds and the soundtrack"),
	line("doc", "mod doc;    // the scene file: elements, steps"),
	line("editor", "mod editor; // the Rune app: edit, play, present"),
	line("engine", "mod engine; // tracks, and a frame at any time"),
	line("look", "mod look;   // themes: colours, fonts, shadows"),
	line("render", "mod render; // a frame becomes Rune elements"),
)

export const bigPicture = section("big-picture", {
	transcript: `
		Fanal turns a scene file into an animation with sound.
		The file is written in RON, short for Rusty Object Notation, and it holds two things: the **elements** of a diagram, and the **steps** that change them.

		Six modules carry a scene from the file to the screen.
		\`doc\` reads the file into a \`Scene\` and checks it for mistakes.
		The **engine** compiles the scene into tracks, then works out a **frame** for any moment.
		\`render\` turns each frame into Rune elements, drawn in the editor's **window** or saved as **images** for a video.
		\`audio\` makes the soundtrack from the same steps, \`look\` holds the themes, and the **editor** ties it all together.
	`,

	code: {
		animation: modules,
		flow: [
			on("Six").focus.range("audio", "render"),
			on("doc").focus("doc").cursor("doc"),
			on("engine").focus("engine").cursor("engine"),
			on("render").focus("render").cursor("render"),
			on("audio").focus("audio").cursor("audio"),
			on("look").focus("look").cursor("look"),
			on("editor ties").focus("editor").cursor("mod editor"),
		],
	},

	component: pipeline.flow(
		[
			pipeline.on("file").focus("file"),
			pipeline.on("doc").show("doc").send("file", "doc").focus("doc"),
			pipeline.on("engine").show("engine").send("doc", "engine").focus("engine"),
			pipeline.on("frame").note("engine", "a Frame for any t"),
			pipeline.on("render").show("render").send("engine", "render").focus("render"),
			pipeline.on("window").show("editor").send("render", "editor"),
			pipeline.on("images").show("video").send("render", "video"),
			pipeline.on("audio").show("audio").send("engine", "audio", "video").focus("audio"),
			pipeline.on("editor ties").note("engine", null).status("editor", "active").focus("editor"),
		],
		{
			view: "overview",
			hide: ["doc", "engine", "audio", "render", "editor", "video"],
			legend: { active: "where you work" },
		},
	),

	files: [
		{ path: "src/main.rs", lines: [8, 13], note: "The six modules" },
		{ path: "src/main.rs", lines: [31, 48], note: "The commands" },
		{ path: "docs/FORMAT.md", note: "Everything a scene file can say" },
	],
})
