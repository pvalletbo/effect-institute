/**
 * Step triggers: find where a word or phrase ref is spoken in a transcript.
 *
 * A ref and the transcript are both split into tokens: each is lowercased and stripped of common
 * punctuation ({@link normalizeWord}), markdown markers and curly quotes, then split on whitespace,
 * hyphens, dashes and slashes. So `"hand-off"`, `"hand off"` and the transcript word `hand-off`
 * are the same two tokens, and a backticked code name with spaces (`` `Result<A, E>` ``) is
 * several tokens in one transcript word.
 *
 * A ref matches where its tokens appear consecutively, starting at the first token of a
 * transcript word. Every token but the last must be equal; the last may also be the start of a
 * longer token when it has 3+ characters (`"check"` matches `checks`, `"Promise"` matches
 * `Promise<Order>`). The step fires on the word the match starts at.
 *
 * @module
 */

import { normalizeWord } from "./normalize"

/** Characters dropped on top of {@link normalizeWord}: markdown markers and curly quotes */
const DROPPED = /[`*“”‘’]/g

/** Token separators: whitespace, hyphens and dashes, slashes */
const SEPARATORS = /[\s/\-‐‑‒–—―]+/

/** Shortest last token that may match the start of a longer transcript token */
export const MIN_PREFIX_LENGTH = 3

/** The tokens a ref or a transcript word is matched by. */
export function triggerTokens(text: string): string[] {
	return normalizeWord(text)
		.replace(DROPPED, "")
		.split(SEPARATORS)
		.filter((token) => token.length > 0)
}

/** Where a ref matches, by transcript word index. */
export interface TriggerMatch {
	/** The word the match starts at: the step fires here */
	readonly word: number
	/** The word the match ends in (equal to `word` for a one-word match) */
	readonly lastWord: number
	/** Whether the ref's last token only matched the start of a longer token (`check` in `checks`) */
	readonly prefix: boolean
}

/** A step's trigger: a word or phrase, which match to take, and an optional anchor to search after. */
export interface TriggerRef {
	readonly word: string
	/** Which match to take, 1-based (default 1) */
	readonly nth?: number | undefined
	/** Only search after this word or phrase has been spoken (ignored if it is not in the transcript) */
	readonly after?: string | undefined
}

interface Token {
	readonly text: string
	readonly word: number
	/** Whether this is the word's first token: matches start only here */
	readonly first: boolean
}

function tokenize(words: readonly string[]): Token[] {
	return words.flatMap((word, index) =>
		triggerTokens(word).map((text, i): Token => ({ text, word: index, first: i === 0 })),
	)
}

function matchAt(ref: readonly string[], tokens: readonly Token[], start: number): TriggerMatch | undefined {
	const last = ref.length - 1
	if (!tokens[start]?.first || start + last >= tokens.length) return undefined
	for (let i = 0; i < last; i++) {
		if (tokens[start + i].text !== ref[i]) return undefined
	}
	const spoken = tokens[start + last].text
	const wanted = ref[last]
	const prefix = spoken !== wanted
	if (prefix && (wanted.length < MIN_PREFIX_LENGTH || !spoken.startsWith(wanted))) return undefined
	return { word: tokens[start].word, lastWord: tokens[start + last].word, prefix }
}

/** Every place `ref` matches in `words`, in transcript order. A ref with no tokens matches nothing. */
export function findTriggerMatches(ref: string, words: readonly string[]): TriggerMatch[] {
	const refTokens = triggerTokens(ref)
	if (refTokens.length === 0) return []
	const tokens = tokenize(words)
	const matches: TriggerMatch[] = []
	for (let i = 0; i < tokens.length; i++) {
		const match = matchAt(refTokens, tokens, i)
		if (match) matches.push(match)
	}
	return matches
}

/** The first word a step may fire on: after the anchor's first match, or 0 without one. */
function searchStart(after: string | undefined, words: readonly string[]): number {
	if (!after) return 0
	const anchor = findTriggerMatches(after, words)[0]
	return anchor ? anchor.lastWord + 1 : 0
}

/** The matches a step can fire on: those after its anchor. */
function candidates(ref: TriggerRef, words: readonly string[]): TriggerMatch[] {
	const from = searchStart(ref.after, words)
	return findTriggerMatches(ref.word, words).filter((m) => m.word >= from)
}

/**
 * The match a step fires on: the `nth` match of `ref.word` after the `after` anchor.
 * This is the lookup the build uses to time steps and the one `narrate steps` and the storyboard show.
 */
export function findTrigger(ref: TriggerRef, words: readonly string[]): TriggerMatch | undefined {
	return candidates(ref, words)[(ref.nth ?? 1) - 1]
}

/** Whether a single transcript word matches `ref` (a ref that spans several words never does). */
export function wordMatchesRef(word: string, ref: string): boolean {
	return findTriggerMatches(ref, [word]).length > 0
}

/** A transcript word as a ref: without the sentence punctuation and quotes around it. */
function asRef(word: string): string {
	let text = word.replace(/^["'“‘]+/, "").replace(/[.,!?;:"'’”]+$/, "")
	if (text.startsWith("(") && !text.includes(")")) text = text.slice(1)
	if (text.endsWith(")") && !text.includes("(")) text = text.slice(0, -1)
	return text
}

// ============================================================================
// Suggestions
// ============================================================================

/** Edit distance between two strings */
function distance(a: string, b: string): number {
	let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
	for (let i = 1; i <= a.length; i++) {
		const current = [i]
		for (let j = 1; j <= b.length; j++) {
			current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
		}
		previous = current
	}
	return previous[b.length]
}

/**
 * Transcript words or phrases close to a ref that matches nothing, best first: for each word, the
 * closest run of up to one more word than the ref has tokens (by edit distance), or a single word
 * sharing the ref's first 4 characters. Overlapping runs are suggested once. Each suggestion is
 * transcript text, ready to paste into `on()`.
 */
export function suggestTriggers(ref: string, words: readonly string[], limit = 3): string[] {
	const refTokens = triggerTokens(ref)
	const wanted = refTokens.join(" ")
	if (!wanted) return []
	const candidates: { text: string; score: number; start: number; end: number }[] = []

	for (let start = 0; start < words.length; start++) {
		let best: (typeof candidates)[number] | undefined
		for (let end = start + 1; end <= Math.min(words.length, start + refTokens.length + 1); end++) {
			const text = words.slice(start, end).map(asRef).filter(Boolean).join(" ")
			const tokens = triggerTokens(text).join(" ")
			if (!tokens) continue
			const sharesStart = end === start + 1 && wanted.length >= 4 && tokens.startsWith(wanted.slice(0, 4))
			const editScore = distance(tokens, wanted) / Math.max(tokens.length, wanted.length)
			const score = sharesStart ? Math.min(editScore, 0.5) : editScore
			if (score <= 0.5 && (!best || score < best.score)) best = { text, score, start, end }
		}
		if (best) candidates.push(best)
	}

	const picked: (typeof candidates)[number][] = []
	for (const candidate of candidates.sort((a, b) => a.score - b.score)) {
		if (picked.length === limit) break
		const repeats = picked.some(
			(p) => p.text === candidate.text || (candidate.start < p.end && p.start < candidate.end),
		)
		if (!repeats) picked.push(candidate)
	}
	return picked.map((p) => p.text)
}
