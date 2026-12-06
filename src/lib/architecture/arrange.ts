/**
 * Layouts for narrow containers.
 *
 * A diagram is written for a wide panel: rows run left to right. Scaled into a portrait box (a phone,
 * or a narrow side panel), a long row gets so small that its text can't be read. This module lays the
 * same view out again with rows turned into columns, one level at a time from the outside in, and
 * picks the level that suits a box:
 *
 * - `turnView(view, level)` turns `level` levels of rows into columns. Level 1 turns the outermost
 *   rows, level 2 the rows inside those too, and so on. When a row turns, the unframed columns
 *   directly in it (things stacked beside the flow) turn into rows, so they stay beside it.
 * - `chooseLevel(arrangements, box)` picks the level for a container, given each level's size.
 * - `arrangeView(view, box)` does both for a single view.
 *
 * Everything here is pure and deterministic. IDs never change, so statuses, notes, labels, moves and
 * view switches keep working, and edges re-route themselves for the new positions.
 *
 * @module
 */

import { layoutView } from "./layout"
import { METRICS } from "./metrics"
import type { ArchArrangement, ArchGroupSpec, ArchViewSpec } from "./types"

// ============================================================================
// Turning rows into columns
// ============================================================================

/** A group whose direction matters (it arranges two or more children) and that may turn */
const turnable = (group: ArchGroupSpec): boolean => group.children.length > 1 && group.narrow !== "keep"

const isTurnableRow = (group: ArchGroupSpec): boolean => group.direction === "row" && turnable(group)

/**
 * `group` with the rows `depth` or more rows deep (counting only rows that can turn) up to `level`
 * turned into columns. `besideFlow` says the group's parent row turned, so an unframed column here
 * turns into a row. Returns `group` itself when nothing in it changes.
 */
function turnGroup(group: ArchGroupSpec, depth: number, level: number, besideFlow: boolean): ArchGroupSpec {
	const row = isTurnableRow(group)
	const turns = row ? depth < level : besideFlow && !group.framed && turnable(group)
	const childDepth = row ? depth + 1 : depth
	let changed = turns
	const children = group.children.map((child) => {
		if (child.type === "node") return child
		const next = turnGroup(child, childDepth, level, turns && row)
		if (next !== child) changed = true
		return next
	})
	if (!changed) return group
	if (!turns) return { ...group, children }
	// A turned group spaces its children with the default gap of its new direction (gaps still grow for edges)
	const { gap: _gap, ...rest } = group
	return { ...rest, direction: row ? "column" : "row", children }
}

/** How many levels of rows a view can turn: 0 when it has no row that can, or keeps its layout */
export function turnLevels(view: ArchViewSpec): number {
	if (view.narrow === "keep") return 0
	const deepest = (group: ArchGroupSpec, depth: number): number => {
		const row = isTurnableRow(group)
		const inner = group.children.map((child) => (child.type === "group" ? deepest(child, row ? depth + 1 : depth) : 0))
		return Math.max(row ? depth + 1 : 0, ...inner)
	}
	return deepest(view.root, 0)
}

const turned = new WeakMap<ArchViewSpec, Map<number, ArchViewSpec>>()

/**
 * The view with `level` levels of rows turned into columns. Level 0, and any level of a view with
 * `narrow: "keep"`, is the view itself. Memoized, so the same view and level always give the same
 * object, and levels past the last that changes anything give the deepest one.
 */
export function turnView<V extends ArchViewSpec>(view: V, level: number): V {
	const effective = Math.min(Math.max(0, Math.floor(level)), turnLevels(view))
	if (effective === 0) return view
	let byLevel = turned.get(view)
	if (!byLevel) {
		byLevel = new Map()
		turned.set(view, byLevel)
	}
	const cached = byLevel.get(effective)
	if (cached) return cached as V
	const result = { ...view, root: turnGroup(view.root, 0, effective, false) }
	byLevel.set(effective, result)
	return result
}

// ============================================================================
// Choosing a level for a container
// ============================================================================

/**
 * When a container gets a turned layout. Sizes are CSS pixels; the smallest text in a diagram is a
 * group's label, `METRICS.groupLabelSize` (11.5) units tall.
 */
export const NARROW = {
	/**
	 * Only a container at most this many times as wide as tall turns rows. A 1440 × 900 desktop gives
	 * the diagram about 728 × 396 (1.8), and even 1024 × 768 about 490 × 338 (1.4), so desktops keep the
	 * layout as written; a side panel of 820 × 1000 (about 340 × 420) or a phone box (about 377 × 500) turn.
	 */
	maxAspect: 1.2,
	/** Text at least this large reads fine; a layout that gets there is good enough (same as the build's size notice) */
	readablePx: 10,
	/** When no level makes text readable, the best one is used only if its text is at least this much larger */
	minGain: 1.2,
	/** A container must be this much (as a fraction of its width) past a boundary before the layout switches */
	hysteresis: 0.06,
} as const

export interface Size {
	readonly w: number
	readonly h: number
}

type ViewBox = ArchArrangement["viewBox"]

/** How large, in pixels, the smallest text is when `viewBox` is scaled to fit `box` */
export const smallestTextPx = ([, , w, h]: ViewBox, box: Size): number =>
	METRICS.groupLabelSize * Math.min(box.w / w, box.h / h)

/** The level for a container, without regard to the one it has now */
function decide(arrangements: readonly ArchArrangement[], box: Size): number {
	const [written, ...turnedOnes] = arrangements
	if (!written) return 0
	if (turnedOnes.length === 0 || !(box.w > 0 && box.h > 0) || box.w / box.h > NARROW.maxAspect) return written.level
	const text = (a: ArchArrangement) => smallestTextPx(a.viewBox, box)
	const base = text(written)
	if (base >= NARROW.readablePx) return written.level
	// Turn as little as possible: the first level, from the outside in, whose text is readable
	const readable = turnedOnes.find((a) => text(a) >= NARROW.readablePx)
	if (readable) return readable.level
	const best = turnedOnes.reduce((a, b) => (text(b) > text(a) ? b : a))
	return text(best) >= base * NARROW.minGain ? best.level : written.level
}

/**
 * Which arrangement suits a container of size `box`: the layout as written (level 0) unless the
 * container is narrow and the diagram's text would be smaller than `NARROW.readablePx`; then the
 * first level that makes it readable, or failing that the level with the largest text, if it is
 * clearly larger. Pass the current level to avoid flipping back and forth at a boundary.
 *
 * @param arrangements Each level's size, level 0 first
 */
export function chooseLevel(arrangements: readonly ArchArrangement[], box: Size, current?: number): number {
	const next = decide(arrangements, box)
	if (current === undefined || next === current || !arrangements.some((a) => a.level === current)) return next
	// Keep the current level while a box a little further toward its side would still get it
	const nudge = next > current ? 1 + NARROW.hysteresis : 1 - NARROW.hysteresis
	return decide(arrangements, { w: box.w * nudge, h: box.h }) === current ? current : next
}

/** The view's arrangements as a single frame with nothing hidden: each level's bounds, level 0 first */
export function viewArrangements(view: ArchViewSpec): ArchArrangement[] {
	const levels = turnLevels(view)
	return Array.from({ length: levels + 1 }, (_, level) => {
		const { w, h } = layoutView(turnView(view, level)).bounds
		return { level, viewBox: [-w / 2, -h / 2, w, h] as const }
	})
}

/** The arrangement of a single view that suits a container of size `box` */
export function arrangeView(view: ArchViewSpec, box: Size, current?: number): { level: number; view: ArchViewSpec } {
	const level = chooseLevel(viewArrangements(view), box, current)
	return { level, view: turnView(view, level) }
}
