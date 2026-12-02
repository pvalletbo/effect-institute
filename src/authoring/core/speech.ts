/**
 * Pure helpers for local text-to-speech (Kokoro): turn a transcript into segments to speak, and map the
 * spoken tokens back to transcript words.
 *
 * Every transcript word keeps the character range of its spoken form, so timings are found by position.
 * Words never have to be matched by spelling, even when code is spoken differently from how it is written.
 *
 * Authoring-only: imported by the `bun narrate` commands, never by the app.
 *
 * @module
 */
import type { ParsedWord } from "@/lib/content/compile"
import type { MappedTiming } from "./timings"

export type SpeechWord = Pick<ParsedWord, "word" | "style" | "paragraphBreak">

/** Where one transcript word sits in its segment's text: [start, end). */
export interface WordRange {
	readonly sourceIndex: number
	readonly start: number
	readonly end: number
}

/** Text spoken in one go: a few sentences of one paragraph. */
export interface SpeechSegment {
	readonly text: string
	readonly words: ReadonlyArray<WordRange>
	/** Silence to add after the segment, in seconds, on top of the model's own pause. */
	readonly pauseAfter: number
}

/** A token as the model spoke it, in seconds from the start of the audio. Punctuation may have no time. */
export interface SpokenToken {
	readonly text: string
	readonly start: number | null
	readonly end: number | null
}

/** Kokoro sounds best on 100-200 tokens and rushes long utterances, so sentences are grouped up to this length. */
const MAX_SEGMENT_CHARS = 220
/** It is also weak on very short utterances, so a shorter final segment joins the one before it. */
const MIN_SEGMENT_CHARS = 40
const PARAGRAPH_PAUSE_SECONDS = 0.4

/** Whether the word at index i is the last one of a sentence. "!" and "?" inside code rarely are. */
const endsSentence = (words: ReadonlyArray<SpeechWord>, i: number): boolean => {
	const next = words[i + 1]
	if (!next || next.paragraphBreak) return true
	return /[.!?…]["'”’)]*$/.test(words[i].word) && /^["'“‘(]*[\p{Lu}\p{N}]/u.test(next.word)
}

/**
 * How a word is spoken. Code loses the punctuation that is read as pauses or spelled out
 * ("thread::spawn" -> "thread spawn", "db.find_courier(id)" -> "db find courier id"); prose keeps its own.
 */
export const spokenForm = (word: SpeechWord, sentenceEnd: boolean): string => {
	// Square brackets would be read as pronunciation markup.
	let body = word.word.replace(/::|\(\)|[[\]{}<>`_]/g, " ")
	let tail = ""
	if (word.style?.code) {
		const punctuation = body.match(/[.,!?;:\s]*$/)?.[0] ?? ""
		body = body.slice(0, body.length - punctuation.length)
		tail = punctuation.trim().slice(-1)
		// `await?` and `println!` in the middle of a sentence are operators, not questions or shouts.
		if (/[!?]/.test(tail) && !sentenceEnd) tail = ""
		body = body.replace(/->|=>|\.{2,}|[()"'“”‘’;=|*#~^\\/&!?]/g, " ").replace(/(?<!\d)[.:,]|[.:,](?!\d)/g, " ")
	}
	const spoken = body.replace(/\s+/g, " ").trim()
	return spoken.length > 0 ? spoken + tail : ""
}

interface SentenceWord {
	readonly sourceIndex: number
	readonly spoken: string
}

const buildSegment = (words: ReadonlyArray<SentenceWord>, pauseAfter: number): SpeechSegment => {
	let text = ""
	const ranges: WordRange[] = []
	for (const { sourceIndex, spoken } of words) {
		if (text.length > 0) text += " "
		ranges.push({ sourceIndex, start: text.length, end: text.length + spoken.length })
		text += spoken
	}
	// List items often have no final punctuation; without it the last word is cut short.
	return { text: /[.,!?;:…]["'”’)]*$/.test(text) ? text : `${text}.`, words: ranges, pauseAfter }
}

const lengthOf = (words: ReadonlyArray<SentenceWord>) => words.reduce((sum, w) => sum + w.spoken.length + 1, 0)

/** Split a transcript into segments: whole sentences, never across a paragraph break. */
export function planSpeech(words: ReadonlyArray<SpeechWord>): SpeechSegment[] {
	const paragraphs: SentenceWord[][][] = [[]]
	let sentence: SentenceWord[] = []
	words.forEach((word, sourceIndex) => {
		const last = endsSentence(words, sourceIndex)
		const spoken = spokenForm(word, last)
		if (spoken.length > 0) sentence.push({ sourceIndex, spoken })
		if (!last) return
		if (sentence.length > 0) paragraphs[paragraphs.length - 1].push(sentence)
		sentence = []
		if (words[sourceIndex + 1]?.paragraphBreak) paragraphs.push([])
	})

	const spokenParagraphs = paragraphs.filter((sentences) => sentences.length > 0)
	return spokenParagraphs.flatMap((sentences, p) => {
		const groups: SentenceWord[][] = []
		for (const next of sentences) {
			const current = groups[groups.length - 1]
			if (current && lengthOf(current) + lengthOf(next) <= MAX_SEGMENT_CHARS) current.push(...next)
			else groups.push([...next])
		}
		const final = groups[groups.length - 1]
		if (groups.length > 1 && lengthOf(final) < MIN_SEGMENT_CHARS) {
			groups.pop()
			groups[groups.length - 1].push(...final)
		}
		const endsParagraph = (g: number) => g === groups.length - 1 && p < spokenParagraphs.length - 1
		return groups.map((group, g) => buildSegment(group, endsParagraph(g) ? PARAGRAPH_PAUSE_SECONDS : 0))
	})
}

/** Time of each transcript word in a segment, from the tokens spoken for it. Untimed words are left out. */
export function locateWords(segment: SpeechSegment, tokens: ReadonlyArray<SpokenToken>): MappedTiming[] {
	const timed: Array<{ from: number; to: number; start: number; end: number }> = []
	let cursor = 0
	for (const token of tokens) {
		const from = segment.text.indexOf(token.text, cursor)
		if (token.text.length === 0 || from === -1) continue
		cursor = from + token.text.length
		// Skip punctuation, so a word's highlight does not last through the pause after it.
		if (token.start === null || token.end === null || !/[\p{L}\p{N}]/u.test(token.text)) continue
		timed.push({ from, to: cursor, start: token.start, end: token.end })
	}
	return segment.words.flatMap(({ sourceIndex, start, end }) => {
		const own = timed.filter((t) => t.from < end && t.to > start)
		if (own.length === 0) return []
		return [{ sourceIndex, start: own[0].start, end: own[own.length - 1].end }]
	})
}
