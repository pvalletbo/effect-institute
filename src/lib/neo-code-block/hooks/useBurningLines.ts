import { useReducedMotion } from "motion/react"
import React from "react"
import type { CodeSlideshow, Frame, FrameLine } from "@/lib/animated-code/slideshow"
import { BURN_COLLAPSE_MS } from "../constants"

export interface BurningLine {
	/** Unique per burn, so burning the same line again starts a new fire */
	readonly key: string
	readonly line: FrameLine
	/** Its row when it started to burn; the row's position follows the current line height */
	readonly lineIndex: number
	readonly startedAt: number
}

interface BurnState {
	readonly data: CodeSlideshow
	readonly snapshot: number
	readonly lines: readonly FrameLine[]
	readonly burning: readonly BurningLine[]
}

/**
 * Lines on fire. A fire starts when playback moves forward into a frame that burns a line the
 * previous frame showed, and outlives that frame: it ends when it burns out, when playback moves
 * back, or when the line returns. With reduced motion nothing burns, and lines just fade.
 */
export function useBurningLines(data: CodeSlideshow, snapshot: number, frame: Frame | null) {
	const reduceMotion = useReducedMotion()
	const lines = frame?.lines ?? []
	const [state, setState] = React.useState<BurnState>(() => ({ data, snapshot, lines, burning: [] }))

	// Adjusted while rendering, so the frame that hides a line never paints without its fire
	if (state.data !== data || state.snapshot !== snapshot) {
		const forward = state.data === data && snapshot > state.snapshot
		const startedAt = performance.now()
		const started = (forward && !reduceMotion ? (frame?.burningLines ?? []) : []).flatMap((lineId): BurningLine[] => {
			const index = state.lines.findIndex((l) => l.lineId === lineId)
			const line = state.lines[index]
			if (!line || line.text.trim() === "") return []
			return [{ key: `${lineId}@${startedAt}`, line, lineIndex: index, startedAt }]
		})
		const returned = new Set(lines.map((l) => l.lineId))
		const kept = forward ? state.burning.filter((b) => !returned.has(b.line.lineId)) : []
		setState({ data, snapshot, lines, burning: [...kept, ...started] })
	}

	const extinguish = React.useCallback(
		(key: string) => setState((s) => ({ ...s, burning: s.burning.filter((b) => b.key !== key) })),
		[],
	)

	/** Milliseconds until the gap may close: the other lines wait for the text to be gone */
	const now = performance.now()
	const collapseIn = state.burning.reduce((ms, b) => Math.max(ms, b.startedAt + BURN_COLLAPSE_MS - now), 0)

	return { burning: state.burning, collapseIn, extinguish }
}
