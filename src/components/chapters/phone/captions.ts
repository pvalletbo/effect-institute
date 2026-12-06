/**
 * Captions for the phone player: the sentence being spoken, cut into cues short
 * enough for two lines, derived from the section's word timings.
 */

export interface CaptionWord {
	readonly word: string
	readonly start: number
	readonly end: number
	readonly paragraphBreak?: boolean | undefined
	readonly listItem?: boolean | undefined
	/** Text after the word (default " ") */
	readonly suffix?: string | undefined
}

export interface CaptionCue {
	/** Index of the cue's first word */
	readonly first: number
	/** Index of the cue's last word (inclusive) */
	readonly last: number
}

/** Words light up a little before they are spoken, as in the desktop transcript */
export const CAPTION_LEAD = 0.18

const SENTENCE_END = /[.!?…]["'”’)\]]*$/
const CLAUSE_END = /[,;:—–]["'”’)\]]*$/

const wordLength = (word: CaptionWord) => word.word.length + (word.suffix ?? " ").length

function splitSentences(words: readonly CaptionWord[]): CaptionCue[] {
	const sentences: CaptionCue[] = []
	let first = 0
	for (let i = 0; i < words.length; i++) {
		const next = words[i + 1]
		const endsHere =
			i === words.length - 1 || SENTENCE_END.test(words[i].word) || !!next?.paragraphBreak || !!next?.listItem
		if (endsHere) {
			sentences.push({ first, last: i })
			first = i + 1
		}
	}
	return sentences
}

/**
 * Cut one sentence into the fewest cues of at most `maxChars` characters, with
 * breaks near even lengths and, where it costs little, after a comma or colon.
 */
function splitSentence(words: readonly CaptionWord[], sentence: CaptionCue, maxChars: number): CaptionCue[] {
	const lengths: number[] = []
	for (let i = sentence.first; i <= sentence.last; i++) lengths.push(wordLength(words[i]))
	const total = lengths.reduce((sum, n) => sum + n, 0)
	if (total <= maxChars) return [sentence]

	const cues: CaptionCue[] = []
	let start = 0
	let remaining = total
	let chunks = Math.ceil(total / maxChars)
	while (chunks > 1 && start < lengths.length - 1) {
		const target = remaining / chunks
		let best = -1
		let bestScore = Number.POSITIVE_INFINITY
		let length = 0
		for (let i = start; i < lengths.length - 1; i++) {
			length += lengths[i]
			if (length > maxChars) break
			const clause = CLAUSE_END.test(words[sentence.first + i].word)
			const score = Math.abs(length - target) - (clause ? maxChars * 0.2 : 0)
			if (score < bestScore) {
				bestScore = score
				best = i
			}
		}
		// A single word longer than a cue becomes its own cue
		if (best < start) best = start
		cues.push({ first: sentence.first + start, last: sentence.first + best })
		for (let i = start; i <= best; i++) remaining -= lengths[i]
		start = best + 1
		chunks = Math.max(1, Math.ceil(remaining / maxChars))
	}
	cues.push({ first: sentence.first + start, last: sentence.last })
	return cues
}

export function buildCaptionCues(words: readonly CaptionWord[], maxChars: number): CaptionCue[] {
	const limit = Math.max(8, Math.floor(maxChars))
	return splitSentences(words).flatMap((sentence) => splitSentence(words, sentence, limit))
}

/** Index of the last word that has started by `time` (with the lead), or -1 before the first */
export function wordIndexAt(words: readonly CaptionWord[], time: number): number {
	let low = 0
	let high = words.length - 1
	let found = -1
	while (low <= high) {
		const mid = (low + high) >> 1
		if (words[mid].start - CAPTION_LEAD <= time) {
			found = mid
			low = mid + 1
		} else {
			high = mid - 1
		}
	}
	return found
}

/** Index of the cue holding word `wordIndex`; the first cue before any word is spoken */
export function cueIndexFor(cues: readonly CaptionCue[], wordIndex: number): number {
	if (cues.length === 0) return -1
	if (wordIndex < 0) return 0
	for (let i = 0; i < cues.length; i++) {
		if (wordIndex <= cues[i].last) return i
	}
	return cues.length - 1
}

/** Split a code word from its trailing punctuation, so only the code gets the code style */
export function splitTrailingPunctuation(word: string): { text: string; punctuation: string } {
	const match = word.match(/^(.+?)([.,!?;:]+)?$/)
	return { text: match?.[1] ?? word, punctuation: match?.[2] ?? "" }
}
