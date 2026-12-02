/**
 * Where edge labels and notes go: the spot that covers the least.
 *
 * @module
 */

import {
	type Box,
	bottom,
	centerX,
	centerY,
	contains,
	inflate,
	overlap,
	pointAlong,
	right,
	routeEnd,
	sampleRoute,
} from "./geometry"
import type { LaidOutEdge, LaidOutNode, ViewLayout } from "./layout"
import { edgeLabelWidth, METRICS, textWidth } from "./metrics"

/** The label baseline, center and size of a node's text, shared by the renderer and the placement below */
export function nodeText(node: Pick<LaidOutNode, "kind" | "shape" | "label" | "sublabel">) {
	const { shape, kind } = node
	const isTask = kind === "task"
	const cap = kind === "database" ? METRICS.databaseCap : 0
	const slots = kind === "queue" ? METRICS.queueSlots : 0
	const x = shape.x + (shape.w - slots) / 2
	const middle = shape.y + cap + (shape.h - cap) / 2
	const size = isTask ? METRICS.taskLabelSize : METRICS.labelSize
	const labelY = node.sublabel && !isTask ? middle - 2 : middle + size * 0.36
	const sublabelY = middle + 15
	const w = Math.max(
		textWidth(node.label, size),
		node.sublabel && !isTask ? textWidth(node.sublabel, METRICS.sublabelSize) : 0,
	)
	const top = labelY - size * 0.75
	const end = node.sublabel && !isTask ? sublabelY + 3 : labelY + size * 0.2
	const box: Box = { x: x - w / 2, y: top, w, h: end - top }
	return { x, labelY, sublabelY, size, box }
}

/** Center of the status badge on an element's corner */
export function badgeCenter(box: Box, kind: LaidOutNode["kind"] | "group"): { x: number; y: number } {
	const inset = kind === "task" ? 4 : 2
	return { x: right(box) - inset, y: box.y + inset + (kind === "database" ? METRICS.databaseCap : 0) }
}

const cheapest = <T>(candidates: readonly { readonly value: T; readonly cost: number }[]): T | undefined =>
	candidates.reduce<{ readonly value: T; readonly cost: number } | undefined>(
		(best, c) => (best === undefined || c.cost < best.cost ? c : best),
		undefined,
	)?.value

// ============================================================================
// Edge labels
// ============================================================================

const POSITIONS = [0.5, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68, 0.26, 0.74, 0.2, 0.8]

/** Boxes for the edges' labels, by edge ID */
export function placeEdgeLabels(layout: Omit<ViewLayout, "edgeLabels" | "bounds">): ReadonlyMap<string, Box> {
	const placed = new Map<string, Box>()
	const nodes = layout.nodes.map((n) => n.shape)
	const groupLabels = layout.groups.flatMap((g) => groupLabelBox(g.label, g.box) ?? [])
	const samples = new Map(layout.edges.map((e) => [e.id, sampleRoute(e.route).map(({ point }) => point)]))
	const heads = layout.edges.map((e) => {
		const end = routeEnd(e.route)
		return { x: end.x - 8, y: end.y - 8, w: 16, h: 16 }
	})

	for (const edge of layout.edges) {
		if (!edge.label) continue
		const w = edgeLabelWidth(edge.label)
		const h = METRICS.edgeLabelHeight
		const candidates = labelSpots(edge, w, h).map(({ box, preference }) => {
			const others = [...samples].filter(([id]) => id !== edge.id).flatMap(([, points]) => points)
			const cost =
				preference +
				10 * total(nodes, box) +
				10 * total(groupLabels, box) +
				10 * total([...placed.values()], box) +
				4 * total(heads, box) +
				25 * others.filter((p) => contains(box, p)).length +
				layout.groups.filter((g) => straddles(box, g.box)).length * 15
			return { value: box, cost }
		})
		const best = cheapest(candidates)
		if (best) placed.set(edge.id, best)
	}
	return placed
}

const total = (boxes: readonly Box[], box: Box) => boxes.reduce((sum, b) => sum + overlap(b, box), 0)

/** Whether `box` sits on the border of `frame` */
const straddles = (box: Box, frame: Box) =>
	overlap(box, frame) > 0 && overlap(box, inflate(frame, -1)) < box.w * box.h - 1

function labelSpots(edge: LaidOutEdge, w: number, h: number): { box: Box; preference: number }[] {
	return POSITIONS.flatMap((t) => {
		const at = pointAlong(edge.route, t)
		const before = pointAlong(edge.route, Math.max(0, t - 0.03))
		const after = pointAlong(edge.route, Math.min(1, t + 0.03))
		const steep = Math.abs(after.y - before.y) > Math.abs(after.x - before.x)
		const away = Math.abs(t - 0.5) * 60
		const spot = (dx: number, dy: number, preference: number) => ({
			box: { x: at.x + dx - w / 2, y: at.y + dy - h / 2, w, h },
			preference: preference + away,
		})
		// On the line, or just beside it
		return steep
			? [spot(0, 0, 0), spot(w / 2 + 5, 0, 12), spot(-w / 2 - 5, 0, 12)]
			: [spot(0, 0, 0), spot(0, -h / 2 - 4, 12), spot(0, h / 2 + 4, 12)]
	})
}

// ============================================================================
// Group labels
// ============================================================================

/** Where a group's label text sits */
export const groupLabelBox = (label: string | undefined, box: Box): Box | undefined =>
	label
		? {
				x: box.x + 8,
				y: box.y + 5,
				w: textWidth(label, METRICS.groupLabelSize, METRICS.groupLabelTracking) + 4,
				h: 12,
			}
		: undefined

// ============================================================================
// Notes
// ============================================================================

/** Boxes for the notes pinned to elements of this layout, by element ID. They also avoid each other. */
export function placeNotes(layout: ViewLayout, notes: Readonly<Record<string, string>>): ReadonlyMap<string, Box> {
	const placed = new Map<string, Box>()
	const groupLabels = layout.groups.flatMap((g) => groupLabelBox(g.label, g.box) ?? [])
	const texts = layout.nodes.map((n) => nodeText(n).box)
	const lines = layout.edges.flatMap((e) => sampleRoute(e.route).map(({ point }) => point))

	for (const [id, text] of Object.entries(notes)) {
		const element = layout.byId.get(id)
		if (!element) continue
		const w = textWidth(text, METRICS.noteSize) + 14
		const nodes = layout.nodes.filter((n) => n.id !== id).map((n) => inflate(n.shape, 1))
		const candidates = noteSpots(element, w).map((box, index) => ({
			value: box,
			cost:
				index * 3 +
				10 * total(groupLabels, box) +
				10 * total(texts, box) +
				10 * total(nodes, box) +
				20 * total([...placed.values()], box) +
				8 * total([...layout.edgeLabels.values()], box) +
				6 * lines.filter((p) => contains(box, p)).length,
		}))
		const best = cheapest(candidates)
		if (best) placed.set(id, best)
	}
	return placed
}

function noteSpots(element: ViewLayout["byId"] extends ReadonlyMap<string, infer E> ? E : never, w: number): Box[] {
	const h = METRICS.noteHeight
	const target = element.type === "node" ? element.shape : element.box
	const at = (x: number, y: number): Box => ({ x, y, w, h })
	// The right end of the top edge belongs to the status badge
	const corner = METRICS.badgeRadius + 6
	const lefts = [right(target) - corner - w, centerX(target) - w / 2, target.x + 2, target.x - w / 2]
	const besides = [
		at(right(target) + METRICS.badgeRadius + 1, centerY(target) - h / 2),
		at(target.x - w - 5, centerY(target) - h / 2),
	]
	if (element.type === "group") {
		return [
			...lefts.map((x) => at(x, target.y - h - 3)),
			...lefts.map((x) => at(x, target.y - h / 2)),
			...lefts.map((x) => at(x, bottom(target) + 3)),
		]
	}
	// Over the border, but not over the label inside
	const sit = 8
	return [
		...lefts.map((x) => at(x, target.y - h + sit)),
		...lefts.map((x) => at(x, bottom(target) - sit)),
		...lefts.map((x) => at(x, element.box.y - h - 2)),
		...lefts.map((x) => at(x, bottom(target) + 2)),
		...besides,
	]
}
