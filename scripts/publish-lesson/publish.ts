/**
 * Publishes an exported lesson to its pull request as an HTML artifact (its Artifacts tab on GitHub).
 *
 * Uses only Node and the GitHub CLI: CI runs this in the one job that can write to pull requests, which installs
 * no packages and never runs lesson code. What it reads from the lesson is data, and checked here.
 *
 * @module
 */
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

export const LESSON_HTML = "lesson.html"
export const LESSON_INFO = "lesson.json"

/** What `bun narrate export` writes next to the page */
export interface LessonInfo {
	readonly chapter: string
	readonly pullRequest?: string
}

export type Gh = (args: readonly string[]) => { readonly ok: boolean; readonly stdout: string; readonly stderr: string }

export interface PublishOptions {
	/** Directory holding the exported lesson */
	readonly dir: string
	/** Publish to this pull request instead of the one the lesson names */
	readonly pullRequest?: string | undefined
	/** When given, the only repositories (`owner/repo`) to publish to */
	readonly allowedRepositories?: readonly string[] | undefined
	readonly gh?: Gh
}

const runGh: Gh = (args) => {
	const { error, status, stdout, stderr } = spawnSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
	if (error) {
		throw new Error(`Couldn't run gh (${error.message}). Install the GitHub CLI and sign in: https://cli.github.com`)
	}
	return { ok: status === 0, stdout, stderr: stderr.trim() }
}

const PULL_REQUEST = /^https:\/\/([\w.-]+)\/([\w.-]+)\/([\w.-]+)\/pull\/([1-9]\d*)\/?$/
const CHAPTER = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function parsePullRequest(url: string) {
	const [, host, owner, repo, number] = PULL_REQUEST.exec(url) ?? []
	if (!host || !owner || !repo || !number) {
		throw new Error(`Expected a pull request like https://github.com/<owner>/<repo>/pull/<number>, got "${url}"`)
	}
	return { host, repository: `${owner}/${repo}`, number, url: `https://${host}/${owner}/${repo}/pull/${number}` }
}

export function readLessonInfo(dir: string): LessonInfo {
	const file = path.join(dir, LESSON_INFO)
	if (!existsSync(file) || !existsSync(path.join(dir, LESSON_HTML))) {
		throw new Error(`No exported lesson in ${dir}. Run bun narrate export <chapter> first.`)
	}
	const { chapter, pullRequest } = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>
	if (typeof chapter !== "string" || !CHAPTER.test(chapter)) throw new Error(`${file}: bad chapter ID`)
	if (pullRequest !== undefined && typeof pullRequest !== "string") throw new Error(`${file}: bad pullRequest`)
	return { chapter, ...(pullRequest && { pullRequest }) }
}

/**
 * Publish the lesson and return the artifact's URL.
 *
 * - An earlier artifact of the same lesson is deleted first, not updated. GitHub keeps every version of an artifact
 *   and loads them all to show it, which has been seen to fail at a few megabytes in total.
 * - The artifact isn't tied to a commit: by default GitHub lists only those of the latest one, so the lesson would
 *   disappear at the next push. The lesson itself names the commit it describes.
 */
export function publishLesson({ dir, pullRequest, allowedRepositories, gh = runGh }: PublishOptions): string {
	const info = readLessonInfo(dir)
	const target = pullRequest ?? info.pullRequest
	if (!target) throw new Error("The lesson names no pull request. Give the chapter a source, or pass one.")
	const { host, repository, number, url } = parsePullRequest(target)
	if (allowedRepositories && !allowedRepositories.includes(repository)) {
		throw new Error(`Not publishing to ${repository}. Allowed: ${allowedRepositories.join(", ") || "nothing"}`)
	}

	const name = `Walkthrough ${info.chapter}`
	const endpoint = `repos/${repository}/pulls/${number}/artifacts/${encodeURIComponent(name)}`
	const api = (method: string, ...fields: string[]) =>
		gh(["api", ...(host === "github.com" ? [] : ["--hostname", host]), "--method", method, endpoint, ...fields])

	const removed = api("DELETE")
	if (!removed.ok && !removed.stderr.includes("HTTP 404")) {
		throw new Error(`Couldn't replace the lesson's earlier artifact on ${url}: ${removed.stderr}`)
	}

	const body = `body=@${path.join(dir, LESSON_HTML)}`
	const created = api("PUT", "-f", "type=embedded_html", "-F", body, "--jq", ".number")
	if (!created.ok) {
		const hint = created.stderr.includes("HTTP 404")
			? ". Check that the pull request exists, that the token can write to it, and that the account has pull request artifacts turned on"
			: ""
		throw new Error(`Couldn't publish the lesson to ${url}: ${created.stderr}${hint}`)
	}
	return `${url}/artifacts/${created.stdout.trim()}`
}
