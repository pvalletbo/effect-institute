import { line, on, section, slot, stack } from "@/lib/content"
import { editing } from "./diagrams"

/** fanal's src/editor/mod.rs, trimmed: an edit, then what it sets off */
const editorCode = stack(
	slot("changeFn", {
		shown: stack(
			line("changeSig", "pub fn change(&mut self,"),
			line("changeSig2", "              f: impl FnOnce(&mut Scene)) {"),
			line("before", "    let before = self.scene.clone();"),
			line("apply", "    f(&mut self.scene);"),
			line("if", "    if self.scene != before {"),
			line("undo", "        self.undo.push(before);"),
			line("touchCall", "        self.touch();"),
			line("ifClose", "    }"),
			line("changeClose", "}"),
		),
	}),
	slot.optional(
		"touchFn",
		stack(
			line("touchSig", "fn touch(&mut self) {"),
			line("drop", "    self.cache.replace(None);"),
			line("dirty", "    self.dirty = true;"),
			line("check", "    self.revalidate();"),
			line("touchClose", "}"),
		),
	),
	slot.optional(
		"compiledFn",
		stack(
			line("compiledSig", "pub fn compiled(&self) -> Rc<Compiled> {"),
			line("hit", "    if let Some(c) = self.cache.borrow().as_ref() {"),
			line("hitRet", "        return c.clone();"),
			line("hitClose", "    }"),
			line("build", "    let c = Rc::new(compile(&self.scene));"),
			line("keep", "    *self.cache.borrow_mut() = Some(c.clone());"),
			line("ret", "    c"),
			line("compiledClose", "}"),
		),
	),
)

export const editor = section("editor", {
	transcript: `
		The **editor** is a Rune app that holds one \`Scene\`.
		Every edit, from dragging a box to typing a caption, goes through \`change\`.
		It keeps a copy of the scene for **undo**, applies the edit, and calls **touch**.

		\`touch\` **throws** the compiled scene away and checks the new one for **mistakes**.
		The next time the view **draws**, \`compiled\` builds it again, and \`sample\` gives the frame at the **playhead**.
		While playing, \`poll\` moves the playhead with the clock and plays the cues it passes.
		**Saving** writes the scene back as RON: the same file you can render from the command line.
		That is fanal: states in a file, tracks in time, and a frame for any moment.
	`,

	code: {
		animation: editorCode,
		flow: [
			on("change").focus.range("changeSig", "changeClose").cursor("change"),
			on("undo").focus("before", "undo").cursor("self.undo.push"),
			on("touch").focus("touchCall").cursor("self.touch()"),
			on("throws")
				.slots({ changeFn: "hidden", touchFn: "shown" })
				.focus.range("touchSig", "touchClose")
				.cursor("self.cache.replace(None)"),
			on("mistakes").cursor("revalidate"),
			on("compiled", { after: "draws" })
				.slots({ touchFn: "hidden", compiledFn: "shown" })
				.focus.range("compiledSig", "compiledClose")
				.cursor("compile(&self.scene)"),
			on("Saving").focus.all().cursor.clear(),
		],
	},

	component: editing.flow(
		[
			editing.on("editor").focus("app"),
			editing.on("change").send("you", "change").focus("change"),
			editing.on("undo").note("change", "a copy for undo"),
			editing.on("throws").note("change", null).status("compiled", "waiting"),
			editing.on("mistakes").note("doc", "checked"),
			editing
				.on("compiled", { after: "draws" })
				.status("compiled", "active")
				.send("doc", "compiled", "view")
				.note("doc", null),
			editing.on("playhead").note("view", "the frame at t"),
			editing.on("poll").note("view", "t follows the clock"),
			editing.on("Saving").send("doc", "ron").note("view", null),
			editing.on("That is fanal").clear().focus("app"),
		],
		{ legend: { waiting: "out of date", active: "compiled again" } },
	),

	files: [
		{ path: "src/editor/mod.rs", lines: [87, 123], note: "What the editor holds" },
		{ path: "src/editor/mod.rs", lines: [239, 248], note: "change" },
		{ path: "src/editor/mod.rs", lines: [209, 228], note: "touch" },
		{ path: "src/editor/mod.rs", lines: [195, 202], note: "compiled" },
		{ path: "src/editor/mod.rs", lines: [886, 940], note: "poll: the playhead" },
		{ path: "src/editor/view.rs", note: "The editor's layout" },
	],
})
