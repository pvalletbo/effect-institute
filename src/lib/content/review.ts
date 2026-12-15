/**
 * # Review guides
 *
 * Turns a chapter's `source` and `reviewOrder` and its sections' `files` into links and a suggested
 * reading order for the diff, and validates them. See `docs/review-guides.md`.
 *
 * Build-time only (uses `node:crypto` for GitHub's diff anchors); the player reads the compiled result.
 *
 * @module
 */

import { createHash } from "node:crypto"
import type { SectionId } from "@/lib/tooling/types"
import type { ChapterDef, FileRefInput, LineRange, ReviewSource, SectionDef } from "./dsl"
import { flattenSections } from "./dsl"

// ============================================================================
// Types
// ============================================================================

/** A file reference with its defaults applied */
export interface NormalizedFileRef {
	readonly path: string
	/** Inclusive range; `start === end` for one line */
	readonly lines?: readonly [number, number]
	readonly side: "new" | "old"
	readonly note?: string
}

/** A chapter source, checked and reduced to the parts links are built from */
export type ParsedSource =
	| {
			readonly kind: "pullRequest"
			/** `https://<host>/<owner>/<repo>/pull/<number>` */
			readonly url: string
			readonly owner: string
			readonly repo: string
			readonly number: number
			/** The head commit the lesson describes */
			readonly commit?: string
	  }
	| {
			readonly kind: "repository"
			/** `https://<host>/<owner>/<repo>` */
			readonly url: string
			readonly owner: string
			readonly repo: string
			readonly ref: string
	  }

/** A section's file as compiled into its JSON (`ReviewFile` in `@/lib/tooling/types`) */
export interface CompiledReviewFile {
	readonly path: string
	readonly lines?: readonly [number, number]
	readonly side?: "old"
	readonly note?: string
	readonly url?: string
}

/** A chapter's review guide as compiled into its manifest (`ReviewGuide` in `@/lib/tooling/types`) */
export interface CompiledReviewGuide {
	readonly source?: { readonly kind: ParsedSource["kind"]; readonly url: string; readonly label: string }
	readonly files: ReadonlyArray<{
		readonly path: string
		readonly note?: string
		readonly url?: string
		readonly sectionIds: readonly SectionId[]
	}>
}

export interface ReviewGuideIssues {
	/** Problems that fail the build: the links or ranges would be wrong */
	readonly errors: readonly string[]
	/** Problems worth fixing that still produce a usable guide */
	readonly warnings: readonly string[]
}

// ============================================================================
// Sources
// ============================================================================

const SHA_PATTERN = /^[0-9a-f]{40}$/i

/** Origin, owner, repo and the remaining path segments of an `https://` repository URL, or `undefined`. */
function parseRepositoryUrl(raw: string) {
	let url: URL
	try {
		url = new URL(raw)
	} catch {
		return undefined
	}
	if (url.protocol !== "https:" || url.search || url.hash) return undefined
	const [owner, repo, ...rest] = url.pathname.split("/").filter((segment) => segment !== "")
	if (!owner || !repo) return undefined
	return { origin: url.origin, owner, repo: repo.replace(/\.git$/, ""), rest }
}

/**
 * Check a chapter source and reduce it to what links are built from.
 * @throws Error with a message naming the expected shape
 */
export function parseSource(source: ReviewSource): ParsedSource {
	if ("pullRequest" in source) {
		const parsed = parseRepositoryUrl(source.pullRequest)
		const number = parsed?.rest.length === 2 && parsed.rest[0] === "pull" ? parsed.rest[1] : undefined
		if (!parsed || !number || !/^[1-9]\d*$/.test(number)) {
			throw new Error(
				`source.pullRequest must look like https://github.com/<owner>/<repo>/pull/<number>, got "${source.pullRequest}"`,
			)
		}
		if (source.commit !== undefined && !/^[0-9a-f]{40}$/.test(source.commit)) {
			throw new Error(`source.commit must be a full commit SHA (40 lowercase hex digits), got "${source.commit}"`)
		}
		const { origin, owner, repo } = parsed
		return {
			kind: "pullRequest",
			url: `${origin}/${owner}/${repo}/pull/${number}`,
			owner,
			repo,
			number: Number(number),
			...(source.commit && { commit: source.commit }),
		}
	}

	const parsed = parseRepositoryUrl(source.repository)
	if (parsed?.rest.length !== 0) {
		throw new Error(`source.repository must look like https://github.com/<owner>/<repo>, got "${source.repository}"`)
	}
	const ref = typeof source.ref === "string" ? source.ref.trim() : ""
	if (ref === "" || /\s/.test(ref)) {
		throw new Error(`source.ref must be a commit SHA or branch name, got "${source.ref}"`)
	}
	const { origin, owner, repo } = parsed
	return { kind: "repository", url: `${origin}/${owner}/${repo}`, owner, repo, ref }
}

/** Link and label for the whole source: the pull request's diff, or the repository tree at the ref. */
export function sourceInfo(source: ParsedSource): NonNullable<CompiledReviewGuide["source"]> {
	if (source.kind === "pullRequest") {
		return {
			kind: source.kind,
			url: `${source.url}/files`,
			label: `${source.owner}/${source.repo}#${source.number}`,
		}
	}
	const ref = SHA_PATTERN.test(source.ref) ? source.ref.slice(0, 7) : source.ref
	return {
		kind: source.kind,
		url: `${source.url}/tree/${encodePath(source.ref)}`,
		label: `${source.owner}/${source.repo}@${ref}`,
	}
}

// ============================================================================
// Paths and lines
// ============================================================================

/** Why `path` can't name a file in a repository, or `undefined` when it can. */
export function pathError(path: unknown): string | undefined {
	if (typeof path !== "string" || path.trim() === "") return "is empty"
	if (path !== path.trim()) return "has leading or trailing whitespace"
	if (path.startsWith("/")) return "must be relative to the repository root (no leading /)"
	if (path.includes("\\")) return "must use / to separate directories"
	if (path.endsWith("/")) return "must name a file, not a directory"
	if (path.split("/").some((segment) => segment === "" || segment === "." || segment === "..")) {
		return "must not contain empty, . or .. segments"
	}
	return undefined
}

const isLineNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isInteger(value) && value >= 1

/** Why `lines` isn't a valid line or range, or `undefined` when it is. */
export function linesError(lines: unknown): string | undefined {
	if (typeof lines === "number") {
		return isLineNumber(lines) ? undefined : "must be a whole line number, counting from 1"
	}
	if (!Array.isArray(lines) || lines.length !== 2) return "must be a line number or a [start, end] pair"
	const [start, end] = lines as unknown[]
	if (!isLineNumber(start) || !isLineNumber(end)) return "must be whole line numbers, counting from 1"
	if (start > end) return "start after end"
	return undefined
}

/** `lines` as an inclusive `[start, end]` range. Assumes {@link linesError} found nothing. */
export function toLineRange(lines: LineRange): readonly [number, number] {
	return typeof lines === "number" ? [lines, lines] : [lines[0], lines[1]]
}

/** Apply defaults: a bare path, the new side, and a `[start, end]` range. */
export function normalizeFileRef(input: FileRefInput): NormalizedFileRef {
	if (typeof input === "string") return { path: input, side: "new" }
	return {
		path: input.path,
		...(input.lines !== undefined && { lines: toLineRange(input.lines) }),
		side: input.side ?? "new",
		...(input.note && { note: input.note }),
	}
}

// ============================================================================
// Links
// ============================================================================

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/")

/** GitHub's anchor for a file in a pull request diff: `diff-` and the SHA-256 hex of its path. */
export function diffAnchor(path: string): string {
	return `diff-${createHash("sha256").update(path).digest("hex")}`
}

/** `R12` or `R12-R40` (or `L…` on the old side): the line part of a diff anchor. */
function diffLines([start, end]: readonly [number, number], side: "new" | "old"): string {
	const prefix = side === "old" ? "L" : "R"
	return end > start ? `${prefix}${start}-${prefix}${end}` : `${prefix}${start}`
}

/**
 * Link to a file, and its lines when given.
 *
 * - Pull request: `<pr>/files#diff-<sha256(path)>`, then `R<a>` or `R<a>-R<b>` (`L` for the old side).
 * - Repository: `<repo>/blob/<ref>/<path>`, then `#L<a>` or `#L<a>-L<b>`.
 */
export function fileUrl(
	source: ParsedSource,
	file: { readonly path: string; readonly lines?: readonly [number, number]; readonly side?: "new" | "old" },
): string {
	if (source.kind === "pullRequest") {
		const lines = file.lines ? diffLines(file.lines, file.side ?? "new") : ""
		return `${source.url}/files#${diffAnchor(file.path)}${lines}`
	}
	const blob = `${source.url}/blob/${encodePath(source.ref)}/${encodePath(file.path)}`
	if (!file.lines) return blob
	const [start, end] = file.lines
	return end > start ? `${blob}#L${start}-L${end}` : `${blob}#L${start}`
}

// ============================================================================
// Validation
// ============================================================================

/**
 * Check a chapter's review guide.
 *
 * Errors: a malformed source, a path that can't name a file, a bad line range, a path listed twice in
 * `reviewOrder`. Warnings: a section file missing from `reviewOrder` (when one is given), and `side: "old"`
 * with a repository source. A `reviewOrder` path that no section lists is fine.
 */
export function validateReviewGuide(def: ChapterDef): ReviewGuideIssues {
	const errors: string[] = []
	const warnings: string[] = []

	let source: ParsedSource | undefined
	if (def.source !== undefined) {
		try {
			source = parseSource(def.source)
		} catch (error) {
			errors.push(error instanceof Error ? error.message : String(error))
		}
	}

	const orderPaths = new Set<string>()
	for (const [index, step] of (def.reviewOrder ?? []).entries()) {
		const where = `reviewOrder[${index}]`
		const problem = pathError(step.path)
		if (problem) errors.push(`${where}: path "${step.path}" ${problem}`)
		else if (orderPaths.has(step.path)) errors.push(`${where}: "${step.path}" is already in reviewOrder`)
		orderPaths.add(step.path)
	}

	const missingFromOrder = new Map<string, string[]>()
	for (const section of flattenSections(def)) {
		for (const [index, input] of (section.files ?? []).entries()) {
			const ref = typeof input === "string" ? { path: input } : input
			const where = `[${section.id}] files[${index}]`
			const problem = pathError(ref.path)
			if (problem) {
				errors.push(`${where}: path "${ref.path}" ${problem}`)
				continue
			}
			if (typeof input !== "string") {
				if (input.lines !== undefined) {
					const linesProblem = linesError(input.lines)
					if (linesProblem) errors.push(`${where} "${ref.path}": lines ${JSON.stringify(input.lines)}: ${linesProblem}`)
				}
				if (input.side !== undefined && input.side !== "new" && input.side !== "old") {
					errors.push(`${where} "${ref.path}": side must be "new" or "old", got ${JSON.stringify(input.side)}`)
				}
				if (input.side === "old" && source?.kind === "repository") {
					warnings.push(
						`${where} "${ref.path}": side "old" has no effect with a repository source; the link shows ${source.ref}`,
					)
				}
			}
			if (def.reviewOrder && !orderPaths.has(ref.path)) {
				const sections = missingFromOrder.get(ref.path) ?? []
				if (!sections.includes(section.id)) sections.push(section.id)
				missingFromOrder.set(ref.path, sections)
			}
		}
	}
	for (const [path, sections] of missingFromOrder) {
		warnings.push(`"${path}" (in ${sections.join(", ")}) is missing from reviewOrder; the guide lists it last`)
	}

	return { errors, warnings }
}

// ============================================================================
// Compilation
// ============================================================================

/** A section's files with links. Assumes {@link validateReviewGuide} found no errors. */
export function compileSectionFiles(
	files: readonly FileRefInput[] | undefined,
	source: ParsedSource | undefined,
): CompiledReviewFile[] | undefined {
	if (!files || files.length === 0) return undefined
	return files.map((input) => {
		const ref = normalizeFileRef(input)
		return {
			path: ref.path,
			...(ref.lines && { lines: ref.lines }),
			...(ref.side === "old" && { side: "old" as const }),
			...(ref.note && { note: ref.note }),
			...(source && { url: fileUrl(source, ref) }),
		}
	})
}

/**
 * The chapter's guide: `reviewOrder` first, then files that sections list and the order leaves out,
 * in chapter order. Each file names the sections (of `sections`, the ones being published) that list it.
 * `undefined` when the chapter lists no files and gives no order.
 */
export function compileReviewGuide(
	def: ChapterDef,
	sections: readonly SectionDef[],
	source: ParsedSource | undefined,
): CompiledReviewGuide | undefined {
	const entries = new Map<string, { path: string; note?: string; sectionIds: SectionId[] }>()
	for (const step of def.reviewOrder ?? []) {
		entries.set(step.path, { path: step.path, ...(step.note && { note: step.note }), sectionIds: [] })
	}
	for (const section of sections) {
		for (const input of section.files ?? []) {
			const ref = normalizeFileRef(input)
			let entry = entries.get(ref.path)
			if (!entry) {
				entry = { path: ref.path, ...(ref.note && { note: ref.note }), sectionIds: [] }
				entries.set(ref.path, entry)
			}
			if (!entry.sectionIds.includes(section.id)) entry.sectionIds.push(section.id)
		}
	}
	if (entries.size === 0) return undefined

	return {
		...(source && { source: sourceInfo(source) }),
		files: [...entries.values()].map((entry) => ({
			...entry,
			...(source && { url: fileUrl(source, { path: entry.path }) }),
		})),
	}
}

/** The chapter's parsed source, or `undefined` when it has none. Assumes validation passed. */
export function chapterSource(def: ChapterDef): ParsedSource | undefined {
	return def.source ? parseSource(def.source) : undefined
}
