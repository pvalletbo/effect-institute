/**
 * Layout for architecture diagrams: a small flexbox-like engine plus edge routing.
 *
 * Pure and deterministic, so the course build (which computes the viewBox of every frame)
 * and the browser (which draws them) always agree.
 *
 * @module
 */

import type { ArchGroupSpec, ArchItemSpec, ArchNodeKind, ArchNodeSpec, ArchViewSpec } from "./types"

export interface Point {
	readonly x: number
	readonly y: number
}

export interface Box {
	readonly x: number
	readonly y: number
	readonly w: number
	readonly h: number
}

/** A cubic Bézier from p0 to p3 */
export interface Curve {
	readonly p0: Point
	readonly p1: Point
	readonly p2: Point
	readonly p3: Point
}

/** Sizes in viewBox units. Text is monospace, drawn without letter spacing. */
export const METRICS = {
	charWidth: 0.6,
	labelSize: 13,
	sublabelSize: 10.5,
	taskLabelSize: 11.5,
	groupLabelSize: 9.5,
	groupLabelTracking: 0.14,
	noteSize: 9.5,
	edgeLabelSize: 9.5,
	nodePadX: 18,
	nodeHeight: 36,
	nodeHeightWithSublabel: 48,
	nodeMinWidth: 84,
	taskHeight: 24,
	taskPadX: 12,
	taskMinWidth: 56,
	databaseCap: 6,
	stackOffset: 4,
	groupPad: 10,
	groupLabelBand: 16,
	emptyGroupWidth: 64,
	emptyGroupHeight: 24,
	rowGap: 44,
	columnGap: 12,
	margin: 14,
	noteHeight: 15,
} as const

export const textWidth = (text: string, size: number, tracking = 0): number =>
	text.length * size * (METRICS.charWidth + tracking)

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
	readonly curve: Curve
}

export interface ViewLayout {
	readonly nodes: readonly LaidOutNode[]
	/** Outermost first, so drawing in order puts children on top */
	readonly groups: readonly LaidOutGroup[]
	readonly edges: readonly LaidOutEdge[]
	readonly byId: ReadonlyMap<string, LaidOutNode | LaidOutGroup>
	/** Everything drawn, plus a margin */
	readonly bounds: Box
}

export interface LayoutOptions {
	/** Node or group ID → framed group ID it is moved into (appended last) */
	readonly moves?: Readonly<Record<string, string>>
	/** Label overrides by ID */
	readonly labels?: Readonly<Record<string, string>>
}

// ============================================================================
// Tree edits
// ============================================================================

/** The tree with moved items detached from their parent and appended to their target group */
export function applyMoves(root: ArchGroupSpec, moves: Readonly<Record<string, string>>): ArchGroupSpec {
	const entries = Object.entries(moves)
	if (entries.length === 0) return root

	let tree = root
	for (const [id, targetId] of entries) {
		const item = findItem(tree, id)
		const target = findItem(tree, targetId)
		if (!item || !target || target.type !== "group" || item === target) continue
		if (item.type === "group" && findItem(item, targetId)) continue // would move a group into itself
		const detached = removeItem(tree, id)
		tree = appendTo(detached, targetId, item)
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

// ============================================================================
// Measuring and placing
// ============================================================================

interface Size {
	readonly w: number
	readonly h: number
}

const labelOf = (item: ArchItemSpec, labels: Readonly<Record<string, string>>): string | undefined =>
	labels[item.id] ?? item.label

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
	const w = node.width ?? Math.max(METRICS.nodeMinWidth, Math.max(labelW, sublabelW) + 2 * METRICS.nodePadX)
	const h =
		(node.sublabel ? METRICS.nodeHeightWithSublabel : METRICS.nodeHeight) +
		(kind === "database" ? METRICS.databaseCap : 0)
	return { w: w + extra, h: h + extra }
}

const gapOf = (group: ArchGroupSpec): number =>
	group.gap ?? (group.direction === "row" ? METRICS.rowGap : METRICS.columnGap)

function measure(item: ArchItemSpec, labels: Readonly<Record<string, string>>, sizes: Map<ArchItemSpec, Size>): Size {
	const cached = sizes.get(item)
	if (cached) return cached

	let size: Size
	if (item.type === "node") {
		size = nodeSize(item, labelOf(item, labels) ?? "")
	} else {
		const content = contentSize(item, labels, sizes)
		if (item.framed) {
			const label = labelOf(item, labels)
			const band = label ? METRICS.groupLabelBand : 0
			const labelW = label ? textWidth(label, METRICS.groupLabelSize, METRICS.groupLabelTracking) : 0
			size = {
				w: Math.max(content.w, labelW) + 2 * METRICS.groupPad,
				h: content.h + 2 * METRICS.groupPad + band,
			}
		} else {
			size = content
		}
	}
	sizes.set(item, size)
	return size
}

function contentSize(
	group: ArchGroupSpec,
	labels: Readonly<Record<string, string>>,
	sizes: Map<ArchItemSpec, Size>,
): Size {
	if (group.children.length === 0) {
		return group.framed ? { w: METRICS.emptyGroupWidth, h: METRICS.emptyGroupHeight } : { w: 0, h: 0 }
	}
	const childSizes = group.children.map((child) => measure(child, labels, sizes))
	const gaps = gapOf(group) * (group.children.length - 1)
	return group.direction === "row"
		? { w: sum(childSizes.map((s) => s.w)) + gaps, h: Math.max(...childSizes.map((s) => s.h)) }
		: { w: Math.max(...childSizes.map((s) => s.w)), h: sum(childSizes.map((s) => s.h)) + gaps }
}

const sum = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0)

/** Lay out one view of a diagram */
export function layoutView(view: ArchViewSpec, options: LayoutOptions = {}): ViewLayout {
	const labels = options.labels ?? {}
	const root = applyMoves(view.root, options.moves ?? {})
	const sizes = new Map<ArchItemSpec, Size>()
	const nodes: LaidOutNode[] = []
	const groups: LaidOutGroup[] = []

	const place = (item: ArchItemSpec, x: number, y: number, parents: readonly string[]) => {
		const size = measure(item, labels, sizes)
		const box: Box = { x, y, w: size.w, h: size.h }

		if (item.type === "node") {
			const offset = item.stack ? 2 * METRICS.stackOffset : 0
			nodes.push({
				type: "node",
				id: item.id,
				kind: item.kind ?? "service",
				label: labelOf(item, labels) ?? "",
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
			const label = labelOf(item, labels)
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

		const content = contentSize(item, labels, sizes)
		const gap = gapOf(item)
		let cursorX = inner.x + (inner.w - content.w) / 2
		let cursorY = inner.y + (inner.h - content.h) / 2
		for (const child of item.children) {
			const childSize = measure(child, labels, sizes)
			if (item.direction === "row") {
				place(child, cursorX, cursorY + (content.h - childSize.h) / 2, childParents)
				cursorX += childSize.w + gap
			} else {
				place(child, cursorX + (content.w - childSize.w) / 2, cursorY, childParents)
				cursorY += childSize.h + gap
			}
		}
	}

	place(root, 0, 0, [])

	const byId = new Map<string, LaidOutNode | LaidOutGroup>()
	for (const group of groups) byId.set(group.id, group)
	for (const node of nodes) byId.set(node.id, node)

	const edges: LaidOutEdge[] = []
	for (const edge of view.edges) {
		const from = byId.get(edge.from)
		const to = byId.get(edge.to)
		if (!from || !to) continue
		edges.push({
			id: edge.id,
			from: edge.from,
			to: edge.to,
			label: edge.label,
			dashed: edge.dashed === true,
			curve: route(outline(from), outline(to)),
		})
	}

	return { nodes, groups, edges, byId, bounds: boundsOf(nodes, groups) }
}

/** The rectangle edges attach to */
export const outline = (element: LaidOutNode | LaidOutGroup): Box =>
	element.type === "node" ? element.shape : element.box

function boundsOf(nodes: readonly LaidOutNode[], groups: readonly LaidOutGroup[]): Box {
	const boxes = [...nodes.map((n) => n.box), ...groups.map((g) => g.box)]
	if (boxes.length === 0) return { x: 0, y: 0, w: 0, h: 0 }
	const minX = Math.min(...boxes.map((b) => b.x))
	const minY = Math.min(...boxes.map((b) => b.y))
	const maxX = Math.max(...boxes.map((b) => b.x + b.w))
	const maxY = Math.max(...boxes.map((b) => b.y + b.h))
	const m = METRICS.margin
	return { x: minX - m, y: minY - m, w: maxX - minX + 2 * m, h: maxY - minY + 2 * m }
}

/** The smallest box containing all of `boxes` */
export function unionBox(boxes: readonly Box[]): Box {
	if (boxes.length === 0) return { x: 0, y: 0, w: 0, h: 0 }
	const minX = Math.min(...boxes.map((b) => b.x))
	const minY = Math.min(...boxes.map((b) => b.y))
	const maxX = Math.max(...boxes.map((b) => b.x + b.w))
	const maxY = Math.max(...boxes.map((b) => b.y + b.h))
	return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

// ============================================================================
// Edges
// ============================================================================

/**
 * A curve from box `a` to box `b`: side to side when they are apart horizontally, top to bottom
 * when they are apart vertically, and center to center when they overlap.
 */
export function route(a: Box, b: Box): Curve {
	const midY = (box: Box) => box.y + box.h / 2
	const midX = (box: Box) => box.x + box.w / 2

	if (b.x >= a.x + a.w || b.x + b.w <= a.x) {
		const rightward = b.x >= a.x + a.w
		const p0 = { x: rightward ? a.x + a.w : a.x, y: midY(a) }
		const p3 = { x: rightward ? b.x : b.x + b.w, y: midY(b) }
		const dx = Math.max(18, Math.abs(p3.x - p0.x) / 2) * (rightward ? 1 : -1)
		return { p0, p1: { x: p0.x + dx, y: p0.y }, p2: { x: p3.x - dx, y: p3.y }, p3 }
	}
	if (b.y >= a.y + a.h || b.y + b.h <= a.y) {
		const downward = b.y >= a.y + a.h
		const p0 = { x: midX(a), y: downward ? a.y + a.h : a.y }
		const p3 = { x: midX(b), y: downward ? b.y : b.y + b.h }
		const dy = Math.max(14, Math.abs(p3.y - p0.y) / 2) * (downward ? 1 : -1)
		return { p0, p1: { x: p0.x, y: p0.y + dy }, p2: { x: p3.x, y: p3.y - dy }, p3 }
	}
	const p0 = { x: midX(a), y: midY(a) }
	const p3 = { x: midX(b), y: midY(b) }
	return { p0, p1: p0, p2: p3, p3 }
}

export function pointAt(curve: Curve, t: number): Point {
	const u = 1 - t
	const a = u * u * u
	const b = 3 * u * u * t
	const c = 3 * u * t * t
	const d = t * t * t
	return {
		x: a * curve.p0.x + b * curve.p1.x + c * curve.p2.x + d * curve.p3.x,
		y: a * curve.p0.y + b * curve.p1.y + c * curve.p2.y + d * curve.p3.y,
	}
}

const r = (n: number) => Math.round(n * 10) / 10

/** SVG path data. Always the same command shape, so paths can morph into each other. */
export const curvePath = (c: Curve): string =>
	`M ${r(c.p0.x)} ${r(c.p0.y)} C ${r(c.p1.x)} ${r(c.p1.y)} ${r(c.p2.x)} ${r(c.p2.y)} ${r(c.p3.x)} ${r(c.p3.y)}`

/** A small chevron at the end of `c`, pointing along its final direction */
export function arrowHead(c: Curve, size = 6): string {
	const from = c.p2.x === c.p3.x && c.p2.y === c.p3.y ? c.p0 : c.p2
	const angle = Math.atan2(c.p3.y - from.y, c.p3.x - from.x)
	const spread = (28 * Math.PI) / 180
	const left = { x: c.p3.x - size * Math.cos(angle - spread), y: c.p3.y - size * Math.sin(angle - spread) }
	const right = { x: c.p3.x - size * Math.cos(angle + spread), y: c.p3.y - size * Math.sin(angle + spread) }
	return `M ${r(left.x)} ${r(left.y)} L ${r(c.p3.x)} ${r(c.p3.y)} L ${r(right.x)} ${r(right.y)}`
}

/** The curves a packet follows through `path`, skipping IDs that aren't in the layout */
export function packetCurves(layout: ViewLayout, path: readonly string[]): Curve[] {
	const curves: Curve[] = []
	for (let i = 0; i + 1 < path.length; i++) {
		const a = layout.byId.get(path[i])
		const b = layout.byId.get(path[i + 1])
		if (a && b) curves.push(route(outline(a), outline(b)))
	}
	return curves
}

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

// ============================================================================
// Notes
// ============================================================================

const intersects = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/** Where a group's label text sits */
export const groupLabelBox = (group: LaidOutGroup): Box | undefined =>
	group.label
		? {
				x: group.box.x + 8,
				y: group.box.y + 6,
				w: textWidth(group.label, METRICS.groupLabelSize, METRICS.groupLabelTracking) + 4,
				h: 12,
			}
		: undefined

/**
 * Where to draw a note pinned to `id`: on a node's top edge, or just above a group's frame,
 * moving to the next spot when that one would cover a group label or another node.
 */
export function notePlacement(layout: ViewLayout, id: string, text: string): Box | undefined {
	const element = layout.byId.get(id)
	if (!element) return undefined
	const w = textWidth(text, METRICS.noteSize) + 12
	const h = METRICS.noteHeight
	const target = outline(element)
	const right = target.x + target.w
	const candidates: Box[] =
		element.type === "node"
			? [
					{ x: right - w - 6, y: target.y - h / 2, w, h },
					{ x: right - w - 6, y: target.y + target.h - h / 2, w, h },
					{ x: right - w, y: target.y - h - 3, w, h },
				]
			: [
					{ x: right - w, y: target.y - h - 3, w, h },
					{ x: right - w - 8, y: target.y - h / 2, w, h },
				]
	const clearance = 3
	const obstacles: Box[] = [
		...layout.groups.flatMap((g) => groupLabelBox(g) ?? []),
		...layout.nodes.filter((n) => n.id !== id).map((n) => n.shape),
	].map((o) => ({ x: o.x - clearance, y: o.y - clearance, w: o.w + 2 * clearance, h: o.h + 2 * clearance }))
	return candidates.find((c) => !obstacles.some((o) => intersects(c, o))) ?? candidates[0]
}
