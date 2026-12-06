import { describe, expect, it } from "vitest"
import { chapter, section } from "./dsl"
import { checkAgainstPullRequest, hunkRanges, type PullRequestFile } from "./review-check"

const patch = ["@@ -10,4 +10,6 @@ fn main() {", " a", "-b", "+c", "+d", "+e", " f", "@@ -40 +42,0 @@", "-gone"].join(
	"\n",
)

const files: PullRequestFile[] = [
	{ filename: "src/main.rs", status: "modified", patch },
	{ filename: "src/new.rs", status: "renamed", previous_filename: "src/old.rs", patch: "@@ -1,2 +1,2 @@\n a\n-b\n+c" },
	{ filename: "Cargo.lock", status: "modified" },
]

describe("hunkRanges", () => {
	it("reads the lines each side shows, counting a missing length as one", () => {
		expect(hunkRanges(patch)).toEqual({
			old: [
				[10, 13],
				[40, 40],
			],
			new: [[10, 15]],
		})
	})
})

describe("checkAgainstPullRequest", () => {
	const check = (
		sectionFiles: Parameters<typeof section>[1]["files"],
		reviewOrder?: { path: string; note: string }[],
	) =>
		checkAgainstPullRequest(
			chapter("c", "C", [section("s", { transcript: "S.", ...(sectionFiles && { files: sectionFiles }) })], {
				...(reviewOrder && { reviewOrder }),
			}),
			files,
		)

	it("accepts paths and ranges the diff shows", () => {
		expect(
			check(["src/main.rs", { path: "src/main.rs", lines: [11, 15] }, { path: "src/main.rs", lines: 40, side: "old" }]),
		).toEqual({ problems: [], unordered: [] })
	})

	it("reports ranges outside the diff on their side", () => {
		const { problems } = check([
			{ path: "src/main.rs", lines: [14, 20] },
			{ path: "src/main.rs", lines: 15, side: "old" },
		])
		expect(problems).toEqual([
			'[s] files[0] "src/main.rs": lines 14–20 (new side) aren\'t all in the diff, so the link may open the file instead of the lines. The diff shows 10–15',
			'[s] files[1] "src/main.rs": lines 15–15 (old side) aren\'t all in the diff, so the link may open the file instead of the lines. The diff shows 10–13, 40–40',
		])
	})

	it("skips line checks for files without a patch", () => {
		expect(check([{ path: "Cargo.lock", lines: [1000, 2000] }]).problems).toEqual([])
	})

	it("reports unchanged and renamed paths, in sections and the order", () => {
		const { problems } = check(["README.md"], [{ path: "src/old.rs", note: "Renamed" }])
		expect(problems).toEqual([
			'reviewOrder[0] "src/old.rs": renamed to "src/new.rs" in the pull request; use the new path',
			'[s] files[0] "README.md": not changed in the pull request',
		])
	})

	it("lists changed files the order leaves out", () => {
		expect(check(undefined, [{ path: "src/main.rs", note: "First" }]).unordered).toEqual(["src/new.rs", "Cargo.lock"])
		expect(check(undefined).unordered).toEqual([])
	})
})
