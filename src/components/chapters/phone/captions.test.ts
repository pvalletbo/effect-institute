import { describe, expect, it } from "vitest"
import {
	buildCaptionCues,
	CAPTION_LEAD,
	type CaptionCue,
	type CaptionWord,
	cueIndexFor,
	splitTrailingPunctuation,
	wordIndexAt,
} from "./captions"

/** Words one second apart, from a sentence written with spaces */
function words(text: string, extra: Record<number, Partial<CaptionWord>> = {}): CaptionWord[] {
	return text.split(" ").map((word, i) => ({ word, start: i, end: i + 0.8, ...extra[i] }))
}

const texts = (list: CaptionWord[], cues: CaptionCue[]) =>
	cues.map((cue) =>
		list
			.slice(cue.first, cue.last + 1)
			.map((w) => w.word)
			.join(" "),
	)

describe("buildCaptionCues", () => {
	it("gives each sentence its own cue", () => {
		const list = words("In main, two things change. The attribute starts the runtime! Does it? Yes.")
		expect(texts(list, buildCaptionCues(list, 80))).toEqual([
			"In main, two things change.",
			"The attribute starts the runtime!",
			"Does it?",
			"Yes.",
		])
	})

	it("ends a sentence at a paragraph break or list item even without punctuation", () => {
		const list = words("First point Second point third", { 2: { paragraphBreak: true }, 4: { listItem: true } })
		expect(texts(list, buildCaptionCues(list, 80))).toEqual(["First point", "Second point", "third"])
	})

	it("treats closing quotes and parentheses after a period as the sentence end", () => {
		const list = words('He said "go." Then (it ran.) Done')
		expect(texts(list, buildCaptionCues(list, 80))).toEqual(['He said "go."', "Then (it ran.)", "Done"])
	})

	it("cuts a long sentence into balanced cues that fit", () => {
		const list = words(
			"A connection no longer gets a thread of its own and becomes a small state machine that the runtime schedules onto a few worker threads.",
		)
		const cues = buildCaptionCues(list, 50)
		const lines = texts(list, cues)
		expect(lines.length).toBe(3)
		for (const line of lines) expect(line.length + 1).toBeLessThanOrEqual(50)
		// Balanced: no tiny last cue
		expect(lines[lines.length - 1].split(" ").length).toBeGreaterThan(4)
		// Every word lands in exactly one cue, in order
		expect(lines.join(" ")).toBe(list.map((w) => w.word).join(" "))
	})

	it("prefers to cut after a comma when it is near the middle", () => {
		const list = words("When data arrives on the socket, the driver wakes the task and it runs again soon.")
		expect(texts(list, buildCaptionCues(list, 60))).toEqual([
			"When data arrives on the socket,",
			"the driver wakes the task and it runs again soon.",
		])
	})

	it("puts a word longer than a cue on its own", () => {
		const list = words("see averyveryveryverylongidentifier_that_never_ends here now.")
		const cues = buildCaptionCues(list, 12)
		expect(texts(list, cues)).toContain("averyveryveryverylongidentifier_that_never_ends")
		expect(cues.every((cue) => cue.first <= cue.last)).toBe(true)
		expect(texts(list, cues).join(" ")).toBe(list.map((w) => w.word).join(" "))
	})

	it("returns no cues for no words", () => {
		expect(buildCaptionCues([], 40)).toEqual([])
	})
})

describe("wordIndexAt", () => {
	const list = words("one two three four")

	it("finds the last word started, a little early", () => {
		expect(wordIndexAt(list, -1)).toBe(-1)
		expect(wordIndexAt(list, 0)).toBe(0)
		expect(wordIndexAt(list, 1 - CAPTION_LEAD)).toBe(1)
		expect(wordIndexAt(list, 1 - CAPTION_LEAD - 0.01)).toBe(0)
		expect(wordIndexAt(list, 2.5)).toBe(2)
		expect(wordIndexAt(list, 99)).toBe(3)
	})

	it("returns -1 without words", () => {
		expect(wordIndexAt([], 3)).toBe(-1)
	})
})

describe("cueIndexFor", () => {
	const cues: CaptionCue[] = [
		{ first: 0, last: 2 },
		{ first: 3, last: 5 },
	]

	it("maps a word to its cue", () => {
		expect(cueIndexFor(cues, -1)).toBe(0)
		expect(cueIndexFor(cues, 0)).toBe(0)
		expect(cueIndexFor(cues, 2)).toBe(0)
		expect(cueIndexFor(cues, 3)).toBe(1)
		expect(cueIndexFor(cues, 9)).toBe(1)
		expect(cueIndexFor([], 0)).toBe(-1)
	})
})

describe("splitTrailingPunctuation", () => {
	it("separates code from the punctuation after it", () => {
		expect(splitTrailingPunctuation("tokio::spawn.")).toEqual({ text: "tokio::spawn", punctuation: "." })
		expect(splitTrailingPunctuation(".await,")).toEqual({ text: ".await", punctuation: "," })
		expect(splitTrailingPunctuation("main")).toEqual({ text: "main", punctuation: "" })
	})
})
