/**
 * Shapes shared by diagram layout, edge routing and label placement.
 *
 * @module
 */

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

/** The line an edge follows. Always three curves, so any route can morph into any other. */
export type Route = readonly [Curve, Curve, Curve]

// ============================================================================
// Boxes
// ============================================================================

export const right = (box: Box): number => box.x + box.w
export const bottom = (box: Box): number => box.y + box.h
export const centerX = (box: Box): number => box.x + box.w / 2
export const centerY = (box: Box): number => box.y + box.h / 2

export const inflate = (box: Box, by: number): Box => ({
	x: box.x - by,
	y: box.y - by,
	w: box.w + 2 * by,
	h: box.h + 2 * by,
})

export const contains = (box: Box, point: Point): boolean =>
	point.x > box.x && point.x < right(box) && point.y > box.y && point.y < bottom(box)

/** Area shared by two boxes */
export const overlap = (a: Box, b: Box): number => {
	const w = Math.min(right(a), right(b)) - Math.max(a.x, b.x)
	const h = Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y)
	return w > 0 && h > 0 ? w * h : 0
}

/** The smallest box containing all of `boxes` */
export function unionBox(boxes: readonly Box[]): Box {
	if (boxes.length === 0) return { x: 0, y: 0, w: 0, h: 0 }
	const minX = Math.min(...boxes.map((b) => b.x))
	const minY = Math.min(...boxes.map((b) => b.y))
	const maxX = Math.max(...boxes.map(right))
	const maxY = Math.max(...boxes.map(bottom))
	return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

// ============================================================================
// Curves and routes
// ============================================================================

const lerp = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

export const straight = (from: Point, to: Point): Curve => ({
	p0: from,
	p1: lerp(from, to, 1 / 3),
	p2: lerp(from, to, 2 / 3),
	p3: to,
})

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

function splitAt(curve: Curve, t: number): [Curve, Curve] {
	const a = lerp(curve.p0, curve.p1, t)
	const b = lerp(curve.p1, curve.p2, t)
	const c = lerp(curve.p2, curve.p3, t)
	const d = lerp(a, b, t)
	const e = lerp(b, c, t)
	const mid = lerp(d, e, t)
	return [
		{ p0: curve.p0, p1: a, p2: d, p3: mid },
		{ p0: mid, p1: e, p2: c, p3: curve.p3 },
	]
}

/** The same curve as a route, cut in three */
export function toRoute(curve: Curve): Route {
	const [first, rest] = splitAt(curve, 1 / 3)
	const [second, third] = splitAt(rest, 1 / 2)
	return [first, second, third]
}

const reverseCurve = (c: Curve): Curve => ({ p0: c.p3, p1: c.p2, p2: c.p1, p3: c.p0 })

export const reverseRoute = (route: Route): Route => [
	reverseCurve(route[2]),
	reverseCurve(route[1]),
	reverseCurve(route[0]),
]

export const routeStart = (route: Route): Point => route[0].p0
export const routeEnd = (route: Route): Point => route[2].p3

const SAMPLES_PER_CURVE = 16

/** Points along the route, in order, each with its distance from the start */
export function sampleRoute(route: Route): { readonly point: Point; readonly at: number }[] {
	const samples = [{ point: route[0].p0, at: 0 }]
	for (const curve of route) {
		for (let i = 1; i <= SAMPLES_PER_CURVE; i++) {
			const point = pointAt(curve, i / SAMPLES_PER_CURVE)
			const last = samples[samples.length - 1]
			samples.push({ point, at: last.at + Math.hypot(point.x - last.point.x, point.y - last.point.y) })
		}
	}
	return samples
}

export const routeLength = (route: Route): number => sampleRoute(route).at(-1)?.at ?? 0

/** The point at a fraction of the route's length */
export function pointAlong(route: Route, t: number): Point {
	const samples = sampleRoute(route)
	const target = t * samples[samples.length - 1].at
	for (let i = 1; i < samples.length; i++) {
		const a = samples[i - 1]
		const b = samples[i]
		if (b.at >= target) return b.at === a.at ? b.point : lerp(a.point, b.point, (target - a.at) / (b.at - a.at))
	}
	return routeEnd(route)
}

export const routeBounds = (route: Route): Box =>
	unionBox(sampleRoute(route).map(({ point }) => ({ x: point.x, y: point.y, w: 0, h: 0 })))

const r = (n: number) => Math.round(n * 10) / 10

/** SVG path data. Always the same command shape, so paths can morph into each other. */
export const routePath = (route: Route): string =>
	`M ${r(route[0].p0.x)} ${r(route[0].p0.y)}${route
		.map((c) => ` C ${r(c.p1.x)} ${r(c.p1.y)} ${r(c.p2.x)} ${r(c.p2.y)} ${r(c.p3.x)} ${r(c.p3.y)}`)
		.join("")}`

/** A small chevron at the end of `route`, pointing along its final direction */
export function arrowHead(route: Route, size = 7): string {
	const end = routeEnd(route)
	const last = route[2]
	const from = [last.p2, last.p1, last.p0, routeStart(route)].find((p) => p.x !== end.x || p.y !== end.y) ?? last.p0
	const angle = Math.atan2(end.y - from.y, end.x - from.x)
	const spread = (28 * Math.PI) / 180
	const left = { x: end.x - size * Math.cos(angle - spread), y: end.y - size * Math.sin(angle - spread) }
	const rightPoint = { x: end.x - size * Math.cos(angle + spread), y: end.y - size * Math.sin(angle + spread) }
	return `M ${r(left.x)} ${r(left.y)} L ${r(end.x)} ${r(end.y)} L ${r(rightPoint.x)} ${r(rightPoint.y)}`
}
