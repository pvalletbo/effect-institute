/**
 * Layout for architecture diagrams: a small flexbox-like engine.
 *
 * Pure and deterministic, so the course build (which computes the viewBox of every frame)
 * and the browser (which draws them) always agree. Edges are routed in `routing.ts`, and labels and
 * notes are placed in `placement.ts`.
 *
 * @module
 */

import {
	type Box,
	centerX,
	centerY,
	inflate,
	type Point,
	type Route,
	reverseRoute,
	routeBounds,
	unionBox,
} from "./geometry"
import { edgeLabelWidth, METRICS, textWidth } from "./metrics"
import { groupLabelBox, placeEdgeLabels, placeNotes } from "./placement"
import { type RoutingElement, routeBetween, routeEdges } from "./routing"
import type {
	ArchEdgeSpec,
	ArchFrame,
	ArchGroupSpec,
	ArchItemSpec,
	ArchMove,
	ArchNodeKind,
	ArchNodeSpec,
	ArchPacket,
	ArchViewSpec,
} from "./types"

export interface LaidOutNode {
	readonly type: "node"
	readonly id: string
	readonly kind: ArchNodeKind
	readonly label: string
	readonly sublabel: string | undefined
	readonly stack: boolean
	/** Space the node occupies, including stacked copies */
	readonly box: Box
	/** The node's own outline (box minus stacked copies) */
	readonly shape: Box
	/** Framed ancestors, nearest first */
	readonly parents: readonly string[]
}

export interface LaidOutGroup {
	readonly type: "group"
	readonly id: string
	readonly label: string | undefined
	readonly box: Box
	/** Framed ancestors, nearest first */
	readonly parents: readonly string[]
}

export interface LaidOutEdge {
	readonly id: string
	readonly from: string
	readonly to: string
	readonly label: string | undefined
	readonly dashed: boolean
	readonly route: Route
}

export interface ViewLayout {
	readonly nodes: readonly LaidOutNode[]
	/** Outermost first, so drawing in order puts children on top */
	readonly groups: readonly LaidOutGroup[]
	readonly edges: readonly LaidOutEdge[]
	readonly byId: ReadonlyMap<string, LaidOutNode | LaidOutGroup>
	/** Where each labeled edge's label goes, by edge ID */
	readonly edgeLabels: ReadonlyMap<string, Box>
	/** Everything drawn except notes, plus a margin */
	readonly bounds: Box
}

export interface LayoutOptions {
	/** Nodes and groups moved into other framed groups, in order (each is appended last) */
	readonly moves?: readonly ArchMove[]
	/** Label overrides by ID */
	readonly labels?: Readonly<Record<string, string>>
}

// ============================================================================
// Tree edits
// ============================================================================

/** The tree with moved items detached from their parent and appended to their target group */
export function applyMoves(root: ArchGroupSpec, moves: readonly ArchMove[]): ArchGroupSpec {
	let tree = root
	for (const { id, into } of moves) {
		const item = findItem(tree, id)
		const target = findItem(tree, into)
		if (!item || !target || target.type !== "group" || item === target) continue
		if (item.type === "group" && findItem(item, into)) continue // would move a group into itself
		tree = appendTo(removeItem(tree, id), into, item)
	}
	return tree
}

export function findItem(item: ArchItemSpec, id: string): ArchItemSpec | undefined {
	if (item.id === id && (item.type === "node" || item.framed)) return item
	if (item.type === "group") {
		for (const child of item.children) {
			const found = findItem(child, id)
			if (found) return found
		}
	}
	return undefined
}

function removeItem(group: ArchGroupSpec, id: string): ArchGroupSpec {
	return {
		...group,
		children: group.children
			.filter((child) => !(child.id === id && (child.type === "node" || child.framed)))
			.map((child) => (child.type === "group" ? removeItem(child, id) : child)),
	}
}

function appendTo(group: ArchGroupSpec, targetId: string, item: ArchItemSpec): ArchGroupSpec {
	if (group.framed && group.id === targetId) return { ...group, children: [...group.children, item] }
	return {
		...group,
		children: group.children.map((child) => (child.type === "group" ? appendTo(child, targetId, item) : child)),
	}
}

/**
 * IDs that are a node in one view and a framed group in another. Switching between those views opens
 * the node into the group (its box grows into the frame) or closes the group back into the node.
 */
export function morphingIds(views: Readonly<Record<string, ArchViewSpec>>): ReadonlySet<string> {
	const nodes = new Set<string>()
	const groups = new Set<string>()
	const visit = (item: ArchItemSpec) => {
		if (item.type === "node") nodes.add(item.id)
		else {
			if (item.framed) groups.add(item.id)
			for (const child of item.children) visit(child)
		}
	}
	for (const view of Object.values(views)) visit(view.root)
	return new Set([...nodes].filter((id) => groups.has(id)))
}

// ============================================================================
// Measuring and placing
// ============================================================================

interface Size {
	readonly w: number
	readonly h: number
}

function nodeSize(node: ArchNodeSpec, label: string): Size {
	const kind = node.kind ?? "service"
	const extra = node.stack ? 2 * METRICS.stackOffset : 0
	if (kind === "task") {
		const w =
			node.width ?? Math.max(METRICS.taskMinWidth, textWidth(label, METRICS.taskLabelSize) + 2 * METRICS.taskPadX)
		return { w: w + extra, h: METRICS.taskHeight + extra }
	}
	const labelW = textWidth(label, METRICS.labelSize)
	const sublabelW = node.sublabel ? textWidth(node.sublabel, METRICS.sublabelSize) : 0
	const slots = kind === "queue" ? METRICS.queueSlots : 0
	const w = node.width ?? Math.max(METRICS.nodeMinWidth, Math.max(labelW, sublabelW) + 2 * METRICS.nodePadX + slots)
	const h =
		(node.sublabel ? METRICS.nodeHeightWithSublabel : METRICS.nodeHeight) +
		(kind === "database" ? METRICS.databaseCap : 0)
	return { w: w + extra, h: h + extra }
}

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0)

/** Sizes of a tree's items. Gaps grow where an edge between two neighbors needs room for its label. */
class Measurer {
	private readonly sizes = new Map<ArchItemSpec, Size>()
	private readonly gaps = new Map<ArchGroupSpec, readonly number[]>()
	private readonly ids = new Map<ArchItemSpec, ReadonlySet<string>>()

	constructor(
		private readonly edges: readonly ArchEdgeSpec[],
		private readonly labels: Readonly<Record<string, string>>,
	) {}

	label(item: ArchItemSpec | ArchEdgeSpec): string | undefined {
		return this.labels[item.id] ?? item.label
	}

	size(item: ArchItemSpec): Size {
		const cached = this.sizes.get(item)
		if (cached) return cached
		const size = item.type === "node" ? nodeSize(item, this.label(item) ?? "") : this.groupSize(item)
		this.sizes.set(item, size)
		return size
	}

	/** Size of a group's children and the gaps between them */
	content(group: ArchGroupSpec): Size {
		if (group.children.length === 0) {
			return group.framed ? { w: METRICS.emptyGroupWidth, h: METRICS.emptyGroupHeight } : { w: 0, h: 0 }
		}
		const sizes = group.children.map((child) => this.size(child))
		const gaps = sum(this.gapsOf(group))
		return group.direction === "row"
			? { w: sum(sizes.map((s) => s.w)) + gaps, h: Math.max(...sizes.map((s) => s.h)) }
			: { w: Math.max(...sizes.map((s) => s.w)), h: sum(sizes.map((s) => s.h)) + gaps }
	}

	/** The space after each child but the last */
	gapsOf(group: ArchGroupSpec): readonly number[] {
		const cached = this.gaps.get(group)
		if (cached) return cached
		const base = group.gap ?? (group.direction === "row" ? METRICS.rowGap : METRICS.columnGap)
		const gaps = group.children
			.slice(1)
			.map((child, i) => Math.max(base, this.roomBetween(group.children[i], child, group.direction)))
		this.gaps.set(group, gaps)
		return gaps
	}

	private roomBetween(a: ArchItemSpec, b: ArchItemSpec, direction: ArchGroupSpec["direction"]): number {
		const inA = this.idsIn(a)
		const inB = this.idsIn(b)
		const between = this.edges.filter((e) => (inA.has(e.from) && inB.has(e.to)) || (inB.has(e.from) && inA.has(e.to)))
		const labels = between.flatMap((e) => this.label(e) ?? [])
		if (direction === "row") {
			return labels.length === 0 ? 0 : Math.max(...labels.map(edgeLabelWidth)) + 2 * METRICS.edgeLabelClearance
		}
		if (between.length === 0) return 0
		return labels.length === 0 ? METRICS.verticalEdgeGap : METRICS.edgeLabelHeight + 2 * METRICS.edgeLabelClearance
	}

	private idsIn(item: ArchItemSpec): ReadonlySet<string> {
		const cached = this.ids.get(item)
		if (cached) return cached
		const ids = new Set<string>()
		if (item.type === "node" || item.framed) ids.add(item.id)
		if (item.type === "group") for (const child of item.children) for (const id of this.idsIn(child)) ids.add(id)
		this.ids.set(item, ids)
		return ids
	}

	private groupSize(group: ArchGroupSpec): Size {
		const content = this.content(group)
		if (!group.framed) return content
		const label = this.label(group)
		const band = label ? METRICS.groupLabelBand : 0
		const labelW = label ? textWidth(label, METRICS.groupLabelSize, METRICS.groupLabelTracking) : 0
		return { w: Math.max(content.w, labelW) + 2 * METRICS.groupPad, h: content.h + 2 * METRICS.groupPad + band }
	}
}

/** Lay out one view of a diagram */
export function layoutView(view: ArchViewSpec, options: LayoutOptions = {}): ViewLayout {
	const root = applyMoves(view.root, options.moves ?? [])
	const measurer = new Measurer(view.edges, options.labels ?? {})
	const nodes: LaidOutNode[] = []
	const groups: LaidOutGroup[] = []

	const place = (item: ArchItemSpec, x: number, y: number, parents: readonly string[]) => {
		const size = measurer.size(item)
		const box: Box = { x, y, w: size.w, h: size.h }

		if (item.type === "node") {
			const offset = item.stack ? 2 * METRICS.stackOffset : 0
			nodes.push({
				type: "node",
				id: item.id,
				kind: item.kind ?? "service",
				label: measurer.label(item) ?? "",
				sublabel: item.sublabel,
				stack: item.stack === true,
				box,
				shape: { x, y: y + offset, w: size.w - offset, h: size.h - offset },
				parents,
			})
			return
		}

		let inner: Box = box
		let childParents = parents
		if (item.framed) {
			const label = measurer.label(item)
			const band = label ? METRICS.groupLabelBand : 0
			groups.push({ type: "group", id: item.id, label, box, parents })
			inner = {
				x: x + METRICS.groupPad,
				y: y + METRICS.groupPad + band,
				w: size.w - 2 * METRICS.groupPad,
				h: size.h - 2 * METRICS.groupPad - band,
			}
			childParents = [item.id, ...parents]
		}

		const content = measurer.content(item)
		const gaps = measurer.gapsOf(item)
		let cursorX = inner.x + (inner.w - content.w) / 2
		let cursorY = inner.y + (inner.h - content.h) / 2
		item.children.forEach((child, i) => {
			const childSize = measurer.size(child)
			const gap = gaps[i] ?? 0
			if (item.direction === "row") {
				place(child, cursorX, cursorY + (content.h - childSize.h) / 2, childParents)
				cursorX += childSize.w + gap
			} else {
				place(child, cursorX + (content.w - childSize.w) / 2, cursorY, childParents)
				cursorY += childSize.h + gap
			}
		})
	}

	place(root, 0, 0, [])

	const byId = new Map<string, LaidOutNode | LaidOutGroup>()
	for (const group of groups) byId.set(group.id, group)
	for (const node of nodes) byId.set(node.id, node)

	const routes = routeEdges(view.edges, routingElements(byId))
	const edges = view.edges.flatMap((edge): LaidOutEdge[] => {
		const route = routes.get(edge.id)
		if (!route) return []
		const { id, from, to } = edge
		return [{ id, from, to, label: measurer.label(edge), dashed: edge.dashed === true, route }]
	})

	const edgeLabels = placeEdgeLabels({ nodes, groups, edges, byId })
	const drawn = [
		...nodes.map((n) => n.box),
		...groups.map((g) => g.box),
		...edges.map((e) => routeBounds(e.route)),
		...edgeLabels.values(),
	]
	const bounds = drawn.length > 0 ? inflate(unionBox(drawn), METRICS.margin) : { x: 0, y: 0, w: 0, h: 0 }
	return { nodes, groups, edges, byId, edgeLabels, bounds }
}

/** The rectangle edges attach to */
export const outline = (element: LaidOutNode | LaidOutGroup): Box =>
	element.type === "node" ? element.shape : element.box

const routingElements = (byId: ViewLayout["byId"]): ReadonlyMap<string, RoutingElement> =>
	new Map(
		[...byId.values()].map((element) => [
			element.id,
			{
				id: element.id,
				type: element.type,
				outline: outline(element),
				parents: element.parents,
				labelBox: element.type === "group" ? groupLabelBox(element.label, element.box) : undefined,
			},
		]),
	)

// ============================================================================
// Frames
// ============================================================================

/** What's visible in a frame, without notes: the part a diagram is centered on */
export function visibleBox(layout: ViewLayout, hidden: ReadonlySet<string>): Box {
	const boxes = [
		...[...layout.nodes, ...layout.groups].filter((e) => !hidden.has(e.id)).map((e) => e.box),
		...layout.edges.filter((e) => !hidden.has(e.id)).map((e) => routeBounds(e.route)),
		...[...layout.edgeLabels].filter(([id]) => !hidden.has(id)).map(([, box]) => box),
	]
	return boxes.length > 0 ? unionBox(boxes) : layout.bounds
}

/** How far a frame reaches to either side of its center, notes and margin included */
export function frameReach(view: ArchViewSpec, frame: ArchFrame): Point {
	const layout = layoutView(view, { moves: frame.moves, labels: frame.labels })
	const hidden = hiddenIds(layout, frame.hidden)
	const visible = visibleBox(layout, hidden)
	const notes = [...placeNotes(layout, frame.notes)].filter(([id]) => !hidden.has(id)).map(([, box]) => box)
	const all = inflate(unionBox([visible, ...notes]), METRICS.margin)
	const center = { x: centerX(visible), y: centerY(visible) }
	return {
		x: Math.max(center.x - all.x, all.x + all.w - center.x),
		y: Math.max(center.y - all.y, all.y + all.h - center.y),
	}
}

// ============================================================================
// Packets
// ============================================================================

const hops = (path: readonly string[]): (readonly [string, string])[] =>
	path.slice(1).map((to, i) => [path[i], to] as const)

/** The edge a packet takes from one element to the next, backward if there is no edge forward */
function edgeForHop(
	layout: ViewLayout,
	from: string,
	to: string,
): { edge: LaidOutEdge; backward: boolean } | undefined {
	const forward = layout.edges.find((e) => e.from === from && e.to === to)
	if (forward) return { edge: forward, backward: false }
	const back = layout.edges.find((e) => e.from === to && e.to === from)
	return back && { edge: back, backward: true }
}

/** The routes a packet follows through `path`, skipping IDs that aren't in the layout */
export function packetRoutes(layout: ViewLayout, path: readonly string[]): Route[] {
	const elements = routingElements(layout.byId)
	return hops(path).flatMap(([from, to]) => {
		const a = elements.get(from)
		const b = elements.get(to)
		if (!a || !b) return []
		const found = edgeForHop(layout, from, to)
		if (!found) return [routeBetween(a, b, elements.values())]
		return [found.backward ? reverseRoute(found.edge.route) : found.edge.route]
	})
}

/** The edges these packets travel along */
export const traveledEdges = (layout: ViewLayout, packets: readonly ArchPacket[]): ReadonlySet<string> =>
	new Set(
		packets.flatMap(({ path }) => hops(path).flatMap(([from, to]) => edgeForHop(layout, from, to)?.edge.id ?? [])),
	)

// ============================================================================
// Visibility and spotlight
// ============================================================================

/** Hidden element IDs: the hidden list, everything inside hidden groups, and edges touching hidden elements */
export function hiddenIds(layout: ViewLayout, hidden: readonly string[]): ReadonlySet<string> {
	const direct = new Set(hidden)
	const result = new Set<string>()
	for (const element of layout.byId.values()) {
		if (direct.has(element.id) || element.parents.some((p) => direct.has(p))) result.add(element.id)
	}
	for (const edge of layout.edges) {
		if (direct.has(edge.id) || result.has(edge.from) || result.has(edge.to)) result.add(edge.id)
	}
	return result
}

export type Emphasis = "normal" | "focus" | "dim"

/**
 * How each element is lit under a spotlight on `focus`. Focusing a group lights everything in it,
 * groups around a focused element stay normal, and edges light when they or both their ends are focused.
 */
export function emphasisOf(layout: ViewLayout, focus: readonly string[]): (id: string) => Emphasis {
	if (focus.length === 0) return () => "normal"
	const direct = new Set(focus)
	const lit = new Set<string>()
	const context = new Set<string>()
	for (const element of layout.byId.values()) {
		if (direct.has(element.id) || element.parents.some((p) => direct.has(p))) {
			lit.add(element.id)
			for (const parent of element.parents) context.add(parent)
		}
	}
	for (const edge of layout.edges) {
		if (direct.has(edge.id) || (lit.has(edge.from) && lit.has(edge.to))) lit.add(edge.id)
	}
	return (id) => (lit.has(id) ? "focus" : context.has(id) ? "normal" : "dim")
}
