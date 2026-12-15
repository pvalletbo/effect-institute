/**
 * A lesson embedded in its page: what `bun narrate export` writes into the HTML and the player reads back.
 *
 * The player asks for the same `/content/...` URLs as on the site; here they are keys into the embedded files.
 *
 * @module
 */
import type { ContentFetch } from "@/lib/content/delivery"

/** ID of the `<script type="application/json">` holding the lesson */
export const LESSON_ELEMENT_ID = "lesson-data"

export interface EmbeddedLesson {
	readonly chapter: string
	/** What the lesson is about, e.g. `owner/repo#42 at 1a2b3c4`. Shown in the player's footer. */
	readonly subject?: string
	/** JSON content files by URL: the course and chapter manifests and the sections */
	readonly files: Readonly<Record<string, unknown>>
	/** Base64 Opus/WebM narration by URL */
	readonly audio: Readonly<Record<string, string>>
}

let embedded: EmbeddedLesson | undefined

/** The lesson embedded in this page. */
export function embeddedLesson(): EmbeddedLesson {
	if (!embedded) {
		const element = document.getElementById(LESSON_ELEMENT_ID)
		if (!element?.textContent) throw new Error("This page has no embedded lesson")
		embedded = JSON.parse(element.textContent) as EmbeddedLesson
	}
	return embedded
}

/** Answers content requests from the embedded files. */
export const embeddedFetch =
	(files: EmbeddedLesson["files"]): ContentFetch =>
	async (url) =>
		url in files ? Response.json(files[url]) : new Response(null, { status: 404 })

/** The bytes of a narration file, or `undefined` when the lesson doesn't have it. */
export function decodeAudio(audio: EmbeddedLesson["audio"], url: string): ArrayBuffer | undefined {
	const base64 = audio[url]
	if (base64 === undefined) return undefined
	const binary = atob(base64)
	const bytes = new Uint8Array(binary.length)
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
	return bytes.buffer
}
