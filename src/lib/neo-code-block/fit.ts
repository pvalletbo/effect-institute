/**
 * Fitting code to its box: the largest font size at which every line of a slideshow fits the
 * width it has, so long lines shrink the text instead of running off the side.
 *
 * The size comes from the longest line in ANY frame, not the current one, so it holds still while
 * the code animates from step to step.
 *
 * @module
 */

import { type CodeSlideshow, expandFrame } from "@/lib/animated-code/slideshow"

/**
 * Smallest code font size, in px. Below this the code stops shrinking and the overflow is cut off
 * behind a fade instead. 10px is the size the code block used on small screens before it fitted
 * itself (`text-[10px]`), and the size under which the build warns about diagram text. Commit Mono
 * at 10px has a large x-height and stays legible on phone screens.
 */
export const CODE_MIN_FONT_SIZE = 10

/** Fitted sizes snap down to this step, so small resizes don't lay the code out again */
export const FONT_SIZE_STEP = 0.25

/** Room a status indicator takes after its text: `ml-1` and a `w-4` icon (see LineParts) */
export const STATUS_SLOT_PX = 20

/** Room an inline output box adds around its text: `ml-2`, `px-2`, a `size-4` arrow and `mr-2` (see LineParts) */
export const INLINE_OUTPUT_PX = 48

/** One way a frame shows a line: its visible text, plus room it needs beyond that text */
export interface LineExtent {
	readonly text: string
	/** Fixed-size extras on the line, in px; they don't grow with the font */
	readonly extraPx: number
}

/** Every distinct way any frame of the slideshow shows a line */
export function lineExtents(data: CodeSlideshow): LineExtent[] {
	const extents = new Map<string, LineExtent>()
	for (const frameState of data.frames) {
		const frame = expandFrame(frameState, data.template)
		frame.lines.forEach((line, index) => {
			const statuses = frame.status?.ranges[index]?.length ?? 0
			const outputs = line.parts.filter((part) => part.isVisible && part.inline === "output").length
			const extraPx = statuses * STATUS_SLOT_PX + outputs * INLINE_OUTPUT_PX
			const key = `${extraPx}\u0000${line.text}`
			if (!extents.has(key)) extents.set(key, { text: line.text, extraPx })
		})
	}
	return [...extents.values()]
}

/**
 * How wide a line is at font size `f`: `perPx * f + fixedPx`. The fixed part holds whatever
 * doesn't scale with the font, such as letter spacing inherited in px and status icons.
 */
export interface LineWidth {
	readonly perPx: number
	readonly fixedPx: number
}

export interface CodeFit {
	readonly fontSize: number
	/** Some line is wider than the box even at the smallest size */
	readonly overflows: boolean
}

/**
 * The font size for code in a box `width` px wide: the largest size, at most `max`, at which every
 * line fits, snapped down to {@link FONT_SIZE_STEP}. When even `min` is too large, the result is
 * `min` and `overflows` is set. A box that hasn't been laid out (width 0) gets `max`.
 */
export function fitFontSize({
	width,
	lines,
	min,
	max,
}: {
	readonly width: number
	readonly lines: readonly LineWidth[]
	readonly min: number
	readonly max: number
}): CodeFit {
	if (!(width > 0)) return { fontSize: max, overflows: false }
	const floor = Math.min(min, max)

	let fit = max
	for (const { perPx, fixedPx } of lines) {
		if (!(perPx > 0)) continue
		fit = Math.min(fit, (width - fixedPx) / perPx)
	}
	if (fit >= max) return { fontSize: max, overflows: false }

	// The epsilon keeps a size that lands exactly on a step from dropping a whole step
	const stepped = Math.floor(fit / FONT_SIZE_STEP + 1e-6) * FONT_SIZE_STEP
	return stepped >= floor ? { fontSize: stepped, overflows: false } : { fontSize: floor, overflows: true }
}
