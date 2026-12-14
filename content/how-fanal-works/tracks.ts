import { line, on, section, slot, stack } from "@/lib/content"
import { track } from "./diagrams"

/** fanal's src/engine/track.rs, trimmed: the struct and \`to\`, then \`sample\` */
const trackCode = stack(
	slot("structFn", {
		shown: stack(
			line("structSig", "pub struct Track {"),
			line("from", "    from: f32,"),
			line("keys", "    keys: Vec<Key>, // sorted by time"),
			line("structClose", "}"),
			line("blank1", ""),
		),
	}),
	line("impl", "impl Track {"),
	slot("toFn", {
		shown: stack(
			line("toSig", "    pub fn to(&mut self, t: f64, to: f32,"),
			line("toSig2", "              motion: Motion) {"),
			line("toAt", "        let at = self.keys"),
			line("toAt2", "            .partition_point(|k| k.t <= t);"),
			line("toInsert", "        self.keys.insert(at, Key { t, to, motion });"),
			line("toClose", "    }"),
		),
	}),
	slot.optional(
		"sampleFn",
		stack(
			line("sampleSig", "    pub fn sample(&self, t: f64) -> (f32, f32) {"),
			line("start", "        let (mut x, mut v) = (self.from, 0.0);"),
			line("last", "        let mut last: Option<Key> = None;"),
			line("for", "        for k in &self.keys {"),
			line("break", "            if k.t > t { break; }"),
			line("ifLast", "            if let Some(p) = last.replace(*k) {"),
			line("runPrev", "                (x, v) = run(p, x, v, k.t - p.t);"),
			line("ifLastClose", "            }"),
			line("forClose", "        }"),
			line("lastElse", "        let Some(k) = last else { return (x, v) };"),
			line("runLast", "        run(k, x, v, t - k.t)"),
			line("sampleClose", "    }"),
		),
	),
	line("implClose", "}"),
)

export const tracks = section("tracks", {
	transcript: `
		A **Track** is one number over time, like a box's x position, or how visible it is.
		It keeps where it **starts**, and a list of **keys** sorted by time.

		To read it at a moment t, \`sample\` **replays** the keys from the beginning.
		Each key starts its motion from wherever the value was at that moment, at the **speed** it was going.
		So a key that **interrupts** a spring halfway carries its momentum on, instead of jumping.
		The answer **depends** only on t, so it is the same whether you play forwards, **scrub** backwards, or **export** frame forty-two.
		That is the **heart** of fanal: every frame is a pure function of time.
	`,

	code: {
		animation: trackCode,
		flow: [
			on("Track").focus.range("structSig", "structClose").cursor("Track"),
			on("starts").cursor("from: f32"),
			on("keys").cursor("keys: Vec<Key>"),
			on("sorted").focus.range("toSig", "toClose").cursor("partition_point"),
			on("replays")
				.slots({ structFn: "hidden", toFn: "hidden", sampleFn: "shown" })
				.focus.range("sampleSig", "sampleClose")
				.cursor("for k in &self.keys"),
			on("Each").focus("ifLast", "runPrev", "ifLastClose").cursor("run(p, x, v"),
			on("speed").cursor("(x, v) = run"),
			on("interrupts").focus("ifLast", "runPrev").cursor("k.t - p.t"),
			on("depends").focus("lastElse", "runLast").cursor("t - k.t"),
			on("heart").focus.all().cursor.clear(),
		],
	},

	component: track.flow(
		[
			track.on("Track").focus("keys"),
			track.on("keys").show("k1", "k2").focus("keys"),
			track.on("replays").show("at").send("at", "keys").note("at", "t = 0.8 s"),
			track.on("speed").status("k1", "active"),
			track.on("interrupts").status({ k1: "normal", k2: "active" }).note("k2", "keeps the speed"),
			track.on("depends").note("k2", null).note("at", "same t, same x"),
			track.on("scrub").show("scrub", "play", "export").send("scrub", "at"),
			track.on("export").send("export", "at"),
			track.on("heart").clear().focus("at"),
		],
		{ hide: ["k1", "k2", "at", "scrub", "play", "export"], legend: { active: "moving now" } },
	),

	files: [
		{ path: "src/engine/track.rs", lines: [26, 40], note: "Track, and adding a key" },
		{ path: "src/engine/track.rs", lines: [58, 77], note: "Replaying the keys" },
		{ path: "src/engine/track.rs", lines: [81, 97], note: "One spring, timed curve or cut" },
	],
})
