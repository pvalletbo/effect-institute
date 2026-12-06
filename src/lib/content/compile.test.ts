import { describe, expect, it, vi } from "vitest"
import { line, slot } from "@/lib/animated-code/animation"
import { compileChapter, compileSection, compileSectionsWithGroups, validateChapterDefinition } from "./compile"
import { chapter, group, on, section } from "./dsl"

const publicSection = section("public-section", { transcript: "Published." })
const draftSection = section("draft-section", { transcript: "Draft." })
const fixture = chapter("fixture", "Fixture", [
	group("public", "Public", [publicSection]),
	group("draft", "Draft", [draftSection], { draft: true }),
])

describe("publication compilation", () => {
	it("omits draft groups and sections from published artifacts", () => {
		const manifest = compileChapter(fixture)
		const sections = compileSectionsWithGroups(fixture)

		expect(manifest.sections.map((entry) => entry.id)).toEqual(["public-section"])
		expect(manifest.draftGroups).toBeUndefined()
		expect(sections.map((entry) => entry.id)).toEqual(["public-section"])
	})

	it("retains drafts in explicit authoring artifacts", () => {
		const manifest = compileChapter(fixture, undefined, { includeDrafts: true })
		const sections = compileSectionsWithGroups(fixture, { includeDrafts: true })

		expect(manifest.sections.map((entry) => entry.id)).toEqual(["public-section", "draft-section"])
		expect(manifest.draftGroups).toEqual(["draft"])
		expect(sections.map((entry) => entry.id)).toEqual(["public-section", "draft-section"])
		expect(sections[1].groupDraft).toBe(true)
	})

	it("rejects duplicate section IDs before artifact paths collide", () => {
		const invalid = chapter("fixture", "Fixture", [
			group("one", "One", [section("same", { transcript: "One." })]),
			group("two", "Two", [section("same", { transcript: "Two." })]),
		])

		expect(() => validateChapterDefinition(invalid)).toThrow("Duplicate section ID: same")
	})

	it("rejects authored IDs that can escape generated paths", () => {
		const invalid = chapter("fixture", "Fixture", [section("../escape", { transcript: "No." })])

		expect(() => validateChapterDefinition(invalid)).toThrow("Invalid section ID: ../escape")
	})

	it("extracts animated initial code using optional slot hidden defaults", () => {
		const animated = section("animated", {
			transcript: "A type.",
			code: {
				animation: line("sig", ["Result<number", slot.optional("error", ", Error"), ">"]),
				flow: [],
			},
		})

		expect(compileSection(animated).code).toBe("Result<number>")
	})
})

describe("code language", () => {
	const kotlinSection = section("kotlin-section", { transcript: "Kotlin.", code: "fun main() {}", language: "kotlin" })
	const plainSection = section("plain-section", { transcript: "Plain.", code: "fn main() {}" })

	it("defaults to typescript", () => {
		expect(compileSection(plainSection).animation?.language).toBe("typescript")
	})

	it("uses the chapter's language for sections that name none", () => {
		const def = chapter("rusty", "Rusty", [plainSection, kotlinSection], { language: "rust" })
		const [plain, kotlin] = compileSectionsWithGroups(def)
		expect(plain.animation?.language).toBe("rust")
		expect(kotlin.animation?.language).toBe("kotlin")
	})

	it("passes the chapter's language into groups", () => {
		const def = chapter("grouped", "Grouped", [group("g", "G", [plainSection])], { language: "kotlin" })
		expect(compileSectionsWithGroups(def)[0].animation?.language).toBe("kotlin")
	})
})

describe("trigger warnings", () => {
	it("warns, naming chapter, section and step, when a step fires on a prefix match before its exact word", () => {
		const checks = section("checks", {
			transcript: "Lint checks every file. Then we check it again.",
			code: { animation: line("a", "lint()"), flow: [on("check").as("recheck"), on("checks")] },
		})
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
		try {
			const [compiled] = compileSectionsWithGroups(chapter("lint", "Lint", [checks]))
			expect(compiled.warnings?.map((w) => w.type)).toEqual(["early-prefix-match"])
			expect(warn.mock.calls.map(([message]) => message)).toEqual([
				'⚠ [lint/checks] Step "recheck": "check" fires on "checks" (word 1), a prefix match, before the exact word "check" (word 6). ' +
					'To fire there, use on("check it"), on("check", { nth: 2 }) or on("check", { after: "we" }).',
			])
		} finally {
			warn.mockRestore()
		}
	})
})
