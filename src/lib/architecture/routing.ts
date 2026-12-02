/**
 * Edge routing: which line each edge follows.
 *
 * An edge takes the direct line unless that would cross an unrelated element, in which case it goes
 * around. Edges in opposite directions between the same two elements run side by side.
 *
 * @module
 */

import {
	type Box,
	bottom,
	type Curve,
	centerX,
	centerY,
	contains,
	inflate,
	type Point,
	type Route,
	right,
	routeEnd,
	routeLength,
	routeStart,
	sampleRoute,
	straight,
	toRoute,
	unionBox,
} from "./geometry"

/** Something edges connect to or have to avoid */
export interface RoutingElement {
	readonly id: string
	readonly type: "node" | "group"
	/** The rectangle edges attach to */
	readonly outline: Box
	/** Framed ancestors, nearest first */
	readonly parents: readonly string[]
	/** Where a group's label is drawn */
	readonly labelBox: Box | undefined
}

/** Space between arrows that arrive at a side and arrows that leave from it */
const PORT_SPACING = 18
/** Space between a detour and what it goes around */
const DETOUR_CLEARANCE = 14
const LANE_SPACING = 12
const CORNER = 14

type Side = "left" | "right" | "top" | "bottom"

const attach = (box: Box, side: Side, shift = 0): Point => {
	const room = (side === "left" || side === "right" ? box.h : box.w) / 2 - 5
	const s = Math.max(-room, Math.min(room, shift))
	switch (side) {
		case "left":
			return { x: box.x, y: centerY(box) + s }
		case "right":
			return { x: right(box), y: centerY(box) + s }
		case "top":
			return { x: centerX(box) + s, y: box.y }
		case "bottom":
			return { x: centerX(box) + s, y: bottom(box) }
	}
}

const isRightOf = (a: Box, b: Box) => b.x >= right(a)
const apartHorizontally = (a: Box, b: Box) => isRightOf(a, b) || right(b) <= a.x
const apartVertically = (a: Box, b: Box) => b.y >= bottom(a) || bottom(b) <= a.y

/** The sides a direct line between two boxes connects, or undefined when they overlap */
function facingSides(a: Box, b: Box): readonly [Side, Side] | undefined {
	if (apartHorizontally(a, b)) return isRightOf(a, b) ? ["right", "left"] : ["left", "right"]
	if (apartVertically(a, b)) return b.y >= bottom(a) ? ["bottom", "top"] : ["top", "bottom"]
	return undefined
}

/**
 * The direct line from box `a` to box `b`: side to side when they are apart horizontally, top to
 * bottom when they are apart vertically, and center to center when they overlap. `shifts` move its
 * ends along their sides.
 */
export function directRoute(a: Box, b: Box, shifts: readonly [number, number] = [0, 0]): Route {
	const sides = facingSides(a, b)
	if (!sides) {
		const p0 = { x: centerX(a), y: centerY(a) }
		const p3 = { x: centerX(b), y: centerY(b) }
		return toRoute({ p0, p1: p0, p2: p3, p3 })
	}
	const p0 = attach(a, sides[0], shifts[0])
	const p3 = attach(b, sides[1], shifts[1])
	if (sides[0] === "left" || sides[0] === "right") {
		const dx = Math.max(18, Math.abs(p3.x - p0.x) / 2) * (sides[0] === "right" ? 1 : -1)
		return toRoute({ p0, p1: { x: p0.x + dx, y: p0.y }, p2: { x: p3.x - dx, y: p3.y }, p3 })
	}
	const dy = Math.max(14, Math.abs(p3.y - p0.y) / 2) * (sides[0] === "bottom" ? 1 : -1)
	return toRoute({ p0, p1: { x: p0.x, y: p0.y + dy }, p2: { x: p3.x, y: p3.y - dy }, p3 })
}

// ============================================================================
// Ports
// ============================================================================

interface EdgeEnd {
	readonly edgeId: string
	readonly outgoing: boolean
	/** Where the other end is, along this side */
	readonly toward: number
	/** Order of two edges between the same elements: requests above replies, and downward ones on the right */
	readonly tie: number
}

/**
 * How far each edge's ends move from the middle of their sides. Arrows in the same direction meet at
 * one point; a side with arrows both in and out gives them separate points, so none look two-headed.
 */
function portShifts(
	edges: readonly { readonly id: string; readonly a: RoutingElement; readonly b: RoutingElement }[],
): ReadonlyMap<string, readonly [number, number]> {
	const sides = new Map<string, { readonly room: number; readonly ends: EdgeEnd[] }>()
	const add = (element: RoutingElement, side: Side, end: EdgeEnd) => {
		const key = `${side} ${element.id}`
		const { w, h } = element.outline
		const entry = sides.get(key) ?? { room: (side === "left" || side === "right" ? h : w) - 10, ends: [] }
		entry.ends.push(end)
		sides.set(key, entry)
	}
	for (const { id, a, b } of edges) {
		const facing = facingSides(a.outline, b.outline)
		if (!facing) continue
		const along = facing[0] === "left" || facing[0] === "right" ? centerY : centerX
		const tie = facing[0] === "right" || facing[0] === "top" ? 0 : 1
		add(a, facing[0], { edgeId: id, outgoing: true, toward: along(b.outline), tie })
		add(b, facing[1], { edgeId: id, outgoing: false, toward: along(a.outline), tie })
	}

	const shifts = new Map<string, [number, number]>(edges.map(({ id }) => [id, [0, 0]]))
	for (const { room, ends } of sides.values()) {
		const sorted = [...ends].sort((x, y) => x.toward - y.toward || x.tie - y.tie)
		const ports: EdgeEnd[][] = []
		for (const end of sorted) {
			const last = ports[ports.length - 1]
			if (last && last[0].outgoing === end.outgoing) last.push(end)
			else ports.push([end])
		}
		const spacing = Math.min(PORT_SPACING, room / Math.max(1, ports.length - 1))
		ports.forEach((port, i) => {
			for (const end of port) {
				const shift = shifts.get(end.edgeId)
				if (shift) shift[end.outgoing ? 0 : 1] = (i - (ports.length - 1) / 2) * spacing
			}
		})
	}
	return shifts
}

// ============================================================================
// Detours
// ============================================================================

const flip = (p: Point): Point => ({ x: p.y, y: p.x })
const flipBox = (b: Box): Box => ({ x: b.y, y: b.x, w: b.h, h: b.w })
const flipRoute = (route: Route): Route => {
	const curve = (c: Curve): Curve => ({ p0: flip(c.p0), p1: flip(c.p1), p2: flip(c.p2), p3: flip(c.p3) })
	return [curve(route[0]), curve(route[1]), curve(route[2])]
}

/** Leaves the top (or bottom) of `a`, runs along the horizontal lane `y`, and enters the same side of `b` */
function archRoute(a: Box, b: Box, y: number): Route | undefined {
	const side: Side | undefined =
		y < Math.min(a.y, b.y) - 6 ? "top" : y > Math.max(bottom(a), bottom(b)) + 6 ? "bottom" : undefined
	if (!side) return undefined
	const start = attach(a, side)
	const end = attach(b, side)
	const direction = Math.sign(end.x - start.x)
	if (direction === 0) return undefined
	const radius = Math.min(CORNER, Math.abs(end.x - start.x) / 2)
	const laneStart = { x: start.x + direction * radius, y }
	const laneEnd = { x: end.x - direction * radius, y }
	const startCorner = { x: start.x, y }
	const endCorner = { x: end.x, y }
	return [
		{ p0: start, p1: { x: start.x, y: (start.y + y) / 2 }, p2: startCorner, p3: laneStart },
		straight(laneStart, laneEnd),
		{ p0: laneEnd, p1: endCorner, p2: { x: end.x, y: (end.y + y) / 2 }, p3: end },
	]
}

/** Leaves the side of `a` facing `b`, bends to the horizontal lane `y`, and bends back into `b` */
function laneRoute(a: Box, b: Box, y: number, run: number): Route | undefined {
	if (!apartHorizontally(a, b)) return undefined
	const rightward = isRightOf(a, b)
	const direction = rightward ? 1 : -1
	const start = attach(a, rightward ? "right" : "left")
	const end = attach(b, rightward ? "left" : "right")
	const laneStart = { x: start.x + direction * run, y }
	const laneEnd = { x: end.x - direction * run, y }
	if ((laneEnd.x - laneStart.x) * direction <= 0) return undefined
	const bend = run * 0.6 * direction
	return [
		{ p0: start, p1: { x: start.x + bend, y: start.y }, p2: { x: laneStart.x - bend, y }, p3: laneStart },
		straight(laneStart, laneEnd),
		{ p0: laneEnd, p1: { x: laneEnd.x + bend, y }, p2: { x: end.x - bend, y: end.y }, p3: end },
	]
}

/** A straight stretch another edge already runs along */
interface Lane {
	readonly horizontal: boolean
	readonly at: number
	readonly from: number
	readonly to: number
}

const laneOf = (route: Route, horizontal: boolean): Lane => {
	const { p0, p3 } = route[1]
	const [a, b, at] = horizontal ? [p0.x, p3.x, p0.y] : [p0.y, p3.y, p0.x]
	return { horizontal, at, from: Math.min(a, b), to: Math.max(a, b) }
}

interface Surroundings {
	readonly a: RoutingElement
	readonly b: RoutingElement
	/** Elements that neither contain an end of the edge nor sit inside one */
	readonly unrelated: readonly RoutingElement[]
	readonly all: readonly RoutingElement[]
}

function surroundings(a: RoutingElement, b: RoutingElement, all: readonly RoutingElement[]): Surroundings {
	const related = (o: RoutingElement) =>
		[a, b].some((end) => o.id === end.id || end.parents.includes(o.id) || o.parents.includes(end.id))
	return { a, b, all, unrelated: all.filter((o) => !related(o)) }
}

type Sample = ReturnType<typeof sampleRoute>[number]

/** The unrelated nodes and groups a route runs into */
function crossings(
	samples: readonly Sample[],
	unrelated: readonly RoutingElement[],
	clearance: number,
): { nodes: number; groups: number } {
	const crossed = unrelated.filter(({ outline }) => {
		const box = inflate(outline, clearance)
		return samples.some(({ point }) => contains(box, point))
	})
	const nodes = crossed.filter((o) => o.type === "node").length
	return { nodes, groups: crossed.length - nodes }
}

/** Whether a route runs back through the element it left, or through the one it's headed for */
function crossesOwnEnds(samples: readonly Sample[], a: Box, b: Box): boolean {
	const total = samples[samples.length - 1].at
	return samples.some(({ point, at }) => (at > 10 && contains(a, point)) || (total - at > 10 && contains(b, point)))
}

const crossingCost = ({ nodes, groups }: { nodes: number; groups: number }) => 4000 * nodes + 1500 * groups

function detourCost(route: Route, horizontal: boolean, around: Surroundings, taken: Taken): number {
	const samples = sampleRoute(route)
	const ends = crossesOwnEnds(samples, around.a.outline, around.b.outline) ? 4000 : 0
	const labels = around.all.filter(({ labelBox }) => {
		if (!labelBox) return false
		const box = inflate(labelBox, 9)
		return samples.some(({ point }) => contains(box, point))
	}).length
	const lane = laneOf(route, horizontal)
	const alongside = taken.lanes.filter(
		(l) =>
			l.horizontal === horizontal &&
			Math.abs(l.at - lane.at) < LANE_SPACING - 1 &&
			l.from < lane.to &&
			lane.from < l.to,
	).length
	// Running right along a frame's border looks like part of the frame
	const borders = around.all.filter(({ type, outline }) => {
		if (type !== "group") return false
		const box = horizontal ? outline : flipBox(outline)
		const near = Math.min(Math.abs(box.y - lane.at), Math.abs(bottom(box) - lane.at)) < 5
		return near && box.x < lane.to && lane.from < right(box)
	}).length
	const crossed = crossingCost(crossings(samples, around.unrelated, 4))
	const squeezed = crossings(samples, around.unrelated, 10)
	const crowded = [routeStart(route), routeEnd(route)].filter((end) =>
		taken.ports.some((port) => Math.hypot(port.x - end.x, port.y - end.y) < 12),
	).length
	return (
		routeLength(route) +
		crossed +
		ends +
		300 * labels +
		400 * alongside +
		250 * borders +
		120 * crowded +
		80 * (squeezed.nodes + squeezed.groups)
	)
}

function detours(a: Box, b: Box, all: readonly RoutingElement[]): { route: Route; horizontal: boolean }[] {
	const result: { route: Route; horizontal: boolean }[] = []
	for (const horizontal of [true, false]) {
		const from = horizontal ? a : flipBox(a)
		const to = horizontal ? b : flipBox(b)
		const boxes = all.map(({ outline }) => (horizontal ? outline : flipBox(outline)))
		const everything = unionBox(boxes)
		const lanes = new Set<number>()
		for (const box of [...boxes, everything]) {
			for (const extra of [0, LANE_SPACING, 2 * LANE_SPACING]) {
				lanes.add(box.y - DETOUR_CLEARANCE - extra)
				lanes.add(bottom(box) + DETOUR_CLEARANCE + extra)
			}
		}
		for (const y of lanes) {
			const candidates = [archRoute(from, to, y), laneRoute(from, to, y, 20), laneRoute(from, to, y, 34)]
			for (const route of candidates) {
				if (route) result.push({ route: horizontal ? route : flipRoute(route), horizontal })
			}
		}
	}
	return result
}

// ============================================================================
// Routing
// ============================================================================

export interface RoutingEdge {
	readonly id: string
	readonly from: string
	readonly to: string
}

/** Where edges already run, for detours to keep away from */
interface Taken {
	readonly lanes: Lane[]
	/** Points where edges touch an element */
	readonly ports: Point[]
}

/** The route of every edge whose ends exist, by edge ID */
export function routeEdges(
	edges: readonly RoutingEdge[],
	elements: ReadonlyMap<string, RoutingElement>,
): ReadonlyMap<string, Route> {
	const all = [...elements.values()]
	const connected = edges.flatMap(({ id, from, to }) => {
		const a = elements.get(from)
		const b = elements.get(to)
		return a && b ? [{ id, a, b, around: surroundings(a, b, all) }] : []
	})
	const isFree = ({ a, b, around }: (typeof connected)[number]) => !isBlocked(directRoute(a.outline, b.outline), around)

	const routes = new Map<string, Route>()
	const taken: Taken = { lanes: [], ports: [] }
	const add = (id: string, route: Route) => {
		routes.set(id, route)
		taken.ports.push(routeStart(route), routeEnd(route))
	}

	// Direct edges first, so that detours can keep away from them
	const free = connected.filter(isFree)
	const shifts = portShifts(free)
	for (const { id, a, b } of free) add(id, directRoute(a.outline, b.outline, shifts.get(id)))
	for (const edge of connected) {
		if (routes.has(edge.id)) continue
		const direct = directRoute(edge.a.outline, edge.b.outline)
		const detour = cheapestDetour(direct, edge.around, taken)
		if (detour) taken.lanes.push(detour.lane)
		add(edge.id, detour?.route ?? direct)
	}
	return routes
}

/** The route between two elements that no edge connects */
export function routeBetween(a: RoutingElement, b: RoutingElement, elements: Iterable<RoutingElement>): Route {
	const around = surroundings(a, b, [...elements])
	const direct = directRoute(a.outline, b.outline)
	if (!isBlocked(direct, around)) return direct
	return cheapestDetour(direct, around, { lanes: [], ports: [] })?.route ?? direct
}

function isBlocked(direct: Route, around: Surroundings): boolean {
	const a = around.a.outline
	const b = around.b.outline
	if (!facingSides(a, b)) return false
	return crossingCost(crossings(sampleRoute(direct), around.unrelated, 1)) > 0
}

/** The best way around, or undefined when every way costs more than going straight through */
function cheapestDetour(
	direct: Route,
	around: Surroundings,
	taken: Taken,
): { readonly route: Route; readonly lane: Lane } | undefined {
	let cost = routeLength(direct) + crossingCost(crossings(sampleRoute(direct), around.unrelated, 1))
	let best: { readonly route: Route; readonly lane: Lane } | undefined
	for (const { route, horizontal } of detours(around.a.outline, around.b.outline, around.all)) {
		const candidate = detourCost(route, horizontal, around, taken)
		if (candidate < cost) {
			cost = candidate
			best = { route, lane: laneOf(route, horizontal) }
		}
	}
	return best
}
