import { line, on, section, slot, stack } from "@/lib/content"
import { pipeline } from "./diagrams"

/** fanal's src/engine/sample.rs, trimmed */
const sampleCode = stack(
	line("sig", "pub fn sample(c: &Compiled, t: f64) -> Frame {"),
	line("items", "    let items = c.items.iter().map(|it| {"),
	line("presence", "        let presence = it.presence.at(t);"),
	slot.optional(
		"feelLines",
		stack(
			line("drift", "        let (drift, tilt) = drift(&c.feel, it, t);"),
			line("arc", "        let drift = drift.add(arc(&c.feel, it, t));"),
			line("bob", "        let bob = float(&c.feel, it, t, presence);"),
		),
	),
	line("itemOpen", "        ItemFrame {"),
	line("rect", ["            rect: it.rect(t)", slot.optional("offset", ".offset(drift.add(bob))"), ","]),
	line("presenceField", "            presence,"),
	slot.optional("tiltLine", line("tilt", "            tilt,")),
	slot("fields", {
		shown: stack(
			line("status", "            status: it.status.at(t),"),
			line("label", "            label: it.label.at(t),"),
		),
	}),
	line("itemClose", "        }"),
	line("itemsClose", "    });"),
	line("frame", "    Frame { t, items: items.collect(), /* ... */ }"),
	line("close", "}"),
)

export const sampling = section("sampling", {
	transcript: `
		To draw a moment, the engine calls \`sample\` with the compiled scene and a time.
		It **reads** every track at that time and returns a **Frame**: for each element, its rectangle, how present it is, its **status** and its **label**.

		The **feel** adds character on top.
		**Crisp** leaves the frame as it is.
		**Gentle** adds a little air: things **drift** in from below with a slight **tilt**, **float** while they rest, each at its own pace, and **moves** bow into a low arc.
		These **offsets** are pure functions of time as well, so a gentle scene **scrubs** just as exactly as a crisp one.
	`,

	code: {
		animation: sampleCode,
		flow: [
			on("sample").focus("sig").cursor("sample"),
			on("reads").focus("items", "presence").cursor("it.presence.at(t)"),
			on("Frame").focus.range("itemOpen", "itemClose").cursor("ItemFrame"),
			on("status").cursor("status"),
			on("label").cursor("label"),
			on("feel").slots({ feelLines: "shown", fields: "hidden" }).focus("drift", "bob", "arc").cursor("&c.feel"),
			on("Crisp").focus("rect").cursor("it.rect(t)"),
			on("Gentle").slots({ offset: "shown" }).focus("drift", "bob", "arc", "rect").cursor(".offset"),
			on("drift").focus("drift").cursor("drift(&c.feel"),
			on("tilt").slots({ tiltLine: "shown" }).focus("drift", "tilt").cursor("tilt", { nth: 2 }),
			on("float").focus("bob").cursor("float"),
			on("moves").focus("arc").cursor("arc(&c.feel"),
			on("offsets").focus("arc", "bob", "rect").cursor("drift.add(bob)"),
			on("scrubs").focus.all().cursor.clear(),
		],
	},

	component: pipeline.flow(
		[
			pipeline.on("sample").focus("sample").send("compile", "sample"),
			pipeline.on("Frame").note("sample", "a Frame").send("sample", "render"),
			pipeline.on("feel").focus("feel", "sample").send("feel", "sample"),
			pipeline.on("Crisp").label("feel", "crisp"),
			pipeline.on("Gentle").label("feel", "gentle").status("feel", "active"),
			pipeline.on("drift").note("sample", "drift in, tilt"),
			pipeline.on("float").note("sample", "float at rest"),
			pipeline.on("moves").note("sample", "moves arc"),
			pipeline.on("scrubs").clear().focus("sample"),
		],
		{ view: "engine", legend: { active: "the scene's feel" } },
	),

	files: [
		{ path: "src/engine/sample.rs", lines: [114, 232], note: "A frame at any time" },
		{ path: "src/engine/sample.rs", lines: [236, 290], note: "Drift, arc and float" },
		{ path: "src/engine/feel.rs", lines: [24, 85], note: "What a feel decides" },
	],
})
