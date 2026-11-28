/**
 * Step-driven architecture diagram.
 *
 * Draws a view of an `arch.diagram(...)` (see `src/lib/architecture/dsl.ts`) and animates between
 * the frames its steps resolve to: elements that exist in both frames move and resize into place,
 * new ones fade in, removed ones fade out, and packets travel along their path.
 */

import { AnimatePresence, motion, useAnimationFrame, useMotionValue, useReducedMotion } from "motion/react"
import { useMemo } from "react"
import {
	arrowHead,
	type Box,
	type Curve,
	curvePath,
	type Emphasis,
	emphasisOf,
	hiddenIds,
	type LaidOutEdge,
	type LaidOutGroup,
	type LaidOutNode,
	layoutView,
	METRICS,
	notePlacement,
	packetCurves,
	pointAt,
	textWidth,
	unionBox,
} from "@/lib/architecture/layout"
import type { ArchitectureState, ArchStatus } from "@/lib/architecture/types"
import type { StepDrivenComponentProps } from "./componentRegistry"

const geometry = { type: "spring" as const, visualDuration: 0.6, bounce: 0.12 }
const fade = { duration: 0.35 }

const TEXT = "#f1efe8"
const BORDER = "rgba(255, 255, 255, 0.24)"
const BORDER_FOCUS = "rgba(255, 255, 255, 0.6)"
const FILL = "#0b0b0c"

interface StatusStyle {
	readonly stroke: string
	readonly fill: string
	readonly dot: string
	readonly dashed?: boolean
	readonly text?: string
}

const STATUS: Record<ArchStatus, StatusStyle> = {
	active: { stroke: "#60a5fa", fill: "rgba(96, 165, 250, 0.13)", dot: "#60a5fa" },
	waiting: {
		stroke: "rgba(255, 255, 255, 0.34)",
		fill: "#060606",
		dot: "rgba(255, 255, 255, 0.45)",
		dashed: true,
		text: "rgba(241, 239, 232, 0.6)",
	},
	blocked: { stroke: "#fbbf24", fill: "rgba(251, 191, 36, 0.11)", dot: "#fbbf24" },
	error: { stroke: "#f87171", fill: "rgba(248, 113, 113, 0.13)", dot: "#f87171" },
	success: { stroke: "#34d399", fill: "rgba(52, 211, 153, 0.11)", dot: "#34d399" },
	added: { stroke: "#34d399", fill: "rgba(52, 211, 153, 0.07)", dot: "#34d399", dashed: true },
	removed: {
		stroke: "#f87171",
		fill: "rgba(0, 0, 0, 0)",
		dot: "#f87171",
		dashed: true,
		text: "rgba(241, 239, 232, 0.4)",
	},
}

const opacityFor = (hidden: boolean, emphasis: Emphasis, dimTo: number) => (hidden ? 0 : emphasis === "dim" ? dimTo : 1)

export function ArchitectureDiagram({ state }: StepDrivenComponentProps<ArchitectureState>) {
	const { diagram, frame, viewBox } = state
	const view = diagram.views[frame.view]
	const layout = useMemo(
		() => layoutView(view, { moves: frame.moves, labels: frame.labels }),
		[view, frame.moves, frame.labels],
	)
	const hidden = useMemo(() => hiddenIds(layout, frame.hidden), [layout, frame.hidden])
	const emphasis = useMemo(() => emphasisOf(layout, frame.focus), [layout, frame.focus])

	// Edges a packet is traveling along this step light up
	const traveled = useMemo(() => {
		const pairs = new Set<string>()
		for (const packet of frame.packets) {
			for (let i = 0; i + 1 < packet.path.length; i++) {
				pairs.add(`${packet.path[i]}->${packet.path[i + 1]}`)
				pairs.add(`${packet.path[i + 1]}->${packet.path[i]}`)
			}
		}
		return pairs
	}, [frame.packets])

	const packets = useMemo(
		() => frame.packets.map((packet) => packetCurves(layout, packet.path)).filter((curves) => curves.length > 0),
		[layout, frame.packets],
	)

	const notes = Object.entries(frame.notes).flatMap(([id, text]) => {
		const box = notePlacement(layout, id, text)
		return box ? [{ id, text, box }] : []
	})

	// Center what's visible, so diagrams that grow or shrink between steps stay balanced
	const [vx, vy, vw, vh] = viewBox
	const visible = useMemo(() => {
		const boxes = [...layout.nodes, ...layout.groups].filter((e) => !hidden.has(e.id)).map((e) => e.box)
		return boxes.length > 0 ? unionBox(boxes) : layout.bounds
	}, [layout, hidden])
	const dx = Math.round(vx + vw / 2 - (visible.x + visible.w / 2))
	const dy = Math.round(vy + vh / 2 - (visible.y + visible.h / 2))

	// A different diagram (the next section's) starts fresh instead of morphing from this one
	const identity = `${Object.keys(diagram.views).join("|")}@${viewBox.join(",")}`

	return (
		<div className="w-full font-mono select-none py-2" data-arch-view={frame.view}>
			<motion.svg
				key={identity}
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				transition={fade}
				viewBox={viewBox.join(" ")}
				className="block w-full h-auto mx-auto"
				style={{ maxHeight: "min(44vh, 420px)", letterSpacing: 0, overflow: "visible" }}
				role="img"
				aria-label={`Architecture diagram: ${layout.nodes.map((n) => n.label).join(", ")}`}
			>
				<motion.g initial={{ x: dx, y: dy }} animate={{ x: dx, y: dy }} transition={geometry}>
					<AnimatePresence initial={false}>
						{layout.groups.map((group) => (
							<GroupFrame
								key={group.id}
								group={group}
								status={frame.status[group.id]}
								emphasis={emphasis(group.id)}
								hidden={hidden.has(group.id)}
							/>
						))}
					</AnimatePresence>

					<AnimatePresence initial={false}>
						{layout.edges.map((edge) => (
							<Edge
								key={edge.id}
								edge={edge}
								emphasis={emphasis(edge.id)}
								traveled={traveled.has(`${edge.from}->${edge.to}`)}
								hidden={hidden.has(edge.id)}
							/>
						))}
					</AnimatePresence>

					<AnimatePresence initial={false}>
						{layout.nodes.map((node) => (
							<Node
								key={`${node.id}:${node.kind === "database" ? "cylinder" : "box"}`}
								node={node}
								status={frame.status[node.id]}
								emphasis={emphasis(node.id)}
								hidden={hidden.has(node.id)}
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

					{packets.map((curves, index) => (
						<Packet
							// A new step restarts its packets
							key={`${frame.view}:${index}:${frame.packets[index]?.path.join(">")}`}
							curves={curves}
							delay={index * 0.35}
						/>
					))}
				</motion.g>
			</motion.svg>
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
}: {
	group: LaidOutGroup
	status: ArchStatus | undefined
	emphasis: Emphasis
	hidden: boolean
}) {
	const { box } = group
	const style = status ? STATUS[status] : undefined
	const stroke = style?.stroke ?? (emphasis === "focus" ? "rgba(255, 255, 255, 0.45)" : "rgba(255, 255, 255, 0.16)")
	const fill = style ? style.fill.replace(/[\d.]+\)$/, "0.05)") : "rgba(255, 255, 255, 0.018)"
	const opacity = opacityFor(hidden, emphasis, 0.35)

	return (
		<motion.g
			data-arch-group={group.id}
			data-status={status ?? "normal"}
			data-emphasis={emphasis}
			data-hidden={hidden}
			initial={{ opacity: 0 }}
			animate={{ opacity }}
			exit={{ opacity: 0 }}
			transition={fade}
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
						fill={style?.stroke ?? "rgba(241, 239, 232, 0.5)"}
						style={{ letterSpacing: `${METRICS.groupLabelTracking}em` }}
					>
						{group.label.toUpperCase()}
					</motion.text>
				</AnimatePresence>
			)}
		</motion.g>
	)
}

// ============================================================================
// Edges
// ============================================================================

function Edge({
	edge,
	emphasis,
	traveled,
	hidden,
}: {
	edge: LaidOutEdge
	emphasis: Emphasis
	traveled: boolean
	hidden: boolean
}) {
	const stroke =
		emphasis === "focus" || traveled
			? "rgba(255, 255, 255, 0.7)"
			: emphasis === "dim"
				? "rgba(255, 255, 255, 0.1)"
				: "rgba(255, 255, 255, 0.3)"
	const d = curvePath(edge.curve)
	const head = arrowHead(edge.curve)
	const mid = pointAt(edge.curve, 0.5)

	return (
		<motion.g
			data-arch-edge={edge.id}
			data-emphasis={emphasis}
			data-hidden={hidden}
			initial={{ opacity: 0 }}
			animate={{ opacity: hidden ? 0 : 1 }}
			exit={{ opacity: 0 }}
			transition={fade}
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
			{edge.label && <EdgeLabel text={edge.label} at={mid} dim={emphasis === "dim"} />}
		</motion.g>
	)
}

function EdgeLabel({ text, at, dim }: { text: string; at: { x: number; y: number }; dim: boolean }) {
	const w = textWidth(text, METRICS.edgeLabelSize) + 8
	const h = METRICS.edgeLabelSize + 5
	return (
		<motion.g initial={false} animate={{ opacity: dim ? 0.3 : 1 }} transition={fade}>
			<motion.rect
				initial={{ x: at.x - w / 2, y: at.y - h / 2 }}
				animate={{ x: at.x - w / 2, y: at.y - h / 2 }}
				transition={geometry}
				width={w}
				height={h}
				rx={3}
				fill="#000"
			/>
			<motion.text
				initial={{ x: at.x, y: at.y + METRICS.edgeLabelSize * 0.35 }}
				animate={{ x: at.x, y: at.y + METRICS.edgeLabelSize * 0.35 }}
				transition={geometry}
				textAnchor="middle"
				fontSize={METRICS.edgeLabelSize}
				fill="rgba(241, 239, 232, 0.55)"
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
}: {
	node: LaidOutNode
	status: ArchStatus | undefined
	emphasis: Emphasis
	hidden: boolean
}) {
	const { shape, kind } = node
	const style = status ? STATUS[status] : undefined
	const stroke = style?.stroke ?? (emphasis === "focus" ? BORDER_FOCUS : BORDER)
	const fill = style?.fill ?? FILL
	const isTask = kind === "task"
	const cap = kind === "database" ? METRICS.databaseCap : 0
	const centerX = shape.x + shape.w / 2
	const bodyCenterY = shape.y + cap + (shape.h - cap) / 2
	const labelSize = isTask ? METRICS.taskLabelSize : METRICS.labelSize
	const labelY = node.sublabel ? bodyCenterY - 2 : bodyCenterY + labelSize * 0.36
	const textColor = style?.text ?? TEXT
	const opacity = opacityFor(hidden, emphasis, 0.22)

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
			transition={fade}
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

			{/* Threads get a lane marker on their left edge */}
			<motion.rect
				initial={{ x: shape.x + 1, y: shape.y + 6, height: Math.max(0, shape.h - 12), opacity: 0 }}
				animate={{
					x: shape.x + 1,
					y: shape.y + 6,
					height: Math.max(0, shape.h - 12),
					opacity: kind === "thread" ? 1 : 0,
					fill: style?.stroke ?? "rgba(255, 255, 255, 0.45)",
				}}
				transition={geometry}
				width={3}
				rx={1.5}
			/>

			{kind === "queue" && <QueueSlots shape={shape} stroke={stroke} />}

			<AnimatePresence initial={false}>
				<motion.text
					key={node.label}
					initial={{ opacity: 0, x: centerX, y: labelY }}
					animate={{ opacity: 1, x: centerX, y: labelY, fill: textColor }}
					exit={{ opacity: 0 }}
					transition={{ ...geometry, opacity: fade }}
					textAnchor="middle"
					fontSize={labelSize}
				>
					{node.label}
				</motion.text>
			</AnimatePresence>
			{node.sublabel && (
				<motion.text
					initial={{ x: centerX, y: bodyCenterY + 13 }}
					animate={{ x: centerX, y: bodyCenterY + 13 }}
					transition={geometry}
					textAnchor="middle"
					fontSize={METRICS.sublabelSize}
					fill="rgba(241, 239, 232, 0.45)"
				>
					{node.sublabel}
				</motion.text>
			)}

			{status === "removed" && (
				<motion.line
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					x1={centerX - textWidth(node.label, labelSize) / 2 - 2}
					x2={centerX + textWidth(node.label, labelSize) / 2 + 2}
					y1={labelY - labelSize * 0.32}
					y2={labelY - labelSize * 0.32}
					stroke={STATUS.removed.stroke}
					strokeWidth={1.25}
				/>
			)}

			<AnimatePresence>
				{style && (
					<StatusDot
						key={status}
						x={shape.x + shape.w - (isTask ? 10 : 9)}
						y={isTask ? shape.y + shape.h / 2 : shape.y + cap + 9}
						color={style.dot}
						pulse={status === "active"}
					/>
				)}
			</AnimatePresence>
		</motion.g>
	)
}

function StackCopies({ shape, stroke, rounded }: { shape: Box; stroke: string; rounded: boolean }) {
	const offset = METRICS.stackOffset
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

function StatusDot({ x, y, color, pulse }: { x: number; y: number; color: string; pulse: boolean }) {
	const reduceMotion = useReducedMotion()
	return (
		<motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
			{pulse && !reduceMotion && (
				<motion.circle
					cx={x}
					cy={y}
					fill="none"
					stroke={color}
					strokeWidth={1}
					initial={{ r: 2.5, opacity: 0.7 }}
					animate={{ r: 8, opacity: 0 }}
					transition={{ duration: 1.4, repeat: Number.POSITIVE_INFINITY, ease: "easeOut" }}
				/>
			)}
			<motion.circle
				initial={{ cx: x, cy: y }}
				animate={{ cx: x, cy: y }}
				transition={geometry}
				r={2.75}
				fill={color}
			/>
		</motion.g>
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

const hopDuration = (curve: Curve) =>
	Math.min(1.1, Math.max(0.45, Math.hypot(curve.p3.x - curve.p0.x, curve.p3.y - curve.p0.y) / 220))

/** A dot that travels the curves in turn, rests, and goes again */
function Packet({ curves, delay }: { curves: readonly Curve[]; delay: number }) {
	const reduceMotion = useReducedMotion()
	const durations = useMemo(() => curves.map(hopDuration), [curves])
	const total = durations.reduce((a, b) => a + b, 0)
	const start = curves[0].p0
	const end = curves[curves.length - 1].p3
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
		const point = pointAt(curves[index], eased)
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
