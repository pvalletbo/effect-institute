import { line, on, section, slot, stack } from "@/lib/content"
import { steps } from "./diagrams"

/** fanal's src/engine/timeline.rs, trimmed: one action, a packet's trip, then a whole step */
const timelineCode = stack(
	slot("actionFn", {
		shown: stack(
			line("adSig", "fn action_duration(a: &Action, f: &Feel) -> f32 {"),
			line("use", "    use Action::*;"),
			line("many", "    let many = |n| (n - 1) as f32 * f.stagger;"),
			line("match", "    match a {"),
			line("adShow", "        Show(ids) => f.show + many(ids.len()),"),
			line("adSend", "        Send(s) => send_duration(s.path.len(), f),"),
			line("adMove", "        Move(..) => f.mv,"),
			line("adRest", "        // ...and one arm for every other action"),
			line("matchClose", "    }"),
			line("adClose", "}"),
		),
	}),
	slot.optional(
		"sendFn",
		stack(
			line("sendSig", "fn send_duration(stops: usize, f: &Feel) -> f32 {"),
			line("hops", "    let hops = (stops.max(2) - 1) as f32;"),
			line("sendBody", "    f.gather + hops * f.hop + f.land"),
			line("sendClose", "}"),
		),
	),
	slot.optional(
		"stepFn",
		stack(
			line("stepSig", "fn step_duration(step: &Step, f: &Feel) -> f64 {"),
			line("actions", "    let actions = step.actions.iter()"),
			line("actionsMap", "        .map(|a| action_duration(a, f))"),
			line("actionsMax", "        .fold(0.0, f32::max) as f64;"),
			line("words", "    let words = step.say.split_whitespace().count();"),
			line("reading", "    let reading = words as f64 / f.read_wps + 0.4;"),
			line("total", "    (actions + f.hold).max(reading).max(f.min_step)"),
			line("stepClose", "}"),
		),
	),
)

export const timeline = section("timeline", {
	transcript: `
		Before anything moves, the engine lays the steps out in **time**.
		Every action knows how long it takes to play out, and the numbers come from the scene's feel.
		A **Show** takes the feel's show time, plus a little stagger for each extra element.
		A **Send** takes a moment to gather, one hop per arrow, and a landing.

		A step lasts as long as its **slowest** action plus a short **hold**, or as long as its caption takes to **read**, whichever is longer.
		Laid end to end, the steps get their **start** times.
		The **gentle** feel uses longer numbers, so the same scene breathes more.
	`,

	code: {
		animation: timelineCode,
		flow: [
			on("action").focus.range("adSig", "adClose").cursor("action_duration"),
			on("Show").focus("adShow", "many").cursor("f.show"),
			on("Send").focus("adSend").cursor("send_duration"),
			on("gather").slots({ actionFn: "hidden", sendFn: "shown" }).focus("sendBody").cursor("f.gather"),
			on("hop").focus("hops", "sendBody").cursor("hops * f.hop"),
			on("landing").focus("sendBody").cursor("f.land"),
			on("slowest").slots({ sendFn: "hidden", stepFn: "shown" }).focus.range("stepSig", "stepClose").cursor("f32::max"),
			on("hold").focus("total").cursor("f.hold"),
			on("read").focus("words", "reading", "total").cursor("f.read_wps"),
			// A phrase: a step on the bare word "start" means the section start, time 0
			on("start times").focus.all().cursor.clear(),
		],
	},

	component: steps.flow(
		[
			steps.on("time").focus("s1", "s2", "s3"),
			steps.on("Show").focus("show").note("show", "0.5 s"),
			steps.on("Send").focus("send").note("send", "0.3 + 0.75 + 0.5 s"),
			steps.on("slowest").focus("s2").note("send", "1.55 s, the slowest"),
			steps.on("hold").note("s2", "+ 0.55 s hold"),
			steps.on("read").note("s2", "or its caption, read aloud"),
			steps
				.on("start times")
				.clear()
				.label("s1", "step 1 · at 0.6 s")
				.label("s2", "step 2 · at 1.65 s")
				.label("s3", "step 3 · at 3.75 s"),
			steps
				.on("gentle")
				.label("s1", "step 1 · at 0.9 s")
				.label("s2", "step 2 · at 2.75 s")
				.label("s3", "step 3 · at 6.15 s"),
		],
		{ legend: false },
	),

	files: [
		{ path: "src/engine/timeline.rs", lines: [26, 36], note: "Steps laid end to end" },
		{ path: "src/engine/timeline.rs", lines: [61, 69], note: "How long a step lasts" },
		{ path: "src/engine/timeline.rs", lines: [72, 96], note: "How long each action takes" },
		{ path: "src/engine/feel.rs", lines: [88, 169], note: "The crisp and gentle numbers" },
	],
})
