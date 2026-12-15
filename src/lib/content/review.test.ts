import { describe, expect, it } from "vitest"
import { chapter, group, section } from "./dsl"
import {
	compileReviewGuide,
	compileSectionFiles,
	diffAnchor,
	fileUrl,
	linesError,
	normalizeFileRef,
	type ParsedSource,
	parseSource,
	pathError,
	sourceInfo,
	validateReviewGuide,
} from "./review"

const pr = parseSource({ pullRequest: "https://github.com/pvalletbo/attached/pull/114" })
const repo = parseSource({ repository: "https://github.com/pvalletbo/attached", ref: "main" })
const PR_FILES = "https://github.com/pvalletbo/attached/pull/114/files"

describe("diff anchors", () => {
	it("are diff- and the SHA-256 hex of the path, as on github.com", () => {
		// Both ids appear as `id="diff-…"` in the HTML of https://github.com/pvalletbo/attached/pull/114/files
		expect(diffAnchor("crates/cli/src/client_broker.rs")).toBe(
			"diff-c3f6ef725e04da11845aa42a4d8496cf8421519c0dbda9ed2890b7258f5defcc",
		)
		expect(diffAnchor("crates/cli/src/cli.rs")).toBe(
			"diff-35706f1a95de3e24e5dad68242253e465d5190596622bd63719b16d29500851a",
		)
	})
})

describe("pull request links", () => {
	const anchor = diffAnchor("src/a.rs")

	it("link a file without lines to its diff", () => {
		expect(fileUrl(pr, { path: "src/a.rs" })).toBe(`${PR_FILES}#${anchor}`)
	})

	it("use R for the new side, alone for one line", () => {
		expect(fileUrl(pr, { path: "src/a.rs", lines: [12, 12] })).toBe(`${PR_FILES}#${anchor}R12`)
		expect(fileUrl(pr, { path: "src/a.rs", lines: [12, 40] })).toBe(`${PR_FILES}#${anchor}R12-R40`)
	})

	it("use L for the old side", () => {
		expect(fileUrl(pr, { path: "src/a.rs", lines: [5, 5], side: "old" })).toBe(`${PR_FILES}#${anchor}L5`)
		expect(fileUrl(pr, { path: "src/a.rs", lines: [5, 9], side: "old" })).toBe(`${PR_FILES}#${anchor}L5-L9`)
	})

	it("default to the new side through normalization", () => {
		expect(fileUrl(pr, normalizeFileRef({ path: "src/a.rs", lines: 7 }))).toBe(`${PR_FILES}#${anchor}R7`)
	})
})

describe("repository links", () => {
	const blob = "https://github.com/pvalletbo/attached/blob/main"

	it("link to the file at the ref", () => {
		expect(fileUrl(repo, { path: "src/a.rs" })).toBe(`${blob}/src/a.rs`)
	})

	it("add #L anchors for lines and ranges", () => {
		expect(fileUrl(repo, { path: "src/a.rs", lines: [3, 3] })).toBe(`${blob}/src/a.rs#L3`)
		expect(fileUrl(repo, { path: "src/a.rs", lines: [3, 8] })).toBe(`${blob}/src/a.rs#L3-L8`)
	})

	it("encode path segments but keep the slashes of refs and paths", () => {
		const feature = parseSource({ repository: "https://github.com/o/r", ref: "feature/x" })
		expect(fileUrl(feature, { path: "docs/read me#1.md" })).toBe(
			"https://github.com/o/r/blob/feature/x/docs/read%20me%231.md",
		)
	})
})

describe("sources", () => {
	it("normalize pull request URLs, keeping the host", () => {
		expect(parseSource({ pullRequest: "https://github.com/o/r/pull/7/" })).toMatchObject({
			kind: "pullRequest",
			url: "https://github.com/o/r/pull/7",
			number: 7,
		})
		expect(parseSource({ pullRequest: "https://git.example.com/o/r/pull/7" }).url).toBe(
			"https://git.example.com/o/r/pull/7",
		)
	})

	it.each([
		"https://github.com/o/r/issues/7",
		"https://github.com/o/r/pull/7/files",
		"https://github.com/o/r/pull/x",
		"http://github.com/o/r/pull/7",
		"https://github.com/o/r/pull/7#discussion",
		"github.com/o/r/pull/7",
	])("reject %s as a pull request", (url) => {
		expect(() => parseSource({ pullRequest: url })).toThrow("source.pullRequest must look like")
	})

	it("keep the commit a pull request lesson describes, and reject anything but a full SHA", () => {
		const pullRequest = "https://github.com/o/r/pull/7"
		const commit = "4bffaea4e8cdc877df332220f86915366e1e418a"
		expect(parseSource({ pullRequest, commit })).toMatchObject({ commit })
		expect(parseSource({ pullRequest })).not.toHaveProperty("commit")
		for (const bad of ["4bffaea", "main", "", commit.toUpperCase()]) {
			expect(() => parseSource({ pullRequest, commit: bad })).toThrow("source.commit must be a full commit SHA")
		}
	})

	it("reject a repository URL with extra path, or an empty ref", () => {
		expect(() => parseSource({ repository: "https://github.com/o/r/tree/main", ref: "main" })).toThrow(
			"source.repository must look like",
		)
		expect(() => parseSource({ repository: "https://github.com/o/r", ref: " " })).toThrow("source.ref")
	})

	it("label and link the whole source", () => {
		expect(sourceInfo(pr)).toEqual({ kind: "pullRequest", url: PR_FILES, label: "pvalletbo/attached#114" })
		const sha = "4bffaea4e8cdc877df332220f86915366e1e418a"
		expect(sourceInfo(parseSource({ repository: "https://github.com/o/r.git", ref: sha }))).toEqual({
			kind: "repository",
			url: `https://github.com/o/r/tree/${sha}`,
			label: "o/r@4bffaea",
		})
	})
})

describe("paths and lines", () => {
	it.each(["", " a.rs", "/src/a.rs", "src\\a.rs", "src/", "./src/a.rs", "src/../a.rs", "src//a.rs"])(
		"reject the path %j",
		(path) => {
			expect(pathError(path)).toBeDefined()
		},
	)

	it("accept repository-relative paths", () => {
		expect(pathError("crates/cli/src/ssh/export.rs")).toBeUndefined()
		expect(pathError("Cargo.lock")).toBeUndefined()
	})

	it.each([0, 1.5, -3, [3, 1], [0, 4], [1], ["1", 2], "12"])("reject the lines %j", (lines) => {
		expect(linesError(lines)).toBeDefined()
	})

	it("accept a line or an ordered range", () => {
		expect(linesError(1)).toBeUndefined()
		expect(linesError([4, 4])).toBeUndefined()
		expect(linesError([4, 90])).toBeUndefined()
	})
})

describe("validation", () => {
	const files = (...entries: Parameters<typeof section>[1]["files"][]) =>
		entries.map((entry, index) => section(`s${index}`, { transcript: "Text.", ...(entry && { files: entry }) }))

	it("reports bad line ranges with the section and entry", () => {
		const def = chapter("c", "C", files(["ok.rs", { path: "src/a.rs", lines: [40, 12] }]))
		expect(validateReviewGuide(def).errors).toEqual(['[s0] files[1] "src/a.rs": lines [40,12]: start after end'])
	})

	it("reports bad paths and sources", () => {
		const def = chapter("c", "C", files(["/abs.rs"]), { source: { pullRequest: "https://github.com/o/r" } })
		const { errors } = validateReviewGuide(def)
		expect(errors).toHaveLength(2)
		expect(errors[0]).toContain("source.pullRequest")
		expect(errors[1]).toContain('[s0] files[0]: path "/abs.rs" must be relative')
	})

	it("rejects a path listed twice in reviewOrder", () => {
		const def = chapter("c", "C", files(), {
			reviewOrder: [
				{ path: "a.rs", note: "First" },
				{ path: "a.rs", note: "Again" },
			],
		})
		expect(validateReviewGuide(def).errors).toEqual(['reviewOrder[1]: "a.rs" is already in reviewOrder'])
	})

	it("warns about section files missing from reviewOrder, once per path", () => {
		const def = chapter("c", "C", files(["a.rs", "b.rs"], ["b.rs"]), {
			reviewOrder: [
				{ path: "a.rs", note: "Start here" },
				{ path: "only-in-order.rs", note: "No section covers this, and that's fine" },
			],
		})
		expect(validateReviewGuide(def)).toEqual({
			errors: [],
			warnings: ['"b.rs" (in s0, s1) is missing from reviewOrder; the guide lists it last'],
		})
	})

	it("doesn't ask for a reviewOrder when there is none", () => {
		expect(validateReviewGuide(chapter("c", "C", files(["a.rs"])))).toEqual({ errors: [], warnings: [] })
	})

	it("warns that the old side means nothing in a repository", () => {
		const def = chapter("c", "C", files([{ path: "a.rs", lines: 3, side: "old" }]), {
			source: { repository: "https://github.com/o/r", ref: "main" },
		})
		expect(validateReviewGuide(def).warnings).toEqual([
			'[s0] files[0] "a.rs": side "old" has no effect with a repository source; the link shows main',
		])
	})
})

describe("compilation", () => {
	it("compiles section files with links, ranges and notes", () => {
		expect(
			compileSectionFiles(["Cargo.toml", { path: "src/a.rs", lines: 9, side: "old", note: "Before" }], pr),
		).toEqual([
			{ path: "Cargo.toml", url: `${PR_FILES}#${diffAnchor("Cargo.toml")}` },
			{ path: "src/a.rs", lines: [9, 9], side: "old", note: "Before", url: `${PR_FILES}#${diffAnchor("src/a.rs")}L9` },
		])
	})

	it("leaves links out without a source", () => {
		expect(compileSectionFiles([{ path: "src/a.rs", lines: [1, 4] }], undefined)).toEqual([
			{ path: "src/a.rs", lines: [1, 4] },
		])
		expect(compileSectionFiles([], undefined)).toBeUndefined()
	})

	const one = section("one", { transcript: "One.", files: ["b.rs", { path: "a.rs", note: "From a section" }] })
	const two = section("two", { transcript: "Two.", files: ["a.rs", "c.rs"] })

	it("orders the guide by reviewOrder, then the files it leaves out in chapter order", () => {
		const def = chapter("c", "C", [one, two], {
			source: { pullRequest: "https://github.com/o/r/pull/1" },
			reviewOrder: [
				{ path: "a.rs", note: "Read first" },
				{ path: "z.rs", note: "No section" },
			],
		})
		const source: ParsedSource = parseSource({ pullRequest: "https://github.com/o/r/pull/1" })
		const guide = compileReviewGuide(def, [one, two], source)
		expect(guide?.source).toEqual({ kind: "pullRequest", url: "https://github.com/o/r/pull/1/files", label: "o/r#1" })
		expect(guide?.files.map(({ path, note, sectionIds }) => ({ path, note, sectionIds }))).toEqual([
			{ path: "a.rs", note: "Read first", sectionIds: ["one", "two"] },
			{ path: "z.rs", note: "No section", sectionIds: [] },
			{ path: "b.rs", note: undefined, sectionIds: ["one"] },
			{ path: "c.rs", note: undefined, sectionIds: ["two"] },
		])
		expect(guide?.files[0].url).toBe(`https://github.com/o/r/pull/1/files#${diffAnchor("a.rs")}`)
	})

	it("uses the first section note without a reviewOrder, and omits an empty guide", () => {
		const def = chapter("c", "C", [one, two])
		expect(compileReviewGuide(def, [one, two], undefined)?.files.map((file) => [file.path, file.note])).toEqual([
			["b.rs", undefined],
			["a.rs", "From a section"],
			["c.rs", undefined],
		])
		const plain = section("plain", { transcript: "Plain." })
		expect(compileReviewGuide(chapter("c", "C", [plain]), [plain], undefined)).toBeUndefined()
	})

	it("only credits the sections being published", () => {
		const def = chapter("c", "C", [group("pub", "Pub", [one]), group("draft", "Draft", [two], { draft: true })])
		const guide = compileReviewGuide(def, [one], undefined)
		expect(guide?.files.map((file) => [file.path, file.sectionIds])).toEqual([
			["b.rs", ["one"]],
			["a.rs", ["one"]],
		])
	})
})
