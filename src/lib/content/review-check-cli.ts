/**
 * Check a chapter's review guide against its pull request on GitHub:
 *
 * ```bash
 * bun src/lib/content/review-check-cli.ts <chapter>
 * ```
 *
 * Fetches the pull request's changed files with `gh` (signed in, for private repositories) and reports
 * paths it doesn't change and line ranges outside its diff. The only review guide step that uses the
 * network; builds never run it. Exits 0 when everything matches, 1 on problems, 2 when it can't check.
 *
 * @module
 */

import { spawnSync } from "node:child_process"
import path from "node:path"
import type { ChapterDef } from "./dsl"
import { parseSource, validateReviewGuide } from "./review"
import { checkAgainstPullRequest, type PullRequestFile } from "./review-check"

/** The pull request's changed files, or an error message. */
function fetchPullRequestFiles(url: string): PullRequestFile[] | string {
	const { pathname, host } = new URL(url)
	const [, owner, repo, , number] = pathname.split("/")
	const args = [
		"api",
		...(host === "github.com" ? [] : ["--hostname", host]),
		"--paginate",
		`repos/${owner}/${repo}/pulls/${number}/files`,
		"--jq",
		".[] | {filename, status, previous_filename, patch} | with_entries(select(.value != null))",
	]
	const gh = spawnSync("gh", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 })
	if (gh.error) return `Couldn't run gh (${gh.error.message}). Install the GitHub CLI and sign in to check.`
	if (gh.status !== 0) return `gh failed: ${gh.stderr.trim()}`
	return gh.stdout
		.split("\n")
		.filter((line) => line.trim() !== "")
		.map((line) => JSON.parse(line) as PullRequestFile)
}

async function main(chapterId: string | undefined): Promise<number> {
	if (!chapterId) {
		console.error("Usage: bun src/lib/content/review-check-cli.ts <chapter>")
		return 2
	}
	const def = ((await import(path.resolve("content", chapterId, "index.ts"))) as { default: ChapterDef }).default

	const { errors, warnings } = validateReviewGuide(def)
	for (const warning of warnings) console.warn(`⚠ ${warning}`)
	if (errors.length > 0) {
		for (const error of errors) console.error(`✗ ${error}`)
		return 1
	}
	if (!def.source?.pullRequest) {
		console.log(`${chapterId} has no pull request source; nothing to check.`)
		return 0
	}

	const source = parseSource(def.source)
	const files = fetchPullRequestFiles(source.url)
	if (typeof files === "string") {
		console.error(files)
		return 2
	}

	const { problems, unordered } = checkAgainstPullRequest(def, files)
	console.log(`${chapterId}: checked against ${source.url} (${files.length} changed files)`)
	for (const problem of problems) console.error(`✗ ${problem}`)
	if (unordered.length > 0) {
		console.log(`Changed files that reviewOrder leaves out (${unordered.length}):\n  ${unordered.join("\n  ")}`)
	}
	if (problems.length === 0) console.log("✓ Every path and line range is in the pull request's diff.")
	return problems.length > 0 ? 1 : 0
}

process.exitCode = await main(process.argv[2])
