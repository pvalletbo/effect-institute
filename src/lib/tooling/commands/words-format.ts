/**
 * Pure formatting for `narrate words`.
 *
 * @module
 */

import { findTriggerMatches } from "@/lib/text"
import type { WordTiming } from "@/lib/tooling/types"

/**
 * One output row per word: index, word, nth, timing and flags. `#n` is the `nth` that makes
 * `on("<this word>")` fire here: it counts every earlier word that ref matches, prefix matches
 * included. With `find`, rows where that ref matches are marked with the match's nth.
 */
export function formatWordRows(
	wordTimings: readonly Pick<WordTiming, "word" | "start" | "end" | "style" | "paragraphBreak" | "listItem">[],
	find?: string,
): string[] {
	const words = wordTimings.map((w) => w.word)
	const marks = new Map<number, string>()
	if (find !== undefined) {
		findTriggerMatches(find, words).forEach((match, i) => {
			const nth = `◀ "${find}" nth=${i + 1}${match.prefix ? " (prefix)" : ""}`
			marks.set(match.word, marks.has(match.word) ? `${marks.get(match.word)}, ${nth}` : nth)
			for (let w = match.word + 1; w <= match.lastWord; w++) if (!marks.has(w)) marks.set(w, "◀ ⋮")
		})
	}

	return wordTimings.map((w, i) => {
		const nth = findTriggerMatches(w.word, words).findIndex((match) => match.word === i) + 1
		const styleStr = w.style ? ` (${Object.keys(w.style).join(", ")})` : ""
		const breakStr = w.paragraphBreak ? " ¶" : ""
		const listStr = w.listItem ? " •" : ""
		const nthStr = nth > 0 ? `#${nth}` : "-"
		const mark = marks.has(i) ? `  ${marks.get(i)}` : ""

		return `${String(i).padStart(3)}: ${w.word.padEnd(20)} ${nthStr.padEnd(4)} ${w.start.toFixed(2)}s - ${w.end.toFixed(2)}s${styleStr}${breakStr}${listStr}${mark}`
	})
}
