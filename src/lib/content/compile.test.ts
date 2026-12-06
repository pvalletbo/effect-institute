import { Schema } from "effect"
import { describe, expect, it, vi } from "vitest"
import { line, slot } from "@/lib/animated-code/animation"
import { ChapterManifest } from "@/lib/tooling/types"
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

describe("review guide", () => {
	const lease = section("lease", {
		transcript: "A lease.",
		files: [{ path: "crates/cli/src/client_broker.rs", lines: [120, 168], note: "Lease handling" }, "Cargo.toml"],
	})
	const forward = section("forward", { transcript: "Forwarding.", files: ["crates/cli/src/forward.rs"] })
	const def = chapter(
		"pr",
		"PR",
		[group("after", "After", [lease]), group("draft", "Draft", [forward], { draft: true })],
		{
			source: { pullRequest: "https://github.com/pvalletbo/attached/pull/114" },
			reviewOrder: [
				{ path: "crates/cli/src/client_broker.rs", note: "Start with the broker" },
				{ path: "crates/cli/src/forward.rs", note: "Then the forwarder" },
			],
		},
	)

	it("carries linked files into section data", () => {
		const [compiled] = compileSectionsWithGroups(def)
		expect(compiled.files?.[0]).toEqual({
			path: "crates/cli/src/client_broker.rs",
			lines: [120, 168],
			note: "Lease handling",
			url: "https://github.com/pvalletbo/attached/pull/114/files#diff-c3f6ef725e04da11845aa42a4d8496cf8421519c0dbda9ed2890b7258f5defccR120-R168",
		})
		expect(compiled.files?.[1].path).toBe("Cargo.toml")
	})

	it("emits a manifest guide that decodes with the manifest schema", () => {
		const manifest = Schema.decodeUnknownSync(ChapterManifest)(compileChapter(def))
		expect(manifest.reviewGuide?.source?.label).toBe("pvalletbo/attached#114")
		expect(manifest.reviewGuide?.files.map((file) => [file.path, file.sectionIds])).toEqual([
			["crates/cli/src/client_broker.rs", ["lease"]],
			["crates/cli/src/forward.rs", []],
			["Cargo.toml", ["lease"]],
		])
		const drafts = compileChapter(def, undefined, { includeDrafts: true })
		expect(drafts.reviewGuide?.files[1].sectionIds).toEqual(["forward"])
	})

	it("leaves the guide out of chapters without files", () => {
		expect(compileChapter(fixture).reviewGuide).toBeUndefined()
	})

	it("fails the build on a bad line range", () => {
		const invalid = chapter("bad", "Bad", [
			section("s", { transcript: "S.", files: [{ path: "a.rs", lines: [9, 2] }] }),
		])
		expect(() => validateChapterDefinition(invalid)).toThrow(
			'Invalid review guide: [s] files[0] "a.rs": lines [9,2]: start after end',
		)
		expect(() => compileSectionsWithGroups(invalid)).toThrow("Invalid review guide")
	})
})
