import { line, on, section, stack } from "@/lib/content"
import { output } from "./diagrams"

/** fanal's src/render.rs, trimmed: the picture, back to front */
const stageCode = stack(
	line("sig", "pub fn stage(st: &Stage, f: &Frame) -> (El, View) {"),
	line("rootOpen", "    let mut root = el().size(w, h).fill(look.bg)"),
	line("rootInstant", "        .instant_changes();"),
	line("petals", "    root = root.child(page_petals(c, look));"),
	line("air", "    for e in far_motes(f) { root = root.child(e) }"),
	line("arrows", "    root = root.child(arrows(c, f, look));"),
	line("itemsFor", "    for i in draw_order(c) {"),
	line("itemsChild", "        root = root.child(node_el(c, &f.items[i]));"),
	line("itemsClose", "    }"),
	line("packets", "    for e in packet_els(f) { root = root.child(e) }"),
	line("captions", "    for e in caption_els(f) { root = root.child(e) }"),
	line("ret", "    (root, v)"),
	line("close", "}"),
)

export const render = section("render", {
	transcript: `
		\`render\` turns a frame into **Rune** elements.
		\`stage\` builds one element tree for the whole picture, back to front: the page and its **petals**, the **air**, the **arrows**, every **box** and its label, the **packets**, and the **captions** on top.

		Rune could animate these elements itself, but the engine has already decided where everything is, so the stage asks for **instant** changes.
		In the editor, Rune lays the tree out and draws it in the **window**, many times a second.
		To **export**, fanal runs the same app with a virtual clock that ticks once per frame, and saves every picture as a **PNG**.
	`,

	code: {
		animation: stageCode,
		flow: [
			on("Rune").focus("sig").cursor("El"),
			on("stage").focus("rootOpen", "rootInstant").cursor("el()"),
			on("petals").focus("petals").cursor("page_petals"),
			on("air").focus("air").cursor("far_motes"),
			on("arrows").focus("arrows").cursor("arrows(c, f"),
			on("box").focus.range("itemsFor", "itemsClose").cursor("node_el"),
			on("packets").focus("packets").cursor("packet_els"),
			on("captions").focus("captions").cursor("caption_els"),
			on("instant").focus("rootInstant").cursor("instant_changes"),
			on("window").focus.all().cursor.clear(),
		],
	},

	component: output.flow(
		[
			output.on("Rune").focus("rune"),
			output.on("stage").send("frame", "stage").focus("stage"),
			output.on("captions").note("stage", "back to front"),
			output.on("instant").note("rune", "instant changes"),
			output.on("window").show("window").send("stage", "rune", "window").note("rune", null),
			output.on("export").show("png").focus("png"),
			output.on("PNG").send("rune", "png").note("png", "1 tick per frame"),
		],
		{ hide: ["window", "png"] },
	),

	files: [
		{ path: "src/render.rs", lines: [195, 269], note: "stage: the whole picture" },
		{ path: "src/render.rs", lines: [309, 475], note: "One box" },
		{ path: "src/render.rs", lines: [86, 93], note: "Why boxes sit on whole points" },
		{ path: "src/look.rs", note: "The themes" },
		{ path: "src/main.rs", lines: [290, 302], note: "Exporting frames" },
	],
})
