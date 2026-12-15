import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { type Gh, LESSON_HTML, LESSON_INFO, type PublishOptions, parsePullRequest, publishLesson } from "./publish"

const PULL = "https://github.com/acme/orders/pull/42"
const NOT_FOUND = { ok: false, stdout: "", stderr: "gh: Not Found (HTTP 404)" }

let dir: string
let calls: string[][]
beforeEach(() => {
	calls = []
	dir = mkdtempSync(path.join(tmpdir(), "lesson-"))
	writeFileSync(path.join(dir, LESSON_HTML), "<!doctype html>")
	writeInfo({ chapter: "orders-42", pullRequest: PULL })
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const writeInfo = (info: unknown) => writeFileSync(path.join(dir, LESSON_INFO), JSON.stringify(info))

/** Publish with a stand-in for the GitHub CLI: no earlier artifact, and the new one gets number 7 */
const publish = (
	options: Partial<PublishOptions> = {},
	{ removed = NOT_FOUND, created = { ok: true, stdout: "7\n", stderr: "" } } = {},
) => {
	const gh: Gh = (args) => {
		calls.push([...args])
		return args.includes("DELETE") ? removed : created
	}
	return publishLesson({ dir, gh, ...options })
}

describe("publishLesson", () => {
	it("replaces the lesson's artifact on the pull request", () => {
		expect(publish()).toBe(`${PULL}/artifacts/7`)

		const artifact = "repos/acme/orders/pulls/42/artifacts/Walkthrough%20orders-42"
		const body = `body=@${path.join(dir, LESSON_HTML)}`
		expect(calls).toEqual([
			["api", "--method", "DELETE", artifact],
			["api", "--method", "PUT", artifact, "-f", "type=embedded_html", "-F", body, "--jq", ".number"],
		])
	})

	it("publishes to another pull request when given one, on its own host", () => {
		const pullRequest = "https://git.example.com/acme/api/pull/3"
		expect(publish({ pullRequest })).toBe(`${pullRequest}/artifacts/7`)
		expect(calls[0]).toContain("repos/acme/api/pulls/3/artifacts/Walkthrough%20orders-42")
		expect(calls[0].slice(0, 3)).toEqual(["api", "--hostname", "git.example.com"])
	})

	it("only publishes to allowed repositories", () => {
		for (const allowedRepositories of [["acme/site"], []]) {
			expect(() => publish({ allowedRepositories })).toThrow("Not publishing to acme/orders")
		}
		expect(calls).toEqual([])
		expect(publish({ allowedRepositories: ["acme/site", "acme/orders"] })).toBe(`${PULL}/artifacts/7`)
	})

	it("stops when the earlier artifact can't be replaced", () => {
		const removed = { ok: false, stdout: "", stderr: "gh: Forbidden (HTTP 403)" }
		expect(() => publish({}, { removed })).toThrow("HTTP 403")
		expect(calls).toHaveLength(1)
	})

	it("explains a refusal", () => {
		expect(() => publish({}, { created: NOT_FOUND })).toThrow(/Couldn't publish .*HTTP 404.*token can write/)
	})

	it.each([
		["a chapter ID with a path in it", { chapter: "../orders", pullRequest: PULL }],
		["no pull request", { chapter: "orders-42" }],
		["an issue", { chapter: "orders-42", pullRequest: "https://github.com/acme/orders/issues/42" }],
	])("refuses %s before calling GitHub", (_, info) => {
		writeInfo(info)
		expect(() => publish()).toThrow()
		expect(calls).toEqual([])
	})

	it("says so when nothing was exported", () => {
		rmSync(path.join(dir, LESSON_HTML))
		expect(() => publish()).toThrow("Run bun narrate export")
	})
})

describe("parsePullRequest", () => {
	it.each([
		"https://github.com/acme/orders/pull/42/files",
		"https://github.com/acme/orders/pull/042",
		"http://github.com/acme/orders/pull/42",
		"https://github.com/acme/orders/pull/42?x=--method",
	])("rejects %s", (url) => {
		expect(() => parsePullRequest(url)).toThrow("Expected a pull request")
	})
})
