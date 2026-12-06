/**
 * Step-driven architecture diagram.
 *
 * Draws a view of an `arch.diagram(...)` (see `src/lib/architecture/dsl.ts`) and animates between
 * the frames its steps resolve to: elements that exist in both frames move and resize into place,
 * new ones fade in, removed ones fade out, and packets travel along their path. An ID that is a node
 * in one view and a group in another opens from the node's box into the group's frame, and back.
 *
 * ## Sizing
 *
 * The diagram is always as wide as its container. Its root asks for `height: 100%`, which only takes
 * effect when the container's height is definite, and that decides how tall it gets:
 *
 * - **Flow** (the container's height comes from its content, as beside the narration): the drawing
 *   is as tall as the diagram's aspect ratio makes it, at most `min(44vh, 420px)`, with the legend
 *   under it. This is how diagrams have always been sized.
 * - **Fill** (the container has a definite height, like the phone player's stage): the component is
 *   exactly as tall as the container, and the drawing fills what the legend leaves, scaled to fit and
 *   centered. The vh cap doesn't apply.
 *
 * It tells the two apart by measuring: in a container of definite height the root's height differs
 * from its content's. It measures the space it gets with a ResizeObserver (width, and the cap or the
 * height it fills) and picks one of the flow's arrangements for it: in a narrow space rows turn into
 * columns (see `src/lib/architecture/arrange.ts`). It never looks at the window's breakpoints.
 */

import { AnimatePresence, motion, useAnimationFrame, useMotionValue, useReducedMotion } from "motion/react"
import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { chooseLevel, type Size, turnView } from "@/lib/architecture/arrange"
import {
	arrowHead,
	type Box,
	centerX as midX,
	centerY as midY,
	pointAlong,
	type Route,
	routeEnd,
	routeLength,
	routePath,
	routeStart,
} from "@/lib/architecture/geometry"
import {
	type Emphasis,
	emphasisOf,
	hiddenIds,
	type LaidOutEdge,
	type LaidOutGroup,
	type LaidOutNode,
	layoutView,
	morphingIds,
	packetRoutes,
	traveledEdges,
	type ViewLayout,
	visibleBox,
} from "@/lib/architecture/layout"
import { METRICS, textWidth } from "@/lib/architecture/metrics"
import { badgeCenter, nodeText, placeNotes } from "@/lib/architecture/placement"
import type { ArchArrangement, ArchitectureState, ArchLegendItem, ArchStatus } from "@/lib/architecture/types"
import type { StepDrivenComponentProps } from "./componentRegistry"

const spring = { type: "spring" as const, visualDuration: 0.6, bounce: 0.12 }
const instant = { duration: 0 }
const fade = { duration: 0.35 }

/** How things move and resize: not at all for people who prefer reduced motion, who get only fades */
const useGeometry = () => (useReducedMotion() ? instant : spring)

const TEXT = "#f1efe8"
const BORDER = "rgba(255, 255, 255, 0.24)"
const BORDER_FOCUS = "rgba(255, 255, 255, 0.6)"
const FILL = "#0b0b0c"

interface StatusStyle {
	readonly stroke: string
	readonly fill: string
	readonly badge: string
	/** Drawn in the badge, around 0,0, so a status reads without its color */
	readonly glyph: string
	readonly dashed?: boolean
	readonly text?: string
}

const STATUS: Record<ArchStatus, StatusStyle> = {
	active: {
		stroke: "#60a5fa",
		fill: "rgba(96, 165, 250, 0.13)",
		badge: "#60a5fa",
		glyph: "M -1.7 -2.8 L 2.9 0 L -1.7 2.8 Z",
	},
	waiting: {
		stroke: "rgba(255, 255, 255, 0.34)",
		fill: "#060606",
		badge: "#a3a3a3",
		glyph: "M -1.6 -2.5 V 2.5 M 1.6 -2.5 V 2.5",
		dashed: true,
		text: "rgba(241, 239, 232, 0.6)",
	},
	blocked: {
		stroke: "#fbbf24",
		fill: "rgba(251, 191, 36, 0.11)",
		badge: "#fbbf24",
		glyph: "M 0 -3.3 V 0.5 M 0 3 V 3.1",
	},
	error: {
		stroke: "#f87171",
		fill: "rgba(248, 113, 113, 0.13)",
		badge: "#f87171",
		glyph: "M -2.3 -2.3 L 2.3 2.3 M 2.3 -2.3 L -2.3 2.3",
	},
	success: {
		stroke: "#34d399",
		fill: "rgba(52, 211, 153, 0.11)",
		badge: "#34d399",
		glyph: "M -2.9 0.2 L -0.9 2.3 L 2.9 -2.1",
	},
	added: {
		stroke: "#34d399",
		fill: "rgba(52, 211, 153, 0.07)",
		badge: "#34d399",
		glyph: "M -3 0 H 3 M 0 -3 V 3",
		dashed: true,
	},
	removed: {
		stroke: "#f87171",
		fill: "rgba(0, 0, 0, 0)",
		badge: "#f87171",
		glyph: "M -3 0 H 3",
		dashed: true,
		text: "rgba(241, 239, 232, 0.55)",
	},
}

const opacityFor = (hidden: boolean, emphasis: Emphasis, dimTo: number) => (hidden ? 0 : emphasis === "dim" ? dimTo : 1)

/** How much nodes and groups dim when something else is in the spotlight */
const DIM = { node: 0.22, group: 0.35 }

function nodeColors(status: ArchStatus | undefined, emphasis: Emphasis) {
	const style = status ? STATUS[status] : undefined
	return {
		style,
		stroke: style?.stroke ?? (emphasis === "focus" ? BORDER_FOCUS : BORDER),
		fill: style?.fill ?? FILL,
		text: style?.text ?? TEXT,
	}
}

function groupColors(status: ArchStatus | undefined, emphasis: Emphasis) {
	const style = status ? STATUS[status] : undefined
	return {
		style,
		stroke: style?.stroke ?? (emphasis === "focus" ? "rgba(255, 255, 255, 0.45)" : "rgba(255, 255, 255, 0.16)"),
		fill: style ? style.fill.replace(/[\d.]+\)$/, "0.05)") : "rgba(255, 255, 255, 0.018)",
		label: style?.stroke ?? "rgba(241, 239, 232, 0.6)",
	}
}

/** Fades in, after `delay` seconds when the element appears inside a node that is opening into a group */
const fadeAfter = (delay: number) => (delay > 0 ? { ...fade, delay } : fade)

/** Cap on the drawing's height when the container's height isn't definite */
const MAX_HEIGHT = "min(44vh, 420px)"

/** How long the contents of a node that opens into a group wait before fading in, so the frame grows first */
const OPEN_DELAY = 0.22

/** A label leaving with its form fades quickly; the one arriving waits a moment, so they barely overlap */
const fadeLabel = (shown: boolean) => (shown ? { duration: 0.3, delay: 0.12 } : { duration: 0.16 })

/**
 * Measures the space the diagram gets and picks an arrangement for it. Returns refs for the root
 * and for the box the drawing goes in, whether it fills a container of definite height, and the
 * chosen level.
 */
function useArrangement(arrangements: readonly ArchArrangement[]) {
	const rootRef = useRef<HTMLDivElement>(null)
	const boxRef = useRef<HTMLDivElement>(null)
	const [fill, setFill] = useState(false)
	// Whether the container has a definite height, and whether the layout on screen fills it yet
	const filling = useRef(false)
	const rendered = useRef(fill)
	rendered.current = fill
	const measureNow = useRef(() => {})
	const [level, setLevel] = useState(0)
	const latest = useRef(arrangements)
	latest.current = arrangements
	// Snapshots of one flow carry equal copies of the list, so only a different list starts over
	const key = arrangements.map(({ level, viewBox }) => `${level}:${viewBox.join(",")}`).join("|")

	useLayoutEffect(() => {
		const root = rootRef.current
		const box = boxRef.current
		if (!root || !box) return
		const measure = () => {
			filling.current = fillsContainer(root, box, filling.current)
			// Switch between flow and fill first; the level is chosen once that layout is on screen
			if (filling.current !== rendered.current) {
				setFill(filling.current)
				return
			}
			const space: Size = { w: box.clientWidth, h: filling.current ? box.clientHeight : heightCap(box) }
			setLevel((current) => chooseLevel(latest.current, space, current))
		}
		measureNow.current = measure
		measure()
		if (typeof ResizeObserver === "undefined") return
		const observer = new ResizeObserver(measure)
		observer.observe(root)
		observer.observe(box)
		// The default cap follows the window's height, which can change without resizing the diagram
		window.addEventListener("resize", measure)
		return () => {
			observer.disconnect()
			window.removeEventListener("resize", measure)
		}
	}, [key])
	useLayoutEffect(() => measureNow.current(), [fill])

	return { rootRef, boxRef, fill, level }
}

/**
 * Whether the container has a definite height for the diagram to fill. The root asks for
 * `height: 100%`, which only resolves in such a container: then the root's height differs from what
 * its content takes (it has room to spare, or too little). When filling, the drawing has no height
 * of its own, so its box only gets any height in such a container.
 */
export function fillsContainer(root: HTMLElement, box: HTMLElement, filling: boolean): boolean {
	if (filling && box.clientHeight >= 1) return true
	const last = root.lastElementChild
	if (!last) return false
	const padding = Number.parseFloat(getComputedStyle(root).paddingBottom) || 0
	const contentBottom = root.getBoundingClientRect().bottom - padding
	const slack = contentBottom - last.getBoundingClientRect().bottom
	return Math.abs(slack) > 1
}

/** The most height the drawing can take when it isn't filling a box: its `max-height`, in pixels */
function heightCap(box: HTMLElement): number {
	const svg = box.querySelector("svg")
	const cap = svg ? Number.parseFloat(getComputedStyle(svg).maxHeight) : Number.NaN
	return Number.isFinite(cap) ? cap : Math.min(0.44 * window.innerHeight, 420)
}

/** Remembers the last defined value, so a label can fade out after its element changed form */
function useLast<T>(value: T | undefined): T | undefined {
	const last = useRef(value)
	if (value !== undefined) last.current = value
	return last.current
}

export function ArchitectureDiagram({ state }: StepDrivenComponentProps<ArchitectureState>) {
	const { diagram, frame, legend } = state
	const geometry = useGeometry()
	const arrangements = useMemo(
		(): readonly ArchArrangement[] =>
			state.arrangements && state.arrangements.length > 0 ? state.arrangements : [{ level: 0, viewBox: state.viewBox }],
		[state.arrangements, state.viewBox],
	)
	const { rootRef, boxRef, fill, level } = useArrangement(arrangements)
	const arrangement = arrangements.find((a) => a.level === level) ?? arrangements[0]
	const viewBox = arrangement.viewBox
	const view = turnView(diagram.views[frame.view], arrangement.level)
	const layout = useMemo(
		() => layoutView(view, { moves: frame.moves, labels: frame.labels }),
		[view, frame.moves, frame.labels],
	)
	const morphing = useMemo(() => morphingIds(diagram.views), [diagram.views])

	// Nodes that just opened into groups: their contents wait for the frame to grow
	const previous = useRef<ViewLayout | undefined>(undefined)
	const before = previous.current
	useLayoutEffect(() => {
		previous.current = layout
	}, [layout])
	const enterDelay = useMemo(() => {
		const opened = [...morphing].filter(
			(id) => before?.byId.get(id)?.type === "node" && layout.byId.get(id)?.type === "group",
		)
		if (opened.length === 0) return () => 0
		const inside = new Set(
			[...layout.byId.values()].filter((e) => e.parents.some((p) => opened.includes(p))).map((e) => e.id),
		)
		return (id: string, ends?: readonly string[]) =>
			inside.has(id) || ends?.some((end) => inside.has(end)) ? OPEN_DELAY : 0
	}, [before, layout, morphing])
	const hidden = useMemo(() => hiddenIds(layout, frame.hidden), [layout, frame.hidden])
	const emphasis = useMemo(() => emphasisOf(layout, frame.focus), [layout, frame.focus])

	// Edges a packet is traveling along this step light up
	const traveled = useMemo(() => traveledEdges(layout, frame.packets), [layout, frame.packets])

	const packets = useMemo(
		() =>
			frame.packets
				.map(({ path }) => ({ id: path.join(">"), routes: packetRoutes(layout, path) }))
				.filter(({ routes }) => routes.length > 0),
		[layout, frame.packets],
	)

	const notes = useMemo(() => {
		const boxes = placeNotes(layout, frame.notes)
		return Object.entries(frame.notes).flatMap(([id, text]) => {
			const box = boxes.get(id)
			return box ? [{ id, text, box }] : []
		})
	}, [layout, frame.notes])
	const statuses = new Set(Object.values(frame.status))

	// Center what's visible, so diagrams that grow or shrink between steps stay balanced
	const [vx, vy, vw, vh] = viewBox
	const visible = useMemo(() => visibleBox(layout, hidden), [layout, hidden])
	const dx = Math.round(vx + vw / 2 - midX(visible))
	const dy = Math.round(vy + vh / 2 - midY(visible))

	// A different diagram (the next section's), or another arrangement of it, starts fresh instead of morphing
	const identity = `${Object.keys(diagram.views).join("|")}@${viewBox.join(",")}#${arrangement.level}`

	// Elements that change form are drawn with the groups, outermost first, then as nodes on top of them
	const frames = [...layout.groups, ...layout.nodes.filter((node) => morphing.has(node.id))] as readonly (
		| LaidOutGroup
		| LaidOutNode
	)[]

	return (
		<div
			ref={rootRef}
			className={`h-full min-h-0 w-full font-mono select-none py-2${fill ? " flex flex-col" : ""}`}
			data-arch-view={frame.view}
			data-arch-level={arrangement.level}
			data-arch-fill={fill}
		>
			<div ref={boxRef} className={fill ? "relative min-h-0 w-full flex-1" : "w-full"}>
				<motion.svg
					key={identity}
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={fade}
					viewBox={viewBox.join(" ")}
					className={fill ? "absolute inset-0 block h-full w-full" : "block w-full h-auto mx-auto"}
					style={{ maxHeight: fill ? "none" : MAX_HEIGHT, letterSpacing: 0, overflow: "visible" }}
					role="img"
					aria-label={`Architecture diagram: ${layout.nodes.map((n) => n.label).join(", ")}`}
				>
					<motion.g initial={{ x: dx, y: dy }} animate={{ x: dx, y: dy }} transition={geometry}>
						<AnimatePresence initial={false}>
							{frames.map((element) =>
								morphing.has(element.id) ? (
									<Morph
										key={element.id}
										element={element}
										status={frame.status[element.id]}
										emphasis={emphasis(element.id)}
										hidden={hidden.has(element.id)}
										enterDelay={enterDelay(element.id)}
									/>
								) : (
									<GroupFrame
										key={element.id}
										group={element as LaidOutGroup}
										status={frame.status[element.id]}
										emphasis={emphasis(element.id)}
										hidden={hidden.has(element.id)}
										enterDelay={enterDelay(element.id)}
									/>
								),
							)}
						</AnimatePresence>

						<AnimatePresence initial={false}>
							{layout.edges.map((edge) => (
								<Edge
									key={edge.id}
									edge={edge}
									emphasis={emphasis(edge.id)}
									labelBox={layout.edgeLabels.get(edge.id)}
									traveled={traveled.has(edge.id)}
									hidden={hidden.has(edge.id)}
									enterDelay={enterDelay(edge.id, [edge.from, edge.to])}
								/>
							))}
						</AnimatePresence>

						<AnimatePresence initial={false}>
							{layout.nodes
								.filter((node) => !morphing.has(node.id))
								.map((node) => (
									<Node
										key={`${node.id}:${node.kind === "database" ? "cylinder" : "box"}`}
										node={node}
										status={frame.status[node.id]}
										emphasis={emphasis(node.id)}
										hidden={hidden.has(node.id)}
										enterDelay={enterDelay(node.id)}
									/>
								))}
						</AnimatePresence>

						<AnimatePresence initial={false}>
							{notes.map(({ id, text, box }) => (
								<Note
									key={id}
									id={id}
									text={text}
									box={box}
									status={frame.status[id]}
									hidden={hidden.has(id)}
									dim={emphasis(id) === "dim"}
								/>
							))}
						</AnimatePresence>

						{packets.map(({ id, routes }, index) => (
							<Packet
								// A new step restarts its packets
								key={`${frame.view}:${index}:${id}`}
								routes={routes}
								delay={index * 0.35}
							/>
						))}
					</motion.g>
				</motion.svg>
			</div>
			{legend?.length > 0 && <Legend items={legend} current={statuses} />}
		</div>
	)
}

// ============================================================================
// Groups
// ============================================================================

function GroupFrame({
	group,
	status,
	emphasis,
	hidden,
	enterDelay = 0,
}: {
	group: LaidOutGroup
	status: ArchStatus | undefined
	emphasis: Emphasis
	hidden: boolean
	enterDelay?: number
}) {
	const { box } = group
	const geometry = useGeometry()
	const { style, stroke, fill, label } = groupColors(status, emphasis)
	const opacity = opacityFor(hidden, emphasis, DIM.group)

	return (
		<motion.g
			data-arch-group={group.id}
			data-status={status ?? "normal"}
			data-emphasis={emphasis}
			data-hidden={hidden}
			initial={{ opacity: 0 }}
			animate={{ opacity }}
			exit={{ opacity: 0 }}
			transition={fadeAfter(enterDelay)}
		>
			<motion.rect
				initial={{ x: box.x, y: box.y, width: box.w, height: box.h }}
				animate={{ x: box.x, y: box.y, width: box.w, height: box.h, stroke, fill }}
				transition={geometry}
				rx={8}
				strokeWidth={1}
				strokeDasharray={style?.dashed ? "4 3" : undefined}
			/>
			{group.label && (
				<AnimatePresence initial={false}>
					<motion.text
						key={group.label}
						initial={{ opacity: 0, x: box.x + 10, y: box.y + 15 }}
						animate={{ opacity: 1, x: box.x + 10, y: box.y + 15 }}
						exit={{ opacity: 0 }}
						transition={{ ...geometry, opacity: fade }}
						fontSize={METRICS.groupLabelSize}
						fill={label}
						style={{ letterSpacing: `${METRICS.groupLabelTracking}em` }}
					>
						{group.label.toUpperCase()}
					</motion.text>
				</AnimatePresence>
			)}
			<AnimatePresence>
				{status && <StatusBadge key={status} status={status} at={badgeCenter(box, "group")} />}
			</AnimatePresence>
		</motion.g>
	)
}

// ============================================================================
// Nodes that open into groups
// ============================================================================

/**
 * An element that is a node in some views and a group in others. It stays one element, so switching
 * views grows the node's box into the group's frame (and shrinks it back): the outline, colors and
 * badge move, the node's label travels to the group's header while the header's text fades in, and
 * the node's own decorations fade out.
 */
function Morph({
	element,
	status,
	emphasis,
	hidden,
	enterDelay = 0,
}: {
	element: LaidOutNode | LaidOutGroup
	status: ArchStatus | undefined
	emphasis: Emphasis
	hidden: boolean
	enterDelay?: number
}) {
	const geometry = useGeometry()
	const node = element.type === "node" ? element : undefined
	const asNode = nodeColors(status, emphasis)
	const asGroup = groupColors(status, emphasis)
	const style = asNode.style
	const box = node ? node.shape : element.box
	const kind = node?.kind
	const isTask = kind === "task"
	const opacity = opacityFor(hidden, emphasis, node ? DIM.node : DIM.group)

	// Each form's text, kept while it fades out after the element changed form
	const nodeLabel = useLast(node?.label) ?? element.label ?? ""
	const sublabel = useLast(node ? (node.sublabel ?? "") : undefined)
	const header = (useLast(node ? undefined : element.label) ?? nodeLabel).toUpperCase()

	// Where the node's label sits, and where the group's header starts
	const text = node ? nodeText(node) : undefined
	const headerAt = { x: box.x + 10, y: box.y + 15 }
	const nodeLabelSize = isTask ? METRICS.taskLabelSize : METRICS.labelSize
	const headerWidth = textWidth(header, METRICS.groupLabelSize, METRICS.groupLabelTracking)
	const labelAt = text
		? { x: text.x, y: text.labelY }
		: { x: headerAt.x + textWidth(nodeLabel, nodeLabelSize) / 2, y: headerAt.y }
	const headerFrom = text ? { x: text.x - headerWidth / 2, y: text.labelY } : headerAt
	const sublabelAt = text
		? { x: text.x, y: text.sublabelY }
		: { x: headerAt.x + textWidth(sublabel ?? "", METRICS.sublabelSize) / 2, y: headerAt.y }
	const outline = node && kind !== "database" ? 1 : node ? 0 : 1

	return (
		<motion.g
			data-arch-morph={element.id}
			data-arch-node={node ? element.id : undefined}
			data-arch-group={node ? undefined : element.id}
			data-kind={kind}
			data-status={status ?? "normal"}
			data-emphasis={emphasis}
			data-hidden={hidden}
			initial={{ opacity: 0 }}
			animate={{ opacity }}
			exit={{ opacity: 0 }}
			transition={fadeAfter(enterDelay)}
		>
			<AnimatePresence initial={false}>
				{node?.stack && (
					<motion.g
						key="stack"
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={fade}
					>
						<StackCopies shape={box} stroke={asNode.stroke} rounded={isTask} />
					</motion.g>
				)}
				{kind === "database" && (
					<motion.g
						key="cylinder"
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={fade}
					>
						<Cylinder shape={box} stroke={asNode.stroke} fill={asNode.fill} dashed={style?.dashed === true} />
					</motion.g>
				)}
			</AnimatePresence>

			<motion.rect
				initial={{ x: box.x, y: box.y, width: box.w, height: box.h }}
				animate={{
					x: box.x,
					y: box.y,
					width: box.w,
					height: box.h,
					rx: node ? (isTask ? box.h / 2 : 6) : 8,
					stroke: node ? asNode.stroke : asGroup.stroke,
					fill: node ? asNode.fill : asGroup.fill,
					strokeWidth: node ? 1.25 : 1,
					opacity: outline,
				}}
				transition={{ ...geometry, opacity: fade }}
				strokeDasharray={style?.dashed ? "4 3" : undefined}
			/>

			<LaneMarker shape={box} shown={kind === "thread"} color={style?.stroke} />
			<AnimatePresence initial={false}>
				{kind === "queue" && (
					<motion.g
						key="slots"
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={fade}
					>
						<QueueSlots shape={box} stroke={asNode.stroke} />
					</motion.g>
				)}
			</AnimatePresence>

			<motion.text
				initial={{ opacity: node ? 1 : 0, ...labelAt }}
				animate={{ opacity: node ? 1 : 0, ...labelAt, fill: asNode.text }}
				transition={{ ...geometry, opacity: fadeLabel(node !== undefined) }}
				textAnchor="middle"
				fontSize={nodeLabelSize}
			>
				{nodeLabel}
			</motion.text>
			{sublabel && !isTask && (
				<motion.text
					initial={{ opacity: node ? 1 : 0, ...sublabelAt }}
					animate={{ opacity: node ? 1 : 0, ...sublabelAt }}
					transition={{ ...geometry, opacity: fadeLabel(node !== undefined) }}
					textAnchor="middle"
					fontSize={METRICS.sublabelSize}
					fill="rgba(241, 239, 232, 0.6)"
				>
					{sublabel}
				</motion.text>
			)}
			<motion.text
				initial={{ opacity: node ? 0 : 1, ...(node ? headerFrom : headerAt) }}
				animate={{ opacity: node ? 0 : 1, ...(node ? headerFrom : headerAt), fill: asGroup.label }}
				transition={{ ...geometry, opacity: fadeLabel(node === undefined) }}
				fontSize={METRICS.groupLabelSize}
				style={{ letterSpacing: `${METRICS.groupLabelTracking}em` }}
			>
				{header}
			</motion.text>

			{status === "removed" && node && text && (
				<motion.line
					initial={{ opacity: 0, ...strikeThrough(node.label, text) }}
					animate={{ opacity: 1, ...strikeThrough(node.label, text) }}
					transition={{ ...geometry, opacity: fade }}
					stroke={STATUS.removed.stroke}
					strokeWidth={1.25}
				/>
			)}

			<AnimatePresence>
				{status && (
					<StatusBadge
						key={status}
						status={status}
						at={node ? badgeCenter(box, node.kind) : badgeCenter(box, "group")}
					/>
				)}
			</AnimatePresence>
		</motion.g>
	)
}

// ============================================================================
// Edges
// ============================================================================

function Edge({
	edge,
	labelBox,
	emphasis,
	traveled,
	hidden,
	enterDelay = 0,
}: {
	edge: LaidOutEdge
	labelBox: Box | undefined
	emphasis: Emphasis
	traveled: boolean
	hidden: boolean
	enterDelay?: number
}) {
	const geometry = useGeometry()
	const stroke =
		emphasis === "focus" || traveled
			? "rgba(255, 255, 255, 0.7)"
			: emphasis === "dim"
				? "rgba(255, 255, 255, 0.1)"
				: "rgba(255, 255, 255, 0.38)"
	const d = routePath(edge.route)
	const head = arrowHead(edge.route)

	return (
		<motion.g
			data-arch-edge={edge.id}
			data-emphasis={emphasis}
			data-hidden={hidden}
			initial={{ opacity: 0 }}
			animate={{ opacity: hidden ? 0 : 1 }}
			exit={{ opacity: 0 }}
			transition={fadeAfter(enterDelay)}
		>
			<motion.path
				initial={{ d }}
				animate={{ d, stroke }}
				transition={geometry}
				fill="none"
				strokeWidth={1.25}
				strokeDasharray={edge.dashed ? "4 4" : undefined}
			/>
			<motion.path
				initial={{ d: head }}
				animate={{ d: head, stroke }}
				transition={geometry}
				fill="none"
				strokeWidth={1.25}
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			{edge.label && labelBox && <EdgeLabel text={edge.label} box={labelBox} dim={emphasis === "dim"} />}
		</motion.g>
	)
}

function EdgeLabel({ text, box, dim }: { text: string; box: Box; dim: boolean }) {
	const { x, y, w, h } = box
	const geometry = useGeometry()
	const textAt = { x: midX(box), y: midY(box) + METRICS.edgeLabelSize * 0.35 }
	return (
		<motion.g initial={false} animate={{ opacity: dim ? 0.3 : 1 }} transition={fade}>
			<motion.rect
				initial={{ x, y, width: w }}
				animate={{ x, y, width: w }}
				transition={geometry}
				height={h}
				rx={3}
				fill="#000"
			/>
			<motion.text
				initial={textAt}
				animate={textAt}
				transition={geometry}
				textAnchor="middle"
				fontSize={METRICS.edgeLabelSize}
				fill="rgba(241, 239, 232, 0.75)"
			>
				{text}
			</motion.text>
		</motion.g>
	)
}

// ============================================================================
// Nodes
// ============================================================================

function Node({
	node,
	status,
	emphasis,
	hidden,
	enterDelay = 0,
}: {
	node: LaidOutNode
	status: ArchStatus | undefined
	emphasis: Emphasis
	hidden: boolean
	enterDelay?: number
}) {
	const { shape, kind } = node
	const geometry = useGeometry()
	const { style, stroke, fill, text: textColor } = nodeColors(status, emphasis)
	const isTask = kind === "task"
	const text = nodeText(node)
	const strike = strikeThrough(node.label, text)
	const opacity = opacityFor(hidden, emphasis, DIM.node)

	return (
		<motion.g
			data-arch-node={node.id}
			data-kind={kind}
			data-status={status ?? "normal"}
			data-emphasis={emphasis}
			data-hidden={hidden}
			initial={{ opacity: 0 }}
			animate={{ opacity }}
			exit={{ opacity: 0 }}
			transition={fadeAfter(enterDelay)}
		>
			{node.stack && <StackCopies shape={shape} stroke={stroke} rounded={isTask} />}

			{kind === "database" ? (
				<Cylinder shape={shape} stroke={stroke} fill={fill} dashed={style?.dashed === true} />
			) : (
				<motion.rect
					initial={{ x: shape.x, y: shape.y, width: shape.w, height: shape.h, rx: isTask ? shape.h / 2 : 6 }}
					animate={{
						x: shape.x,
						y: shape.y,
						width: shape.w,
						height: shape.h,
						rx: isTask ? shape.h / 2 : 6,
						stroke,
						fill,
					}}
					transition={geometry}
					strokeWidth={1.25}
					strokeDasharray={style?.dashed ? "4 3" : undefined}
				/>
			)}

			<LaneMarker shape={shape} shown={kind === "thread"} color={style?.stroke} />

			{kind === "queue" && <QueueSlots shape={shape} stroke={stroke} />}

			<AnimatePresence initial={false}>
				<motion.text
					key={node.label}
					initial={{ opacity: 0, x: text.x, y: text.labelY }}
					animate={{ opacity: 1, x: text.x, y: text.labelY, fill: textColor }}
					exit={{ opacity: 0 }}
					transition={{ ...geometry, opacity: fade }}
					textAnchor="middle"
					fontSize={text.size}
				>
					{node.label}
				</motion.text>
			</AnimatePresence>
			{node.sublabel && !isTask && (
				<motion.text
					initial={{ x: text.x, y: text.sublabelY }}
					animate={{ x: text.x, y: text.sublabelY }}
					transition={geometry}
					textAnchor="middle"
					fontSize={METRICS.sublabelSize}
					fill="rgba(241, 239, 232, 0.6)"
				>
					{node.sublabel}
				</motion.text>
			)}

			{status === "removed" && (
				<motion.line
					initial={{ opacity: 0, ...strike }}
					animate={{ opacity: 1, ...strike }}
					transition={{ ...geometry, opacity: fade }}
					stroke={STATUS.removed.stroke}
					strokeWidth={1.25}
				/>
			)}

			<AnimatePresence>
				{status && <StatusBadge key={status} status={status} at={badgeCenter(shape, kind)} />}
			</AnimatePresence>
		</motion.g>
	)
}

/** The line through a removed node's label */
const strikeThrough = (label: string, text: ReturnType<typeof nodeText>) => ({
	x1: text.x - textWidth(label, text.size) / 2 - 2,
	x2: text.x + textWidth(label, text.size) / 2 + 2,
	y1: text.labelY - text.size * 0.32,
	y2: text.labelY - text.size * 0.32,
})

/** Threads get a lane marker on their left edge */
function LaneMarker({ shape, shown, color }: { shape: Box; shown: boolean; color: string | undefined }) {
	const geometry = useGeometry()
	return (
		<motion.rect
			initial={{ x: shape.x + 1, y: shape.y + 6, height: Math.max(0, shape.h - 12), opacity: 0 }}
			animate={{
				x: shape.x + 1,
				y: shape.y + 6,
				height: Math.max(0, shape.h - 12),
				opacity: shown ? 1 : 0,
				fill: color ?? "rgba(255, 255, 255, 0.45)",
			}}
			transition={geometry}
			width={3}
			rx={1.5}
		/>
	)
}

function StackCopies({ shape, stroke, rounded }: { shape: Box; stroke: string; rounded: boolean }) {
	const offset = METRICS.stackOffset
	const geometry = useGeometry()
	return (
		<>
			{[2, 1].map((n) => (
				<motion.rect
					key={n}
					initial={{ x: shape.x + n * offset, y: shape.y - n * offset, width: shape.w, height: shape.h }}
					animate={{ x: shape.x + n * offset, y: shape.y - n * offset, width: shape.w, height: shape.h, stroke }}
					transition={geometry}
					rx={rounded ? shape.h / 2 : 6}
					fill={FILL}
					strokeWidth={1}
					opacity={n === 2 ? 0.35 : 0.6}
				/>
			))}
		</>
	)
}

function cylinderPaths(shape: Box): { body: string; rim: string } {
	const cap = METRICS.databaseCap
	const { x, y, w, h } = shape
	const rx = w / 2
	return {
		body: `M ${x} ${y + cap} A ${rx} ${cap} 0 0 1 ${x + w} ${y + cap} L ${x + w} ${y + h - cap} A ${rx} ${cap} 0 0 1 ${x} ${y + h - cap} Z`,
		rim: `M ${x} ${y + cap} A ${rx} ${cap} 0 0 0 ${x + w} ${y + cap}`,
	}
}

function Cylinder({ shape, stroke, fill, dashed }: { shape: Box; stroke: string; fill: string; dashed: boolean }) {
	const { body, rim } = cylinderPaths(shape)
	const geometry = useGeometry()
	return (
		<>
			<motion.path
				initial={{ d: body }}
				animate={{ d: body, stroke, fill }}
				transition={geometry}
				strokeWidth={1.25}
				strokeDasharray={dashed ? "4 3" : undefined}
			/>
			<motion.path
				initial={{ d: rim }}
				animate={{ d: rim, stroke }}
				transition={geometry}
				fill="none"
				strokeWidth={1.25}
			/>
		</>
	)
}

function QueueSlots({ shape, stroke }: { shape: Box; stroke: string }) {
	const geometry = useGeometry()
	return (
		<>
			{[10, 16, 22].map((inset) => (
				<motion.line
					key={inset}
					initial={false}
					animate={{
						x1: shape.x + shape.w - inset,
						x2: shape.x + shape.w - inset,
						y1: shape.y + 7,
						y2: shape.y + shape.h - 7,
						stroke,
					}}
					transition={geometry}
					strokeWidth={1}
				/>
			))}
		</>
	)
}

function StatusGlyph({ status }: { status: ArchStatus }) {
	const { badge, glyph } = STATUS[status]
	return (
		<>
			<circle r={METRICS.badgeRadius} fill={badge} stroke="#000" strokeWidth={1.5} />
			<path
				d={glyph}
				fill={status === "active" ? "#000" : "none"}
				stroke="#000"
				strokeWidth={1.6}
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</>
	)
}

/** Sits on an element's top right corner, clear of its text */
function StatusBadge({ status, at }: { status: ArchStatus; at: { x: number; y: number } }) {
	const geometry = useGeometry()
	const reduceMotion = useReducedMotion()
	return (
		<motion.g
			data-arch-badge={status}
			initial={{ opacity: 0, ...at }}
			animate={{ opacity: 1, ...at }}
			exit={{ opacity: 0 }}
			transition={{ ...geometry, opacity: fade }}
		>
			{status === "active" && !reduceMotion && (
				<motion.circle
					fill="none"
					stroke={STATUS.active.badge}
					strokeWidth={1}
					initial={{ r: METRICS.badgeRadius, opacity: 0.7 }}
					animate={{ r: METRICS.badgeRadius + 6, opacity: 0 }}
					transition={{ duration: 1.4, repeat: Number.POSITIVE_INFINITY, ease: "easeOut" }}
				/>
			)}
			<StatusGlyph status={status} />
		</motion.g>
	)
}

/** What each status in this flow means; the ones on screen now are lit */
function Legend({ items, current }: { items: readonly ArchLegendItem[]; current: ReadonlySet<ArchStatus> }) {
	return (
		<ul className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs" data-arch-legend>
			{items.map(({ status, label }) => (
				<motion.li
					key={status}
					className="flex items-center gap-1.5"
					style={{ color: TEXT }}
					initial={false}
					animate={{ opacity: current.has(status) ? 1 : 0.4 }}
					transition={fade}
				>
					<svg width={15} height={15} viewBox="-8 -8 16 16" aria-hidden="true">
						<StatusGlyph status={status} />
					</svg>
					{label}
				</motion.li>
			))}
		</ul>
	)
}

// ============================================================================
// Notes
// ============================================================================

function Note({
	id,
	text,
	box,
	status,
	hidden,
	dim,
}: {
	id: string
	text: string
	box: Box
	status: ArchStatus | undefined
	hidden: boolean
	dim: boolean
}) {
	const { x, y, w, h } = box
	const geometry = useGeometry()
	const accent = status ? STATUS[status].stroke : "rgba(255, 255, 255, 0.32)"

	return (
		<motion.g
			data-arch-note={id}
			initial={{ opacity: 0 }}
			animate={{ opacity: hidden ? 0 : dim ? 0.3 : 1 }}
			exit={{ opacity: 0 }}
			transition={fade}
		>
			<motion.rect
				initial={{ x, y, width: w }}
				animate={{ x, y, width: w, stroke: accent }}
				transition={geometry}
				height={h}
				rx={h / 2}
				fill="#000"
				strokeWidth={1}
			/>
			<motion.text
				initial={{ x: x + w / 2, y: y + h / 2 + METRICS.noteSize * 0.35 }}
				animate={{ x: x + w / 2, y: y + h / 2 + METRICS.noteSize * 0.35 }}
				transition={geometry}
				textAnchor="middle"
				fontSize={METRICS.noteSize}
				fill="rgba(241, 239, 232, 0.85)"
			>
				{text}
			</motion.text>
		</motion.g>
	)
}

// ============================================================================
// Packets
// ============================================================================

const PAUSE = 0.6

const hopDuration = (route: Route) => Math.min(1.4, Math.max(0.45, routeLength(route) / 220))

/** A dot that travels the routes in turn, rests, and goes again */
function Packet({ routes, delay }: { routes: readonly Route[]; delay: number }) {
	const reduceMotion = useReducedMotion()
	const durations = useMemo(() => routes.map(hopDuration), [routes])
	const total = durations.reduce((a, b) => a + b, 0)
	const start = routeStart(routes[0])
	const end = routeEnd(routes[routes.length - 1])
	const x = useMotionValue(start.x)
	const y = useMotionValue(start.y)
	const opacity = useMotionValue(0)

	useAnimationFrame((time) => {
		if (reduceMotion) return
		const t = time / 1000 - delay
		if (t < 0) return
		const cycle = t % (total + PAUSE)
		if (cycle >= total) {
			opacity.set(0)
			return
		}
		let elapsed = cycle
		let index = 0
		while (index < durations.length - 1 && elapsed > durations[index]) {
			elapsed -= durations[index]
			index++
		}
		const progress = Math.min(1, elapsed / durations[index])
		const eased = progress < 0.5 ? 2 * progress * progress : 1 - (-2 * progress + 2) ** 2 / 2
		const point = pointAlong(routes[index], eased)
		x.set(point.x)
		y.set(point.y)
		opacity.set(cycle < 0.12 ? cycle / 0.12 : 1)
	})

	if (reduceMotion) {
		return <circle cx={end.x} cy={end.y} r={3.5} fill={TEXT} />
	}

	return (
		<motion.g style={{ opacity }} data-arch-packet>
			<motion.circle cx={x} cy={y} r={7} fill={TEXT} opacity={0.16} />
			<motion.circle cx={x} cy={y} r={3.5} fill={TEXT} />
		</motion.g>
	)
}
