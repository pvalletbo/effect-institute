import { describe, expect, it } from "vitest"
import { parseTranscript } from "@/lib/content/compile"
import { locateWords, planSpeech, spokenForm } from "./speech"

const plan = (transcript: string) => planSpeech(parseTranscript(transcript).words)
const code = (word: string) => ({ word, style: { code: true } })

describe("spokenForm", () => {
	it("says code as words", () => {
		expect(spokenForm(code("thread::spawn"), false)).toBe("thread spawn")
		expect(spokenForm(code("tokio::task::spawn_blocking"), false)).toBe("tokio task spawn blocking")
		expect(spokenForm(code("db.find_courier(id)"), false)).toBe("db find courier id")
		expect(spokenForm(code("Result<A, E>"), false)).toBe("Result A E")
		expect(spokenForm(code("&'static str"), false)).toBe("static str")
		expect(spokenForm(code("src/main.rs"), false)).toBe("src main rs")
	})

	it("keeps decimals and camel case, which the model reads correctly", () => {
		expect(spokenForm(code("1.5"), false)).toBe("1.5")
		expect(spokenForm(code("2.seconds"), false)).toBe("2 seconds")
		expect(spokenForm(code("withTimeoutOrNull"), false)).toBe("withTimeoutOrNull")
	})

	it("keeps sentence punctuation after code but not operators in mid-sentence", () => {
		expect(spokenForm(code("main()."), true)).toBe("main.")
		expect(spokenForm(code("thread::spawn,"), false)).toBe("thread spawn,")
		expect(spokenForm(code(".await?"), false)).toBe("await")
		expect(spokenForm(code(".await?"), true)).toBe("await?")
		expect(spokenForm(code("println!"), false)).toBe("println")
	})

	it("leaves prose alone, apart from brackets the model would read as markup", () => {
		expect(spokenForm({ word: "couriers'" }, false)).toBe("couriers'")
		expect(spokenForm({ word: "(e.g." }, false)).toBe("(e.g.")
		expect(spokenForm({ word: "[sic]" }, false)).toBe("sic")
		expect(spokenForm({ word: "—" }, false)).toBe("—")
	})

	it("is empty when nothing can be said", () => {
		expect(spokenForm(code("=>"), false)).toBe("")
		expect(spokenForm(code("{}."), true)).toBe("")
	})
})

describe("planSpeech", () => {
	it("keeps the sentences of a paragraph together and pauses between paragraphs", () => {
		expect(
			plan("One connection, one thread. It worked well.\n\nThen traffic grew.").map((s) => [s.text, s.pauseAfter]),
		).toEqual([
			["One connection, one thread. It worked well.", 0.4],
			["Then traffic grew.", 0],
		])
	})

	it("starts a new segment at a sentence once one would get too long", () => {
		const sentence = "Every connection that arrives gets a new operating system thread and keeps it until it closes."
		const segments = plan(Array(5).fill(sentence).join(" "))
		expect(segments.map((s) => s.text)).toEqual([`${sentence} ${sentence}`, `${sentence} ${sentence}`, sentence])
	})

	it("does not leave a very short sentence on its own", () => {
		const sentence = "Every connection that arrives gets a new operating system thread and keeps it until it closes."
		expect(plan(`${sentence} ${sentence} It works here too, for a while. Done.`).map((s) => s.text)).toEqual([
			`${sentence} ${sentence} It works here too, for a while. Done.`,
		])
	})

	it("ends list items with a full stop", () => {
		expect(plan("- Fast startup\n- Small binaries").map((s) => s.text)).toEqual(["Fast startup.", "Small binaries."])
	})

	it("only breaks sentences before a capital or a number", () => {
		const long = "a ".repeat(90).trim()
		expect(plan(`Use e.g. a timeout ${long}. Then retry ${long}.`)).toHaveLength(2)
	})

	it("gives every spoken word its range and skips the unspeakable ones", () => {
		const [segment] = plan("Call `thread::spawn` then `=>` twice.")
		expect(segment.words.map((w) => [w.sourceIndex, segment.text.slice(w.start, w.end)])).toEqual([
			[0, "Call"],
			[1, "thread spawn"],
			[2, "then"],
			[4, "twice."],
		])
	})

	it("has nothing to say for an empty transcript", () => {
		expect(planSpeech([])).toEqual([])
	})
})

describe("locateWords", () => {
	const token = (text: string, start: number | null, end: number | null) => ({ text, start, end })

	it("joins the tokens of a word and leaves out the pause after it", () => {
		const [segment] = plan("Call `thread::spawn`, then wait.")
		const tokens = [
			token("Call", 0.2, 0.5),
			token("thread", 0.5, 0.8),
			token("spawn", 0.8, 1.2),
			token(",", 1.2, 1.4),
			token("then", 1.4, 1.6),
			token("wait", 1.6, 2),
			token(".", 2, 2.2),
		]
		expect(locateWords(segment, tokens)).toEqual([
			{ sourceIndex: 0, start: 0.2, end: 0.5 },
			{ sourceIndex: 1, start: 0.5, end: 1.2 },
			{ sourceIndex: 2, start: 1.4, end: 1.6 },
			{ sourceIndex: 3, start: 1.6, end: 2 },
		])
	})

	it("tells repeated words apart by position", () => {
		const [segment] = plan("the thread and the thread")
		const tokens = ["the", "thread", "and", "the", "thread"].map((text, i) => token(text, i, i + 0.5))
		expect(locateWords(segment, tokens).map((w) => [w.sourceIndex, w.start])).toEqual([
			[0, 0],
			[1, 1],
			[2, 2],
			[3, 3],
			[4, 4],
		])
	})

	it("leaves out words without a time and ignores tokens that are not in the text", () => {
		const [segment] = plan("one two three")
		const tokens = [token("one", 0, 1), token("extra", 1, 2), token("two", null, null), token("three", 2, 3)]
		expect(locateWords(segment, tokens).map((w) => w.sourceIndex)).toEqual([0, 2])
	})
})
