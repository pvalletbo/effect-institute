import { line, on, section, slot, stack } from "@/lib/content"
import { scene } from "./diagrams"

/** A small scene in RON: two boxes, an arrow, one step */
const sceneRon = stack(
	line("open", "Scene("),
	line("theme", ['  theme: "sakura",', slot.optional("feel", ' feel: "gentle",')]),
	line("elements", "  elements: ["),
	line("client", '    Box(id: "client", label: "Client",'),
	line("clientAt", "        at: (420, 540)),"),
	line("api", '    Box(id: "api", label: "API", at: (960, 540)),'),
	line("arrow", '    Arrow(from: "client", to: "api"),'),
	line("elementsClose", "  ],"),
	slot.optional(
		"steps",
		stack(
			line("stepsOpen", "  steps: ["),
			line("step", '    Step(say: "A request arrives.", actions: ['),
			slot.optional("show", line("show", '      Show("api"),')),
			slot.optional("send", line("send", '      Send(path: ["client", "api"], label: "GET"),')),
			line("stepClose", "    ]),"),
			line("stepsClose", "  ],"),
		),
	),
	line("close", ")"),
)

export const sceneFile = section("scene-file", {
	transcript: `
		Here is a small scene.
		Each element is placed once and gets an **id**: a client box, an API box, and an **arrow** from one to the other.
		Nothing here says how anything moves.

		The **steps** only say what changes.
		This one has two actions.
		**Show** makes the API appear, and **Send** carries a packet along the arrow, labeled GET.
		How long that takes, and how it moves, is not written down: the engine works it out from the scene's **feel**, which is gentle for the sakura theme.
		You describe states, one after another, and fanal animates between them.
	`,

	code: {
		animation: sceneRon,
		flow: [
			on("element").focus.range("elements", "elementsClose"),
			on("id").cursor("id"),
			on("client").focus("client", "clientAt").cursor('"client"'),
			on("API").focus("api").cursor('"api"'),
			on("arrow").focus("arrow").cursor("Arrow"),
			on("Nothing").focus.all().cursor.clear(),
			on("steps").slots({ steps: "shown" }).focus.range("stepsOpen", "stepsClose").cursor("Step"),
			on("Show").slots({ show: "shown" }).focus("show").cursor("Show"),
			on("Send").slots({ send: "shown" }).focus("send").cursor("Send"),
			on("feel").slots({ feel: "shown" }).focus("theme").cursor("feel"),
			on("states").focus.all().cursor.clear(),
		],
	},

	component: scene.flow(
		[
			scene.on("client").focus("client"),
			scene.on("API").focus("api"),
			scene.on("arrow").focus("client", "api"),
			scene.on("Show").status("api", "normal").focus("api"),
			scene.on("Send").send("client", "api").note("api", "GET"),
			scene.on("states").note("api", null),
		],
		{ status: { api: "waiting" }, legend: { waiting: "placed, not shown yet" } },
	),

	files: [
		{ path: "scenes/hello.ron", note: "The starter scene" },
		{ path: "src/doc/mod.rs", lines: [23, 45], note: "Scene, as Rust" },
		{ path: "src/doc/mod.rs", lines: [342, 352], note: "Step" },
		{ path: "src/doc/mod.rs", lines: [357, 394], note: "Every action" },
	],
})
