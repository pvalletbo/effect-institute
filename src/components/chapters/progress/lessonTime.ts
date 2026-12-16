/**
 * The lesson as one timeline: its sections play straight through, so the player shows where the
 * whole lesson is, not only the section. A section's audio isn't loaded until it plays, so its
 * length comes from its word timings until then.
 */

interface TimedSection {
	readonly audioFile?: string | undefined
	readonly wordTimings: readonly { readonly end: number }[]
}

/** Silence after the last word, before a section's audio ends */
const TAIL_SECONDS = 0.6

/** A section's length in seconds: its last word's end, plus the usual silence; 0 without narration */
export function estimatedLength(section: TimedSection): number {
	if (!section.audioFile) return 0
	const last = section.wordTimings[section.wordTimings.length - 1]
	return last ? last.end + TAIL_SECONDS : 0
}

export interface LessonTime {
	/** Seconds of the lesson before the current moment */
	readonly elapsed: number
	readonly total: number
	/** Each section's length, the active one's from its loaded audio when known */
	readonly lengths: readonly number[]
}

/** Where the lesson is: the sections before the active one, plus the time into it */
export function lessonTime(
	sections: readonly TimedSection[],
	activeIndex: number,
	clock: { readonly currentTime: number; readonly duration: number },
): LessonTime {
	const lengths = sections.map(estimatedLength)
	if (clock.duration > 0 && activeIndex >= 0 && activeIndex < lengths.length) lengths[activeIndex] = clock.duration
	let before = 0
	for (let i = 0; i < activeIndex && i < lengths.length; i++) before += lengths[i]
	const total = lengths.reduce((sum, length) => sum + length, 0)
	return { elapsed: Math.min(total, before + clock.currentTime), total, lengths }
}
