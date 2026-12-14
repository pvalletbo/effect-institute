import { line, on, section, slot, stack } from "@/lib/content"
import { pipeline } from "./diagrams"

/** fanal's src/engine/compile.rs, trimmed: the loop over steps, then what one action does */
const compileCode = stack(
	slot("compileFn", {
		shown: stack(
			line("sig", "pub fn compile(scene: &Scene) -> Compiled {"),
			line("new", "    let mut c = Compiled::new(scene);"),
			line("for", "    for (k, s) in scene.steps.iter().enumerate() {"),
			line("start", "        let start = c.timeline.steps[k].start;"),
			line("forAction", "        for action in &s.actions {"),
			line("unwrap", "            let (delay, a) = action.unwrap_delay();"),
			line("call", "            apply(&mut c, a, start + delay as f64);"),
			line("forActionClose", "        }"),
			line("forClose", "    }"),
			line("ret", "    c"),
			line("close", "}"),
		),
	}),
	slot.optional(
		"applyFn",
		stack(
			line("applySig", "fn apply(c: &mut Compiled, a: &Action, t: f64) {"),
			line("feel", "    let f = c.feel;"),
			line("match", "    match a {"),
			slot.optional(
				"showArm",
				stack(
					line("showSig", "        Action::Show(ids) => for id in ids {"),
					line("showSpring", "            let s = Motion::Spring(f.show_spring);"),
					line("showTo", "            c.item(id).presence.to(t, 1.0, s);"),
					line("showClose", "        },"),
				),
			),
			slot.optional(
				"moveArm",
				stack(
					line("moveSig", "        Action::Move(id, (x, y)) => {"),
					line("moveSpring", "            let s = Motion::Spring(f.move_spring);"),
					line("moveX", "            c.item(id).x.to(t, *x, s);"),
					line("moveY", "            c.item(id).y.to(t, *y, s);"),
					line("moveClose", "        }"),
				),
			),
			line("rest", "        // ...one arm for every action"),
			line("matchClose", "    }"),
			line("applyClose", "}"),
		),
	),
)

export const compile = section("compile", {
	transcript: `
		With the start times known, \`compile\` walks through the steps and **applies** every action at its step's start, or a little later when an **After** delays it.
		An action never moves anything by itself.
		It adds a **key** to a track: from this moment, head for this value, on this **spring**.

		**Show** keys the element's **presence** towards one, so it fades and settles in.
		**Move** keys its **x** and **y** towards the new place.
		When \`compile\` **returns**, every element, arrow and packet has its tracks, and the sounds have their cues.
		Nothing has been drawn yet.
	`,

	code: {
		animation: compileCode,
		flow: [
			on("compile").focus.range("sig", "close").cursor("compile"),
			on("applies").focus("call").cursor("apply"),
			on("After").focus("unwrap", "call").cursor("unwrap_delay"),
			on("key")
				.slots({ compileFn: "hidden", applyFn: "shown", showArm: "shown" })
				.focus("showSig", "showSpring", "showTo")
				.cursor("presence.to"),
			on("spring").cursor("Motion::Spring"),
			on("Show").cursor("Action::Show"),
			on("presence").cursor("presence"),
			on("Move keys")
				.slots({ moveArm: "shown" })
				.focus("moveSig", "moveSpring", "moveX", "moveY")
				.cursor("Action::Move"),
			on("x").cursor(".x.to"),
			on("y").cursor(".y.to"),
			on("returns").slots({ compileFn: "shown", applyFn: "hidden" }).focus("ret").cursor.clear(),
			on("Nothing").focus.all(),
		],
	},

	component: pipeline.flow(
		[
			pipeline.on("compile").focus("compile").send("timeline", "compile"),
			pipeline.on("key").note("compile", "keys on tracks"),
			pipeline.on("Show").note("compile", "presence: to 1"),
			pipeline.on("Move keys").note("compile", "x, y: to the new place"),
			pipeline.on("returns").note("compile", null).send("compile", "sample").focus("compile", "sample"),
			pipeline.on("Nothing").focus("render").status("render", "waiting"),
		],
		{ view: "engine", legend: { waiting: "not drawn yet" } },
	),

	files: [
		{ path: "src/engine/compile.rs", lines: [128, 200], note: "compile" },
		{ path: "src/engine/compile.rs", lines: [499, 521], note: "Show and Draw" },
		{ path: "src/engine/compile.rs", lines: [589, 605], note: "Move" },
		{ path: "src/engine/compile.rs", lines: [496, 699], note: "Every other action" },
	],
})
