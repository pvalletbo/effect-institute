/**
 * Which visual a phone in portrait shows: the diagram (the section's step-driven
 * component) or the code. A portrait phone has room for one of them, so the
 * player follows the narration and shows whichever one is animating.
 *
 * The plan is a pure function of the section's resolved step times, the same
 * arrays that drive the two visuals (`componentStepTimes` and `stepTimes`), so
 * it follows seeks and replays exactly like the visuals do.
 *
 * Rules:
 * - Each step that fires (index 1 and up; index 0 is the base state at 0s) asks
 *   for its own visual.
 * - When both visuals step on the same word, the player switches to the one
 *   that isn't showing, so a section that animates both together alternates
 *   between them instead of hiding one for good.
 * - Before the first step, the player shows the visual whose first step comes
 *   first (the diagram when they tie, or when nothing has timings).
 * - A visual stays at least `minDwell` seconds before the next switch, so two
 *   steps a moment apart don't flash. A switch still waiting on that delay is
 *   dropped if a later step asks for the visual already showing.
 */

export type PhoneVisual = "diagram" | "code"

export interface VisualSegment {
	/** Audio time (seconds) this segment starts at */
	readonly start: number
	readonly visual: PhoneVisual
}

export interface VisualSchedule {
	/** Ordered by start; the first one starts at 0 */
	readonly segments: readonly VisualSegment[]
}

export interface VisualTimes {
	/** Step times of the diagram, or null when the section has none */
	readonly diagram: readonly number[] | null
	/** Step times of the code, or null when the section has none */
	readonly code: readonly number[] | null
}

/** Shortest time (audio seconds) a visual stays on screen before an automatic switch */
export const MIN_DWELL = 1.25

/** Steps closer than this (seconds) count as firing together */
const SAME_TIME = 0.05

interface StepGroup {
	time: number
	visuals: Set<PhoneVisual>
}

function groupSteps(times: VisualTimes): StepGroup[] {
	const steps: { time: number; visual: PhoneVisual }[] = []
	for (const visual of ["diagram", "code"] as const) {
		const list = times[visual]
		if (!list) continue
		// Index 0 is the base state, shown from the start
		for (const time of list.slice(1)) {
			if (Number.isFinite(time)) steps.push({ time, visual })
		}
	}
	steps.sort((a, b) => a.time - b.time)

	const groups: StepGroup[] = []
	for (const step of steps) {
		const last = groups[groups.length - 1]
		if (last && step.time - last.time <= SAME_TIME) {
			last.visuals.add(step.visual)
		} else {
			groups.push({ time: step.time, visuals: new Set([step.visual]) })
		}
	}
	return groups
}

const other = (visual: PhoneVisual): PhoneVisual => (visual === "diagram" ? "code" : "diagram")

export function planVisualSchedule(times: VisualTimes, minDwell = MIN_DWELL): VisualSchedule {
	const hasDiagram = times.diagram !== null
	const hasCode = times.code !== null
	if (!hasDiagram && !hasCode) return { segments: [] }
	if (!hasDiagram || !hasCode) return { segments: [{ start: 0, visual: hasDiagram ? "diagram" : "code" }] }

	const groups = groupSteps(times)
	const [first, ...rest] = groups
	const initial: PhoneVisual = first && first.visuals.size === 1 ? [...first.visuals][0] : "diagram"
	const segments: VisualSegment[] = [{ start: 0, visual: initial }]

	for (const group of rest) {
		// A switch that hasn't started by now is superseded by this step
		while (segments.length > 1 && segments[segments.length - 1].start > group.time) {
			segments.pop()
		}
		const current = segments[segments.length - 1]
		const wanted = group.visuals.size === 1 ? [...group.visuals][0] : other(current.visual)
		if (wanted === current.visual) continue
		segments.push({ start: Math.max(group.time, current.start + minDwell), visual: wanted })
	}

	return { segments }
}

/** Index of the segment playing at `time`, or -1 when the schedule is empty */
export function segmentIndexAt(schedule: VisualSchedule, time: number): number {
	const { segments } = schedule
	if (segments.length === 0) return -1
	let index = 0
	for (let i = 1; i < segments.length; i++) {
		if (segments[i].start <= time) index = i
		else break
	}
	return index
}

/**
 * A manual choice ("show me the code") made while a segment is playing. It holds
 * for the rest of that segment, so it ends at the next automatic switch, or when
 * the section changes.
 */
export interface ManualChoice {
	readonly sectionId: string
	readonly segment: number
	readonly visual: PhoneVisual
}

export function resolveVisual(
	schedule: VisualSchedule,
	segment: number,
	sectionId: string,
	choice: ManualChoice | null,
): PhoneVisual | null {
	const auto = schedule.segments[segment]?.visual ?? null
	if (auto === null) return null
	if (choice && choice.sectionId === sectionId && choice.segment === segment) return choice.visual
	return auto
}

/** The choice to store when the user picks `visual`: none when it is what the narration shows anyway */
export function chooseVisual(
	schedule: VisualSchedule,
	segment: number,
	sectionId: string,
	visual: PhoneVisual,
): ManualChoice | null {
	const auto = schedule.segments[segment]?.visual ?? null
	if (auto === null || auto === visual) return null
	return { sectionId, segment, visual }
}
