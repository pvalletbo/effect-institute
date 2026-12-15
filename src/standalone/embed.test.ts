import { Schema } from "effect"
import { describe, expect, it } from "vitest"
import { compileSectionsWithGroups } from "@/lib/content/compile"
import { fetchChapterManifest, fetchChapterSections, fetchCourseManifest } from "@/lib/content/delivery"
import { chapter, group, section } from "@/lib/content/dsl"
import { chapterSource } from "@/lib/content/review"
import { SectionData } from "@/lib/tooling/types"
import { embedLesson, inlineAssets, lessonSubject, lessonTranscript } from "./embed"
import { decodeAudio, embeddedFetch } from "./lesson"

const SHA = "1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d"

const def = chapter(
	"orders",
	"Deadlines for order lookups",
	[
		group("before", "Before", [
			section("lookup", { transcript: "The **call** had no deadline.", files: ["src/client.ts"] }),
		]),
		group("later", "Later", [section("unfinished", { transcript: "Not yet." })], { draft: true }),
		section("summary", { transcript: "Now it has one." }),
	],
	{
		draft: true,
		generated: true,
		source: { pullRequest: "https://github.com/acme/orders/pull/42", commit: SHA },
	},
)

const sections = compileSectionsWithGroups(def).map(({ parsedWords: _parsedWords, ...compiled }) => ({
	section: Schema.decodeSync(SectionData)({
		...compiled,
		wordTimings: [],
		audioFile: `${compiled.id}.0123abcd.webm`,
		_debug: { timingsStatus: "matched", dslWordCount: 5 },
	}),
	audio: new TextEncoder().encode(`voice of ${compiled.id}`),
}))

describe("embedLesson", () => {
	const subject = lessonSubject(def, chapterSource(def))
	const lesson = embedLesson(def, sections, subject)
	const options = { fetch: embeddedFetch(JSON.parse(JSON.stringify(lesson.files))) }

	it("holds everything the player asks for, through the same client as the site", async () => {
		const course = await fetchCourseManifest(options)
		const manifest = await fetchChapterManifest("orders", options)
		const loaded = await fetchChapterSections("orders", manifest, options)

		expect(course.chapters.map(({ id }) => id)).toEqual(["orders"])
		expect(manifest.title).toBe("Deadlines for order lookups")
		expect(manifest.reviewGuide?.files.map(({ path }) => path)).toEqual(["src/client.ts"])
		expect(loaded.map(({ id }) => id)).toEqual(["lookup", "summary"])
		expect(loaded.every((data) => data._debug === undefined)).toBe(true)
	})

	it("doesn't show a draft chapter as a draft, and leaves draft groups out", () => {
		expect(JSON.stringify(lesson.files)).not.toMatch(/draft|unfinished/i)
	})

	it("holds the narration under the URLs the sections point at", () => {
		const bytes = decodeAudio(lesson.audio, "/content/orders/summary.0123abcd.webm")
		expect(new TextDecoder().decode(bytes)).toBe("voice of summary")
		expect(decodeAudio(lesson.audio, "/content/orders/unfinished.0123abcd.webm")).toBeUndefined()
	})

	it("names the pull request, its commit, and that an agent wrote it", () => {
		expect(lesson.subject).toBe("acme/orders#42 at 1a2b3c4 · AI-generated")
		expect(lessonSubject(chapter("plain", "Plain", []), undefined)).toBeUndefined()
	})

	it("gives the transcript the groups' titles as headings", () => {
		expect(lessonTranscript(sections)).toEqual([
			{ heading: "Before", text: "The call had no deadline." },
			{ text: "Now it has one." },
		])
	})
})

describe("inlineAssets", () => {
	it("embeds the fonts a stylesheet refers to", () => {
		const css = `@font-face{src:url(/fonts/Mono.woff2) format("woff2")}.a{background:url(data:image/png;base64,AA)}`
		const inlined = inlineAssets(css, (file) => new TextEncoder().encode(file))
		expect(inlined).toContain(`src:url(data:font/woff2;base64,${btoa("fonts/Mono.woff2")}) format("woff2")`)
		expect(inlined).toContain("url(data:image/png;base64,AA)")
	})

	it("refuses assets it can't embed, rather than leaving a broken reference", () => {
		expect(() => inlineAssets(`.a{background:url("/photo.png")}`, () => new Uint8Array())).toThrow("/photo.png")
	})
})
