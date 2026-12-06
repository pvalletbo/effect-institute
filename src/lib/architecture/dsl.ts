/**
 * # Architecture diagram DSL
 *
 * Build a diagram from nodes, groups and edges, then drive it from the narration the same way
 * code is driven: `diagram.on("word")` starts a step when the narration reaches that word.
 *
 * @example
 * ```ts
 * const service = arch.diagram({
 *   before: arch.view(
 *     arch.row(
 *       arch.node("client", "Client", { kind: "client" }),
 *       arch.node("api", "API"),
 *       arch.node("db", "Postgres", { kind: "database" }),
 *     ),
 *     [arch.edge("client", "api"), arch.edge("api", "db")],
 *   ),
 * })
 *
 * section("overview", {
 *   transcript: `Requests reach the **API**, which reads from **Postgres**.`,
 *   component: service.flow([
 *     service.on("API").focus("api").send("client", "api"),
 *     service.on("Postgres").status("db", "active").send("api", "db"),
 *   ]),
 * })
 * ```
 *
 * IDs are type-checked: a step can only name elements that exist in one of the diagram's views.
 * The build also checks what the types can't (for example focusing an element that isn't in the
 * view shown at that step) and fails with a message naming the step.
 *
 * @module
 */

import type { AnimationSoundName } from "@/lib/animated-code/annotations"
import { on, type StepBuilder } from "@/lib/animated-code/flow"
import { turnLevels, turnView } from "./arrange"
import { findItem, frameReach, hiddenIds, layoutView } from "./layout"
import { METRICS } from "./metrics"
import {
	ARCHITECTURE_COMPONENT,
	type ArchArrangement,
	type ArchDiagramSpec,
	type ArchEdgeSpec,
	type ArchFrame,
	type ArchGroupSpec,
	type ArchItemSpec,
	type ArchitectureState,
	type ArchLegendItem,
	type ArchMove,
	type ArchNarrow,
	type ArchNodeKind,
	type ArchNodeSpec,
	type ArchStatus,
	type ArchViewSpec,
	archStatuses,
} from "./types"

// ============================================================================
// Type-level ID tracking
// ============================================================================

/** The element IDs inside an item */
export type IdsOf<T> =
	T extends ArchNodeSpec<infer Id>
		? Id
		: T extends { readonly __ids?: infer Ids }
			? Ids extends string
				? Ids
				: never
			: never

/** The framed group IDs inside an item: what things can move into */
export type GroupsOf<T> = T extends { readonly __groups?: infer Groups }
	? Groups extends string
		? Groups
		: never
	: never

type ViewIds<V> = { [K in keyof V]: IdsOf<V[K]> }[keyof V]
type ViewGroups<V> = { [K in keyof V]: GroupsOf<V[K]> }[keyof V]

// ============================================================================
// Elements
// ============================================================================

export interface NodeOptions {
	/** Second, smaller line under the label */
	readonly sublabel?: string
	/** Shape: service (default), client, database, queue, thread or task (a small pill) */
	readonly kind?: ArchNodeKind
	/** Stacked copies behind the node, to show there are many of it */
	readonly stack?: boolean
	/** Fixed width instead of fitting the label */
	readonly width?: number
}

function node<const Id extends string>(id: Id, label: string, options: NodeOptions = {}): ArchNodeSpec<Id> {
	return { type: "node", id, label, ...options }
}

export interface ArrangeOptions {
	/** Least space between children (default 34 in rows, 12 in columns). It grows to fit an arrow's label. */
	readonly gap?: number
	/**
	 * In a narrow container a row may turn into a column (and a column in a row that turns, into a row).
	 * `"keep"` keeps this one as written; its rows and columns inside may still turn.
	 */
	readonly narrow?: ArchNarrow
}

const isItem = (value: unknown): value is ArchItemSpec => typeof value === "object" && value !== null && "type" in value

function arrange(direction: "row" | "column", args: readonly unknown[]): ArchGroupSpec {
	const [first, ...rest] = args
	const options = first !== undefined && !isItem(first) ? (first as ArrangeOptions) : {}
	const children = (first !== undefined && !isItem(first) ? rest : args) as ArchItemSpec[]
	return {
		type: "group",
		id: `~${direction}`,
		direction,
		children,
		framed: false,
		...(options.gap !== undefined && { gap: options.gap }),
		...(options.narrow !== undefined && { narrow: options.narrow }),
	}
}

/** Children side by side, left to right. Draws nothing itself. */
function row<const C extends readonly ArchItemSpec[]>(
	...children: C
): ArchGroupSpec<IdsOf<C[number]>, GroupsOf<C[number]>>
function row<const C extends readonly ArchItemSpec[]>(
	options: ArrangeOptions,
	...children: C
): ArchGroupSpec<IdsOf<C[number]>, GroupsOf<C[number]>>
function row(...args: readonly unknown[]): ArchGroupSpec {
	return arrange("row", args)
}

/** Children stacked top to bottom. Draws nothing itself. */
function column<const C extends readonly ArchItemSpec[]>(
	...children: C
): ArchGroupSpec<IdsOf<C[number]>, GroupsOf<C[number]>>
function column<const C extends readonly ArchItemSpec[]>(
	options: ArrangeOptions,
	...children: C
): ArchGroupSpec<IdsOf<C[number]>, GroupsOf<C[number]>>
function column(...args: readonly unknown[]): ArchGroupSpec {
	return arrange("column", args)
}

/**
 * A labeled frame around `content`. Pass a `row(...)` or `column(...)` to set how its children
 * are arranged, or nothing for an empty frame that things can be moved into later.
 */
function group<const Id extends string, C extends ArchItemSpec = ArchGroupSpec<never, never>>(
	id: Id,
	label: string,
	content?: C,
): ArchGroupSpec<Id | IdsOf<C>, Id | GroupsOf<C>> {
	if (content === undefined) {
		return { type: "group", id, label, direction: "row", children: [], framed: true }
	}
	if (content.type === "group" && !content.framed) {
		const layout: ArchGroupSpec = content
		return {
			type: "group",
			id,
			label,
			direction: layout.direction,
			children: layout.children,
			framed: true,
			...(layout.gap !== undefined && { gap: layout.gap }),
			...(layout.narrow !== undefined && { narrow: layout.narrow }),
		}
	}
	return { type: "group", id, label, direction: "column", children: [content], framed: true }
}

export interface EdgeOptions {
	/** Short text at the middle of the edge */
	readonly label?: string
	readonly dashed?: boolean
}

/** An arrow from one node or group to another. Its ID is `"from->to"`. */
function edge<const From extends string, const To extends string>(
	from: From,
	to: To,
	options: EdgeOptions = {},
): ArchEdgeSpec<`${From}->${To}`> {
	return { id: `${from}->${to}`, from, to, ...options }
}

export interface ViewOptions {
	/**
	 * In a narrow container (a phone, a narrow side panel) rows may turn into columns so the text stays
	 * readable (`"auto"`, the default). `"keep"` always lays this view out as written.
	 */
	readonly narrow?: ArchNarrow
}

/** One arrangement of the diagram: a layout tree plus its edges */
function view<R extends ArchItemSpec, const E extends readonly ArchEdgeSpec[] = readonly []>(
	root: R,
	edges?: E,
	options: ViewOptions = {},
): ArchViewSpec<IdsOf<R> | E[number]["id"], GroupsOf<R>> {
	const rootGroup: ArchGroupSpec =
		root.type === "group"
			? root
			: { type: "group", id: "~column", direction: "column", children: [root], framed: false }
	const spec: ArchViewSpec = {
		root: rootGroup,
		edges: edges ?? [],
		...(options.narrow !== undefined && { narrow: options.narrow }),
	}
	validateView(spec)
	// The ID types are only a type-level record (never set at runtime)
	return spec as ArchViewSpec<IdsOf<R> | E[number]["id"], GroupsOf<R>>
}

function validateView(spec: ArchViewSpec): void {
	const ids = new Set<string>()
	const visit = (item: ArchItemSpec) => {
		if (item.type === "node" || item.framed) {
			if (ids.has(item.id)) throw new Error(`Architecture view: duplicate ID "${item.id}"`)
			ids.add(item.id)
		}
		if (item.type === "group") for (const child of item.children) visit(child)
	}
	visit(spec.root)
	const edgeIds = new Set<string>()
	for (const e of spec.edges) {
		for (const end of [e.from, e.to]) {
			if (!ids.has(end)) throw new Error(`Architecture view: edge "${e.id}" connects unknown element "${end}"`)
		}
		if (edgeIds.has(e.id) || ids.has(e.id)) throw new Error(`Architecture view: duplicate ID "${e.id}"`)
		edgeIds.add(e.id)
	}
}

/** Every element ID in a view (nodes, framed groups and edges) */
function viewIds(spec: ArchViewSpec): Set<string> {
	const ids = new Set<string>()
	const visit = (item: ArchItemSpec) => {
		if (item.type === "node" || item.framed) ids.add(item.id)
		if (item.type === "group") for (const child of item.children) visit(child)
	}
	visit(spec.root)
	for (const e of spec.edges) ids.add(e.id)
	return ids
}

// ============================================================================
// Steps
// ============================================================================

export type StatusInput = ArchStatus | "normal"

/** What `clear()` can reset */
export type ClearTarget = "status" | "notes" | "labels" | "moves"

type Op =
	| { readonly op: "view"; readonly view: string }
	| { readonly op: "show" | "hide" | "focus"; readonly ids: readonly string[] }
	| { readonly op: "status"; readonly ids: readonly string[]; readonly status: StatusInput }
	| { readonly op: "note" | "label"; readonly id: string; readonly text: string | null }
	| { readonly op: "move"; readonly id: string; readonly into: string | null }
	| { readonly op: "send"; readonly path: readonly string[] }
	| { readonly op: "clear"; readonly what: readonly ClearTarget[] }

export interface ArchOnOptions {
	/** Only trigger after this word has been spoken */
	readonly after?: string
	/** Which match of the word to trigger on (1-based) */
	readonly nth?: number
	/** Seconds after the word */
	readonly offset?: number
}

/**
 * One diagram step. Spotlights (`focus`) and packets (`send`) last for this step only;
 * everything else stays until a later step changes it.
 */
export interface ArchStep<View extends string, Id extends string, Group extends string = Id> {
	/** Switch to another view; shared elements move to their new place */
	view(name: View): ArchStep<View, Id, Group>
	/** Reveal hidden elements */
	show(...ids: Id[]): ArchStep<View, Id, Group>
	/** Hide elements (they keep their space, so nothing shifts) */
	hide(...ids: Id[]): ArchStep<View, Id, Group>
	/** Spotlight elements for this step; everything else dims. Focusing a group lights its contents. */
	focus(...ids: Id[]): ArchStep<View, Id, Group>
	/** Set a status; `"normal"` clears it */
	status(ids: Id | readonly Id[], status: StatusInput): ArchStep<View, Id, Group>
	status(statuses: Partial<Record<Id, StatusInput>>): ArchStep<View, Id, Group>
	/** Pin a small tag to an element; `null` removes it */
	note(id: Id, text: string | null): ArchStep<View, Id, Group>
	/** Replace an element's label; `null` restores it */
	label(id: Id, text: string | null): ArchStep<View, Id, Group>
	/** Move a node or group into a framed group; `null` puts it back */
	move(id: Id, into: Group | null): ArchStep<View, Id, Group>
	/** Send a packet along a path of elements for this step */
	send(...path: Id[]): ArchStep<View, Id, Group>
	/** Reset statuses and notes, or the listed kinds of change */
	clear(...what: ClearTarget[]): ArchStep<View, Id, Group>
	/** Name the step in `narrate steps` output (default: the word) */
	as(name: string): ArchStep<View, Id, Group>
	sound(name: AnimationSoundName): ArchStep<View, Id, Group>
}

interface StepData {
	readonly word: string
	readonly options: ArchOnOptions
	readonly ops: Op[]
	name?: string
	sound?: AnimationSoundName
}

const stepData = new WeakMap<object, StepData>()

function makeStep<View extends string, Id extends string, Group extends string>(
	word: string,
	options: ArchOnOptions,
): ArchStep<View, Id, Group> {
	const data: StepData = { word, options, ops: [] }
	const step: ArchStep<View, Id, Group> = {
		view: (name) => push({ op: "view", view: name }),
		show: (...ids) => push({ op: "show", ids }),
		hide: (...ids) => push({ op: "hide", ids }),
		focus: (...ids) => push({ op: "focus", ids }),
		status: (idsOrMap: Id | readonly Id[] | Partial<Record<Id, StatusInput>>, status?: StatusInput) => {
			if (typeof idsOrMap === "string" || Array.isArray(idsOrMap)) {
				const ids = typeof idsOrMap === "string" ? [idsOrMap] : (idsOrMap as readonly string[])
				return push({ op: "status", ids, status: status ?? "normal" })
			}
			for (const [id, value] of Object.entries(idsOrMap as Record<string, StatusInput>)) {
				data.ops.push({ op: "status", ids: [id], status: value })
			}
			return step
		},
		note: (id, text) => push({ op: "note", id, text }),
		label: (id, text) => push({ op: "label", id, text }),
		move: (id, into) => push({ op: "move", id, into }),
		send: (...path) => push({ op: "send", path }),
		clear: (...what) => push({ op: "clear", what: what.length > 0 ? what : ["status", "notes"] }),
		as: (name) => {
			data.name = name
			return step
		},
		sound: (name) => {
			data.sound = name
			return step
		},
	}
	const push = (op: Op) => {
		data.ops.push(op)
		return step
	}
	stepData.set(step, data)
	return step
}

/** The diagram's state before the first step */
export interface ArchStart<View extends string, Id extends string, Group extends string = Id> {
	/** Starting view (default: the first one) */
	readonly view?: View
	readonly hide?: readonly Id[]
	readonly status?: Partial<Record<Id, ArchStatus>>
	readonly notes?: Partial<Record<Id, string>>
	readonly labels?: Partial<Record<Id, string>>
	readonly moves?: Partial<Record<Id, Group>>
	/** What each status means in this diagram, e.g. `{ removed: "filtered out" }`; `false` draws no legend */
	readonly legend?: Partial<Record<ArchStatus, string>> | false
}

/** What `flow()` returns: a section's `component` */
export interface ArchitectureComponentFlow {
	readonly name: string
	readonly base: Record<string, unknown>
	readonly flow: readonly StepBuilder[]
}

export interface ArchDiagram<View extends string, Id extends string, Group extends string = Id> {
	readonly spec: ArchDiagramSpec
	/** A step that starts when the narration reaches `word` */
	on(word: string, options?: ArchOnOptions): ArchStep<View, Id, Group>
	/** The section's `component`: the diagram, its starting state and its steps, in narration order */
	flow(steps: readonly ArchStep<View, Id, Group>[], start?: ArchStart<View, Id, Group>): ArchitectureComponentFlow
}

/** A diagram with one or more named views. Pass a single view to use the name "main". */
function diagram<const V extends Readonly<Record<string, ArchViewSpec>>>(
	views: V,
): ArchDiagram<keyof V & string, ViewIds<V>, ViewGroups<V>>
function diagram<const S extends ArchViewSpec>(view: S): ArchDiagram<"main", IdsOf<S>, GroupsOf<S>>
function diagram(
	viewsOrView: ArchViewSpec | Readonly<Record<string, ArchViewSpec>>,
): ArchDiagram<string, string, string> {
	const views: Readonly<Record<string, ArchViewSpec>> =
		"root" in viewsOrView && "edges" in viewsOrView
			? { main: viewsOrView as ArchViewSpec }
			: (viewsOrView as Readonly<Record<string, ArchViewSpec>>)
	if (Object.keys(views).length === 0) throw new Error("Architecture diagram needs at least one view")
	const spec: ArchDiagramSpec = { views }
	return {
		spec,
		on: (word, options = {}) => makeStep(word, options),
		flow: (steps, start = {}) => buildFlow(spec, steps, start),
	}
}

// ============================================================================
// Resolving steps into frames
// ============================================================================

const emptyFrame = (view: string): ArchFrame => ({
	view,
	hidden: [],
	focus: [],
	status: {},
	notes: {},
	labels: {},
	moves: [],
	packets: [],
})

function without<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
	const { [key]: _removed, ...rest } = record
	return rest
}

/** Moving an element again puts it last in line, even in the group it's already in */
function moved(moves: readonly ArchMove[], id: string, into: string | null): readonly ArchMove[] {
	const rest = moves.filter((m) => m.id !== id)
	return into === null ? rest : [...rest, { id, into }]
}

class StepError extends Error {}

/**
 * One frame per step, plus the starting frame first. Each step starts from the previous frame
 * with the spotlight and packets cleared, then applies its changes in the order they were written.
 */
export function resolveFrames(
	spec: ArchDiagramSpec,
	steps: readonly { readonly word: string; readonly ops: readonly Op[] }[],
	start: ArchStart<string, string> = {},
): ArchFrame[] {
	const viewNames = Object.keys(spec.views)
	const idsByView = new Map(viewNames.map((name) => [name, viewIds(spec.views[name])]))
	const allIds = new Set([...idsByView.values()].flatMap((ids) => [...ids]))
	const groupIds = new Set<string>()
	for (const view of Object.values(spec.views)) {
		const visit = (item: ArchItemSpec) => {
			if (item.type === "group") {
				if (item.framed) groupIds.add(item.id)
				for (const child of item.children) visit(child)
			}
		}
		visit(view.root)
	}

	const known = (id: string, where: string) => {
		if (!allIds.has(id)) throw new StepError(`${where}: unknown element "${id}"`)
	}
	const knownView = (name: string, where: string) => {
		if (!spec.views[name]) throw new StepError(`${where}: unknown view "${name}" (views: ${viewNames.join(", ")})`)
	}

	const startView = start.view ?? viewNames[0]
	knownView(startView, "start")
	for (const id of [
		...(start.hide ?? []),
		...Object.keys(start.status ?? {}),
		...Object.keys(start.notes ?? {}),
		...Object.keys(start.labels ?? {}),
		...Object.keys(start.moves ?? {}),
	]) {
		known(id, "start")
	}
	for (const [id, status] of Object.entries(start.status ?? {})) {
		if (!archStatuses.includes(status as ArchStatus))
			throw new StepError(`start: unknown status "${status}" for "${id}"`)
	}
	for (const [id, into] of Object.entries(start.moves ?? {})) {
		if (!groupIds.has(into as string))
			throw new StepError(`start: can't move "${id}" into "${into}", which isn't a group`)
	}

	const first: ArchFrame = {
		...emptyFrame(startView),
		hidden: [...new Set(start.hide ?? [])],
		status: { ...(start.status as Record<string, ArchStatus>) },
		notes: { ...(start.notes as Record<string, string>) },
		labels: { ...(start.labels as Record<string, string>) },
		moves: Object.entries(start.moves ?? {}).map(([id, into]) => ({ id, into: into as string })),
	}

	const frames: ArchFrame[] = [first]
	let previous = first
	steps.forEach((step, index) => {
		const where = `step ${index + 1} ("${step.word}")`
		let frame: ArchFrame = { ...previous, focus: [], packets: [] }
		for (const op of step.ops) {
			switch (op.op) {
				case "view":
					knownView(op.view, where)
					frame = { ...frame, view: op.view }
					break
				case "show":
					for (const id of op.ids) known(id, where)
					frame = { ...frame, hidden: frame.hidden.filter((id) => !op.ids.includes(id)) }
					break
				case "hide":
					for (const id of op.ids) known(id, where)
					frame = { ...frame, hidden: [...new Set([...frame.hidden, ...op.ids])] }
					break
				case "focus":
					frame = { ...frame, focus: [...new Set([...frame.focus, ...op.ids])] }
					break
				case "status": {
					if (op.status !== "normal" && !archStatuses.includes(op.status)) {
						throw new StepError(`${where}: unknown status "${op.status}"`)
					}
					let status = frame.status
					for (const id of op.ids) {
						known(id, where)
						status = op.status === "normal" ? without(status, id) : { ...status, [id]: op.status }
					}
					frame = { ...frame, status }
					break
				}
				case "note":
					known(op.id, where)
					frame = {
						...frame,
						notes: op.text === null ? without(frame.notes, op.id) : { ...frame.notes, [op.id]: op.text },
					}
					break
				case "label":
					known(op.id, where)
					frame = {
						...frame,
						labels: op.text === null ? without(frame.labels, op.id) : { ...frame.labels, [op.id]: op.text },
					}
					break
				case "move":
					known(op.id, where)
					if (op.into !== null && !groupIds.has(op.into)) {
						throw new StepError(`${where}: can't move "${op.id}" into "${op.into}", which isn't a group`)
					}
					frame = {
						...frame,
						moves: moved(frame.moves, op.id, op.into),
					}
					break
				case "send":
					if (op.path.length < 2) throw new StepError(`${where}: send() needs at least two elements`)
					frame = { ...frame, packets: [...frame.packets, { path: op.path }] }
					break
				case "clear":
					frame = {
						...frame,
						...(op.what.includes("status") && { status: {} }),
						...(op.what.includes("notes") && { notes: {} }),
						...(op.what.includes("labels") && { labels: {} }),
						...(op.what.includes("moves") && { moves: [] }),
					}
					break
			}
		}

		// Spotlights and packets only make sense for what this step's view shows
		const inView = idsByView.get(frame.view) as Set<string>
		for (const id of frame.focus) {
			if (!inView.has(id)) throw new StepError(`${where}: can't focus "${id}", which isn't in view "${frame.view}"`)
		}
		const layout = layoutView(spec.views[frame.view], { moves: frame.moves, labels: frame.labels })
		const hidden = hiddenIds(layout, frame.hidden)
		for (const id of frame.focus) {
			if (hidden.has(id)) throw new StepError(`${where}: can't focus "${id}", which is hidden`)
		}
		for (const packet of frame.packets) {
			for (const id of packet.path) {
				if (!layout.byId.has(id)) {
					throw new StepError(
						`${where}: can't send through "${id}", which isn't a node or group in view "${frame.view}"`,
					)
				}
				if (hidden.has(id)) {
					throw new StepError(`${where}: can't send through "${id}", which is hidden`)
				}
			}
		}
		for (const { id, into } of frame.moves) {
			const view = spec.views[frame.view]
			if (!findItem(view.root, id)) continue
			const target = findItem(view.root, into)
			if (!target) {
				throw new StepError(`${where}: "${id}" is moved into "${into}", which isn't in view "${frame.view}"`)
			}
			if (target.type === "node") {
				throw new StepError(
					`${where}: "${id}" is moved into "${into}", which is a node in view "${frame.view}", not a group`,
				)
			}
		}

		frames.push(frame)
		previous = frame
	})
	return frames
}

/** An SVG viewBox, centered on the origin, that fits every frame when it is centered there too */
export function framesViewBox(spec: ArchDiagramSpec, frames: readonly ArchFrame[]): [number, number, number, number] {
	const reach = frames.map((frame) => frameReach(spec.views[frame.view], frame))
	const x = Math.ceil(Math.max(...reach.map((r) => r.x)))
	const y = Math.ceil(Math.max(...reach.map((r) => r.y)))
	return [-x, -y, 2 * x, 2 * y]
}

/**
 * Every level the flow can be laid out at in a narrow container (see `arrange.ts`), each with the
 * viewBox that fits all its frames. Level 0, the layout as written, comes first.
 */
export function flowArrangements(
	spec: ArchDiagramSpec,
	frames: readonly ArchFrame[],
	viewBox: ArchArrangement["viewBox"] = framesViewBox(spec, frames),
): ArchArrangement[] {
	const used = [...new Set(frames.map((frame) => frame.view))]
	const levels = Math.max(0, ...used.map((name) => turnLevels(spec.views[name])))
	const result: ArchArrangement[] = [{ level: 0, viewBox }]
	for (let level = 1; level <= levels; level++) {
		const views = Object.fromEntries(used.map((name) => [name, turnView(spec.views[name], level)]))
		result.push({ level, viewBox: framesViewBox({ views }, frames) })
	}
	return result
}

/** The space a diagram gets beside the narration on a 1440 × 900 screen */
const SCREEN = { width: 728, height: 396 }
const SMALLEST_READABLE = 10

/** What to tell the author when a diagram is so large that its text is too small to read */
export function sizeNotice({ viewBox: [, , w, h] }: Pick<ArchitectureState, "viewBox">): string | undefined {
	const text = METRICS.groupLabelSize * Math.min(SCREEN.width / w, SCREEN.height / h)
	if (text >= SMALLEST_READABLE) return undefined
	return (
		`Diagram is ${w} × ${h} units, so its smallest text is about ${Math.round(text)}px on a 1440 × 900 screen. ` +
		"Stack rows into columns, shorten labels, or split it into views."
	)
}

const statusMeaning: Record<ArchStatus, string> = {
	active: "running",
	waiting: "waiting",
	blocked: "blocked",
	error: "failed",
	success: "done",
	added: "added",
	removed: "removed",
}

/** The statuses any frame uses, with their meaning */
function legendOf(frames: readonly ArchFrame[], wording: ArchStart<string, string>["legend"]): ArchLegendItem[] {
	if (wording === false) return []
	const used = new Set(frames.flatMap((frame) => Object.values(frame.status)))
	return archStatuses
		.filter((status) => used.has(status))
		.map((status) => ({ status, label: wording?.[status] ?? statusMeaning[status] }))
}

function buildFlow(
	spec: ArchDiagramSpec,
	steps: readonly ArchStep<string, string>[],
	start: ArchStart<string, string>,
): ArchitectureComponentFlow {
	const data = steps.map((step) => {
		const found = stepData.get(step)
		if (!found) throw new Error("Architecture flow: steps must come from this diagram's on()")
		return found
	})

	let frames: ArchFrame[]
	try {
		frames = resolveFrames(spec, data, start)
	} catch (error) {
		if (error instanceof StepError) throw new Error(`Architecture diagram ${error.message}`)
		throw error
	}

	const viewBox = framesViewBox(spec, frames)
	const base: ArchitectureState = {
		diagram: spec,
		frame: frames[0],
		viewBox,
		arrangements: flowArrangements(spec, frames, viewBox),
		legend: legendOf(frames, start.legend),
	}
	return {
		name: ARCHITECTURE_COMPONENT,
		base: { ...base },
		flow: data.map((step, index) => {
			let builder = on(step.word, step.options)
			if (step.name) builder = builder.as(step.name)
			builder = builder.state({ frame: frames[index + 1] })
			if (step.sound) builder = builder.sound(step.sound)
			return builder
		}),
	}
}

/** Build architecture diagrams for narrated sections */
export const arch = { node, group, row, column, edge, view, diagram } as const
