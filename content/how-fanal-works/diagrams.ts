import { arch } from "@/lib/content"

// Fanal, the Rune editor for explainer animations, from its scene file to the screen and speakers.
// Elements shared by two views keep their ID, so switching views morphs them: the `engine` node
// of the overview opens into the engine's frame in the close-up.

const file = arch.node("file", "scene.ron", { kind: "database", sublabel: "elements, steps" })
const doc = arch.node("doc", "doc", { sublabel: "a Scene" })
const render = arch.node("render", "render", { sublabel: "Rune elements" })

/** The six modules, from the file to the window and the video */
const overview = arch.view(
	arch.row(
		file,
		doc,
		arch.column(
			{ gap: 28 },
			arch.node("engine", "engine", { sublabel: "tracks, frames" }),
			arch.node("audio", "audio", { sublabel: "soundtrack" }),
		),
		render,
		arch.column(
			{ gap: 28 },
			arch.node("editor", "editor", { kind: "client", sublabel: "window" }),
			arch.node("video", "video", { sublabel: "PNG + WAV" }),
		),
	),
	[
		arch.edge("file", "doc"),
		arch.edge("doc", "engine"),
		arch.edge("engine", "render", { label: "Frame" }),
		arch.edge("engine", "audio", { label: "cues", dashed: true }),
		arch.edge("render", "editor"),
		arch.edge("render", "video"),
		arch.edge("audio", "video", { dashed: true }),
	],
)

/** Close-up of the engine: step times, keys on tracks, a frame at any moment */
const engine = arch.view(
	arch.row(
		doc,
		arch.group(
			"engine",
			"engine",
			arch.row(
				arch.column(
					{ gap: 28 },
					arch.node("timeline", "Timeline", { sublabel: "step times" }),
					arch.node("feel", "Feel", { sublabel: "crisp, gentle" }),
				),
				arch.node("compile", "compile", { sublabel: "keys on tracks" }),
				arch.node("sample", "sample", { sublabel: "Frame at t" }),
			),
		),
		render,
	),
	[
		arch.edge("doc", "timeline"),
		arch.edge("feel", "timeline", { dashed: true }),
		arch.edge("timeline", "compile"),
		arch.edge("compile", "sample", { label: "tracks" }),
		arch.edge("feel", "sample", { dashed: true }),
		arch.edge("sample", "render"),
	],
)

export const pipeline = arch.diagram({ overview, engine })

/** The small scene of the scene-file section, as it plays */
export const scene = arch.diagram(
	arch.view(
		arch.row(
			{ gap: 140 },
			arch.node("client", "Client", { kind: "client" }),
			arch.node("api", "API", { sublabel: "shown by step 1" }),
		),
		[arch.edge("client", "api")],
	),
)

const action = <const Id extends string>(id: Id, label: string) => arch.node(id, label, { kind: "task" })

/** Three steps laid end to end */
export const steps = arch.diagram(
	arch.view(
		arch.row(
			{ narrow: "keep", gap: 60 },
			arch.group("s1", "step 1", arch.column(action("show", "Show"))),
			arch.group("s2", "step 2", arch.column(action("send", "Send"), action("status", "Status"))),
			arch.group("s3", "step 3", arch.column(action("move", "Move"))),
		),
		[arch.edge("s1", "s2", { label: "then" }), arch.edge("s2", "s3", { label: "then" })],
	),
)

/** One track, read by everything that needs a moment */
export const track = arch.diagram(
	arch.view(
		arch.row(
			arch.column(
				{ gap: 12 },
				arch.node("scrub", "scrubbing", { kind: "client" }),
				arch.node("play", "playing", { kind: "client" }),
				arch.node("export", "exporting", { kind: "client" }),
			),
			arch.node("at", "sample(t)", { sublabel: "replays the keys" }),
			arch.group(
				"keys",
				"track: x of a box",
				arch.column(
					{ gap: 8 },
					action("k0", "starts at 960"),
					action("k1", "at 0.6 s: to 1500"),
					action("k2", "at 1.0 s: to 300"),
				),
			),
		),
		[
			arch.edge("scrub", "at"),
			arch.edge("play", "at"),
			arch.edge("export", "at"),
			arch.edge("at", "keys", { label: "up to t" }),
		],
	),
)

/** From a frame to pixels */
export const output = arch.diagram(
	arch.view(
		arch.row(
			arch.node("frame", "Frame", { sublabel: "from sample" }),
			arch.node("stage", "stage", { sublabel: "one El tree" }),
			arch.node("rune", "Rune", { sublabel: "layout, GPU" }),
			arch.column(
				{ gap: 28 },
				arch.node("window", "editor", { kind: "client", sublabel: "window" }),
				arch.node("png", "PNG frames", { sublabel: "for a video" }),
			),
		),
		[
			arch.edge("frame", "stage"),
			arch.edge("stage", "rune", { label: "El" }),
			arch.edge("rune", "window"),
			arch.edge("rune", "png"),
		],
	),
)

/** From actions to the soundtrack and the speakers */
export const sound = arch.diagram(
	arch.view(
		arch.row(
			arch.node("compile", "compile", { sublabel: "actions" }),
			arch.node("cues", "cues", { kind: "queue", sublabel: "time, name, pitch" }),
			arch.node("bank", "Bank", { sublabel: "synth, WAV files" }),
			arch.column(
				{ gap: 28 },
				arch.node("mix", "mix", { sublabel: "soundtrack.wav" }),
				arch.node("player", "Player", { kind: "client", sublabel: "in the editor" }),
			),
		),
		[
			arch.edge("compile", "cues"),
			arch.edge("cues", "bank", { label: "by name" }),
			arch.edge("bank", "mix"),
			arch.edge("bank", "player"),
		],
	),
)

/** The editor: an edit, a fresh compile, a frame at the playhead */
export const editing = arch.diagram(
	arch.view(
		arch.row(
			arch.node("you", "you", { kind: "client" }),
			arch.group(
				"app",
				"editor",
				arch.column(
					{ gap: 16 },
					arch.node("change", "change", { sublabel: "undo, touch" }),
					arch.node("doc", "Scene"),
					arch.node("compiled", "compiled", { sublabel: "cached" }),
					arch.node("view", "view", { sublabel: "frame at the playhead" }),
				),
			),
			arch.node("ron", "scene.ron", { kind: "database" }),
		),
		[
			arch.edge("you", "change", { label: "edit" }),
			arch.edge("change", "doc"),
			arch.edge("doc", "compiled"),
			arch.edge("compiled", "view"),
			arch.edge("doc", "ron", { label: "save" }),
		],
	),
)
