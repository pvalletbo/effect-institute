import { describe, expect, it } from "vitest"
import { formatWordRows } from "./words-format"

const timings = (...words: string[]) => words.map((word, i) => ({ word, start: i, end: i + 0.5 }))

/** Each row's word, nth and mark, without the timing columns */
const columns = (rows: readonly string[]) =>
	rows.map((row) => {
		const [, word, nth, mark] = row.match(/^\s*\d+: (\S+)\s+(\S+)\s+[\d.]+s - [\d.]+s(?:\s+(.*))?$/) ?? []
		return mark ? [word, nth, mark] : [word, nth]
	})

describe("formatWordRows", () => {
	it("gives each word the nth that makes on(word) fire on it, prefix matches included", () => {
		expect(columns(formatWordRows(timings("check", "checks", "the", "check.", "—")))).toEqual([
			["check", "#1"],
			["checks", "#1"],
			["the", "#1"],
			["check.", "#3"],
			["—", "-"],
		])
	})

	it("marks where a phrase matches, with each match's nth", () => {
		expect(
			columns(formatWordRows(timings("the", "shared", "client", "then", "the", "shared", "clients"), "shared client")),
		).toEqual([
			["the", "#1"],
			["shared", "#1", '◀ "shared client" nth=1'],
			["client", "#1", "◀ ⋮"],
			["then", "#1"],
			// on("the") also matches "then"
			["the", "#3"],
			["shared", "#2", '◀ "shared client" nth=2 (prefix)'],
			["clients", "#1", "◀ ⋮"],
		])
	})
})
