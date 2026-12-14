import { line, on, section, slot, stack } from "@/lib/content"
import { sound as soundDiagram } from "./diagrams"

/** fanal's sound cues (src/engine/compile.rs) and mixer (src/audio/mod.rs), trimmed */
const soundCode = stack(
	slot("cueStruct", {
		shown: stack(
			line("cueSig", "pub struct SoundCue {"),
			line("t", "    pub t: f64,"),
			line("name", "    pub name: String,"),
			line("gain", "    pub gain_db: f32,"),
			line("pitch", "    pub pitch: f32,"),
			line("cueClose", "}"),
		),
	}),
	slot.optional(
		"mixFn",
		stack(
			line("mixSig", "pub fn mix(cues: &[SoundCue], bank: &mut Bank,"),
			line("mixSig2", "           seconds: f64) -> Vec<f32> {"),
			line("n", "    let n = (seconds * RATE as f64).ceil() as usize;"),
			line("out", "    let mut out = vec![0.0f32; n * 2];"),
			line("for", "    for cue in cues {"),
			line("get", "        let Some(s) = bank.get(&cue.name, cue.pitch)"),
			line("getElse", "            else { continue };"),
			line("gainLet", "        let gain = db_to_gain(cue.gain_db) * 0.8;"),
			line("at", "        let at = (cue.t * RATE as f64) as usize;"),
			line("forSample", "        for (f, x) in (at..n).zip(s.iter()) {"),
			line("left", "            out[2 * f] += x * gain;     // left"),
			line("right", "            out[2 * f + 1] += x * gain; // right"),
			line("forSampleClose", "        }"),
			line("forClose", "    }"),
			line("limit", "    out.into_iter().map(soft_limit).collect()"),
			line("mixClose", "}"),
		),
	),
)

export const sound = section("sound", {
	transcript: `
		Sound comes from the same timeline.
		While compiling, actions leave **cues**: at this time, play this sound, this **loud**, this many **semitones** up.
		With automatic sounds on, each action picks a sound by its **role**, and the feel picks the **palette**: pops and clicks when crisp, a koto, wind chimes and water drops when gentle.

		A **Bank** renders each built-in sound once, with a small synthesizer, and keeps it by name and pitch.
		To export, \`mix\` adds every cue into one long **stereo** buffer and gently **limits** the peaks: that becomes the soundtrack file.
		In the editor, a **player** plays the cues as the playhead passes them.
	`,

	code: {
		animation: soundCode,
		flow: [
			on("cues").focus.range("cueSig", "cueClose").cursor("SoundCue"),
			on("time", { after: "cues" }).cursor("pub t"),
			on("sound", { after: "cues" }).cursor("name"),
			on("loud").cursor("gain_db"),
			on("semitones").cursor("pitch"),
			on("role").focus.all().cursor.clear(),
			on("Bank").slots({ cueStruct: "hidden", mixFn: "shown" }).focus("get", "getElse").cursor("bank.get"),
			on("mix").focus.range("mixSig", "mixClose").cursor("mix"),
			on("stereo").focus("left", "right").cursor("out[2 * f]"),
			on("limits").focus("limit").cursor("soft_limit"),
			on("player").focus.all().cursor.clear(),
		],
	},

	component: soundDiagram.flow(
		[
			soundDiagram.on("cues").send("compile", "cues").focus("cues"),
			soundDiagram.on("role").note("compile", "Show: a pop"),
			soundDiagram.on("palette").note("compile", "gentle Show: a koto"),
			soundDiagram.on("Bank").show("bank").send("cues", "bank").note("compile", null),
			soundDiagram.on("mix").show("mix").send("bank", "mix"),
			soundDiagram.on("limits").note("mix", "soft limit"),
			soundDiagram.on("player").show("player").send("bank", "player").status("player", "active"),
		],
		{ hide: ["bank", "mix", "player"], legend: { active: "playing live" } },
	),

	files: [
		{ path: "src/engine/compile.rs", lines: [438, 494], note: "A sound for each role" },
		{ path: "src/audio/mod.rs", lines: [85, 103], note: "mix" },
		{ path: "src/audio/mod.rs", lines: [51, 64], note: "The bank: render once, keep" },
		{ path: "src/audio/synth.rs", lines: [44, 76], note: "The synthesizer" },
		{ path: "src/editor/mod.rs", lines: [826, 839], note: "Live sound in the editor" },
	],
})
