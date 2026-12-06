import { describe, expect, it } from "vitest"
import { parseTranscript } from "@/lib/content/markdown"
import {
	findEarlyPrefixMatch,
	findTrigger,
	findTriggerMatches,
	suggestTriggers,
	triggerTokens,
	wordMatchesRef,
} from "./triggers"

/** Transcript words exactly as the build splits them */
const words = (markdown: string) => parseTranscript(markdown).words.map((w) => w.word)
const starts = (ref: string, transcript: readonly string[]) => findTriggerMatches(ref, transcript).map((m) => m.word)

describe("triggerTokens", () => {
	it("normalizes and splits on whitespace, hyphens, dashes and slashes", () => {
		expect(triggerTokens("Shared  client, broker.")).toEqual(["shared", "client", "broker"])
		expect(triggerTokens("hand-off")).toEqual(["hand", "off"])
		expect(triggerTokens("client—and")).toEqual(["client", "and"])
		expect(triggerTokens("try/catch")).toEqual(["try", "catch"])
	})

	it("keeps code names whole and drops markdown markers and curly quotes", () => {
		expect(triggerTokens("Cache.sync")).toEqual(["cachesync"])
		expect(triggerTokens("thread::spawn")).toEqual(["threadspawn"])
		expect(triggerTokens("`Result<A, E>`")).toEqual(["resulta", "e"])
		expect(triggerTokens("the **shared** client")).toEqual(["the", "shared", "client"])
		expect(triggerTokens("it’s")).toEqual(triggerTokens("it's"))
		expect(triggerTokens("—")).toEqual([])
	})
})

describe("wordMatchesRef", () => {
	it("matches exactly after normalization, or as a prefix of 3+ characters", () => {
		expect(wordMatchesRef("Promise<Order>", "promiseorder")).toBe(true)
		expect(wordMatchesRef("Promise<Order>", "Promise")).toBe(true)
		expect(wordMatchesRef("Promise", "Promise<Order>")).toBe(false)
		expect(wordMatchesRef("Promise<Order>", "Pr")).toBe(false)
	})

	it("matches only from the start of a word", () => {
		expect(wordMatchesRef("hand-off", "hand")).toBe(true)
		expect(wordMatchesRef("hand-off", "off")).toBe(false)
	})
})

describe("findTriggerMatches", () => {
	it("matches a phrase on consecutive words and reports where it starts and ends", () => {
		const transcript = words("Every request goes through the shared client broker, then the shared client pool.")
		expect(findTriggerMatches("shared client broker", transcript)).toEqual([{ word: 5, lastWord: 7, prefix: false }])
		expect(starts("shared client", transcript)).toEqual([5, 10])
	})

	it("requires every word but the last to match exactly", () => {
		const transcript = words("The checks pass, then check it again.")
		expect(starts("checks pass", transcript)).toEqual([1])
		expect(starts("check pass", transcript)).toEqual([])
		expect(starts("check it again", transcript)).toEqual([4])
		expect(findTriggerMatches("check it ag", transcript)).toEqual([])
		expect(findTriggerMatches("check it aga", transcript)).toEqual([{ word: 4, lastWord: 6, prefix: true }])
	})

	it("lets the last word match as a prefix of 3+ characters", () => {
		const transcript = words("The shared client brokers requests.")
		expect(findTriggerMatches("shared client broker", transcript)).toEqual([{ word: 1, lastWord: 3, prefix: true }])
		expect(findTriggerMatches("The sh", transcript)).toEqual([])
	})

	it("matches across hyphens and dashes either way", () => {
		const transcript = words("After the hand-off the worker—and only the worker—owns it.")
		expect(starts("the hand-off", transcript)).toEqual([1])
		expect(starts("the hand off", transcript)).toEqual([1])
		expect(starts("hand off the worker", transcript)).toEqual([2])
		expect(starts("worker and only", transcript)).toEqual([4])
		expect(starts("the worker owns", transcript)).toEqual([6])
	})

	it("matches across sentence punctuation and dots in code names", () => {
		const transcript = words("Then we call `Cache.sync`. Next, it returns.")
		expect(starts("call Cache.sync next", transcript)).toEqual([2])
		expect(starts("cachesync", transcript)).toEqual([3])
	})

	it("matches backticked code names with spaces, and phrases around them", () => {
		const transcript = words("It returns `Result<A, E>` to the caller.")
		expect(transcript[2]).toBe("Result<A, E>")
		expect(starts("Result<A, E>", transcript)).toEqual([2])
		expect(starts("returns Result<A, E> to", transcript)).toEqual([1])
		expect(starts("Result", transcript)).toEqual([2])
	})

	it("ignores bold and italic markers in the transcript and the ref", () => {
		const transcript = words("Only the **shared** *client* talks to it.")
		expect(starts("the shared client", transcript)).toEqual([1])
		expect(starts("the **shared** client", transcript)).toEqual([1])
	})

	it("matches nothing for an empty ref", () => {
		expect(findTriggerMatches(" — ", words("a — b"))).toEqual([])
	})
})

describe("findTrigger", () => {
	const transcript = words("The broker sends it. Then the broker retries, and the broker gives up.")

	it("takes the nth match", () => {
		expect(findTrigger({ word: "the broker" }, transcript)?.word).toBe(0)
		expect(findTrigger({ word: "the broker", nth: 3 }, transcript)?.word).toBe(9)
		expect(findTrigger({ word: "the broker", nth: 4 }, transcript)).toBeUndefined()
	})

	it("searches after the end of a phrase anchor", () => {
		expect(findTrigger({ word: "broker", after: "Then the broker" }, transcript)?.word).toBe(10)
		expect(findTrigger({ word: "broker", after: "Then" }, transcript)?.word).toBe(6)
		expect(findTrigger({ word: "broker", after: "Then", nth: 2 }, transcript)?.word).toBe(10)
	})

	it("ignores an anchor that is not in the transcript", () => {
		expect(findTrigger({ word: "broker", after: "never said" }, transcript)?.word).toBe(1)
	})
})

describe("findEarlyPrefixMatch", () => {
	it("flags a ref that fires on a longer word before its exact word", () => {
		const transcript = words("Lint checks every file. Then we check it again.")
		expect(findEarlyPrefixMatch({ word: "check" }, transcript)).toEqual({
			firesAt: 1,
			exactAt: 6,
			fixes: ['"check it"', '"check", { nth: 2 }', '"check", { after: "we" }'],
		})
	})

	it("only flags prefix matches with an exact match later", () => {
		expect(findEarlyPrefixMatch({ word: "check" }, words("We check the checks."))).toBeUndefined()
		expect(findEarlyPrefixMatch({ word: "check" }, words("Lint checks every file."))).toBeUndefined()
		expect(findEarlyPrefixMatch({ word: "Promise" }, words("A `Promise<Order>` resolves."))).toBeUndefined()
	})

	it("treats a word inside a hyphenated word as exact", () => {
		expect(findEarlyPrefixMatch({ word: "hand" }, words("The hand-off, then the hand."))).toBeUndefined()
	})

	it("respects nth and after when it finds the exact word", () => {
		const transcript = words("check, checks, and check twice")
		expect(findEarlyPrefixMatch({ word: "check" }, transcript)).toBeUndefined()
		expect(findEarlyPrefixMatch({ word: "check", nth: 2 }, transcript)).toEqual({
			firesAt: 1,
			exactAt: 3,
			fixes: ['"check twice"', '"check", { nth: 3 }', '"check", { after: "and" }'],
		})
		expect(findEarlyPrefixMatch({ word: "check", after: "check" }, transcript)?.fixes).toEqual([
			'"check twice", { after: "check" }',
			'"check", { after: "check", nth: 2 }',
			'"check", { after: "and" }',
		])
	})
})

describe("suggestTriggers", () => {
	const transcript = words("The **shared** client pool hands each request to `thread::spawn`, then waits.")

	it("suggests close words", () => {
		expect(suggestTriggers("pol", transcript)[0]).toBe("pool")
		expect(suggestTriggers("thread::spwn", transcript)[0]).toBe("thread::spawn")
	})

	it("suggests close phrases as transcript text", () => {
		expect(suggestTriggers("shared client broker", transcript)[0]).toBe("shared client pool")
		expect(suggestTriggers("hand each", transcript)[0]).toBe("hands each")
	})

	it("suggests nothing for unrelated refs", () => {
		expect(suggestTriggers("Kubernetes", transcript)).toEqual([])
	})
})
