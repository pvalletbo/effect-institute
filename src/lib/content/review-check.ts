/**
 * # Review guide check against a pull request
 *
 * Compares a chapter's `files` and `reviewOrder` with the files a pull request changed: paths the pull
 * request doesn't touch, and line ranges outside the lines its diff shows (GitHub only has anchors for
 * those). Pure: `review-check-cli.ts` fetches the pull request with `gh`, so builds never touch the network.
 *
 * @module
 */

import type { ChapterDef } from "./dsl"
import { flattenSections } from "./dsl"
import { normalizeFileRef } from "./review"

/** A changed file as `GET /repos/{owner}/{repo}/pulls/{number}/files` lists it */
export interface PullRequestFile {
	readonly filename: string
	/** `added`, `removed`, `modified`, `renamed`, … */
	readonly status: string
	readonly previous_filename?: string
	/** Unified diff hunks; absent for binary files and very large diffs */
	readonly patch?: string
}

export interface PullRequestCheck {
	/** Paths and ranges that won't link where the author meant */
	readonly problems: readonly string[]
	/** Changed files that `reviewOrder` leaves out (empty when there is no `reviewOrder`) */
	readonly unordered: readonly string[]
}

type Range = readonly [number, number]

/** The line ranges a patch shows on each side, from its `@@ -a,b +c,d @@` hunk headers. */
export function hunkRanges(patch: string): { readonly new: Range[]; readonly old: Range[] } {
	const ranges = { new: [] as Range[], old: [] as Range[] }
	for (const match of patch.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
		const [oldStart, oldCount, newStart, newCount] = [match[1], match[2] ?? "1", match[3], match[4] ?? "1"].map(Number)
		if (oldCount > 0) ranges.old.push([oldStart, oldStart + oldCount - 1])
		if (newCount > 0) ranges.new.push([newStart, newStart + newCount - 1])
	}
	return ranges
}

const shown = (ranges: readonly Range[], line: number) => ranges.some(([start, end]) => line >= start && line <= end)

/** Check a chapter's files against the files its pull request changed. */
export function checkAgainstPullRequest(def: ChapterDef, files: readonly PullRequestFile[]): PullRequestCheck {
	const byPath = new Map(files.map((file) => [file.filename, file]))
	const renamedFrom = new Map(
		files.flatMap((file) => (file.previous_filename ? [[file.previous_filename, file.filename] as const] : [])),
	)
	const problems: string[] = []

	const notChanged = (where: string, path: string) => {
		const renamed = renamedFrom.get(path)
		problems.push(
			renamed
				? `${where} "${path}": renamed to "${renamed}" in the pull request; use the new path`
				: `${where} "${path}": not changed in the pull request`,
		)
	}

	for (const [index, step] of (def.reviewOrder ?? []).entries()) {
		if (!byPath.has(step.path)) notChanged(`reviewOrder[${index}]`, step.path)
	}

	for (const section of flattenSections(def)) {
		for (const [index, input] of (section.files ?? []).entries()) {
			const ref = normalizeFileRef(input)
			const where = `[${section.id}] files[${index}]`
			const file = byPath.get(ref.path)
			if (!file) {
				notChanged(where, ref.path)
				continue
			}
			if (!ref.lines || file.patch === undefined) continue
			const ranges = hunkRanges(file.patch)[ref.side]
			const [start, end] = ref.lines
			if (!shown(ranges, start) || !shown(ranges, end)) {
				const visible = ranges.map(([a, b]) => `${a}–${b}`).join(", ") || "none"
				problems.push(
					`${where} "${ref.path}": lines ${start}–${end} (${ref.side} side) aren't all in the diff, so the link may open the file instead of the lines. The diff shows ${visible}`,
				)
			}
		}
	}

	const ordered = new Set((def.reviewOrder ?? []).map((step) => step.path))
	const unordered = def.reviewOrder ? files.map((file) => file.filename).filter((path) => !ordered.has(path)) : []

	return { problems, unordered }
}
