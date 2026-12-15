/**
 * Writes a lesson as one HTML page: its transcript to read, the lesson's data, and the player.
 *
 * The page is made for GitHub's HTML artifact preview, which shapes it in two ways:
 *
 * - It opens as source, so the first lines say what the file is and how to play it.
 * - It inserts the page in a way that doesn't run `<script>` elements, though it allows inline script. Event handlers
 *   do run, so an image's `onload` adds the player's script to the page again. Where scripts run as usual (the file
 *   opened in a browser, or any other host) the player has already started and the handler does nothing.
 *
 * @module
 */
import { type EmbeddedLesson, LESSON_ELEMENT_ID } from "./lesson"

const PLAYER_ELEMENT_ID = "lesson-player"
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"

export interface TranscriptSection {
	/** Title of the group the section starts, if it starts one */
	readonly heading?: string
	readonly text: string
}

export interface LessonPage {
	readonly title: string
	readonly lesson: EmbeddedLesson
	readonly transcript: readonly TranscriptSection[]
	/** The player's script and stylesheet, with nothing left to load */
	readonly script: string
	readonly style: string
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`)

/** JSON that can't end the script element it sits in */
const inlineJson = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c")

/** A script that can't end its own element. `\x3c` means `<` in strings, templates and regular expressions alike. */
const inlineScript = (code: string) => code.replace(/<(?=\/script|!--)/gi, "\\x3c")

const inlineStyle = (css: string) => css.replace(/<(?=\/style)/gi, "\\3c ")

const START_PLAYER = `this.remove();if(!window.lessonStarted){var s=document.createElement('script');s.textContent=document.getElementById('${PLAYER_ELEMENT_ID}').textContent;document.body.appendChild(s)}`

/** Sets every size and margin itself: the player's stylesheet resets them */
const TRANSCRIPT_STYLE = `
html, body { margin: 0; background: #000; color: #f1efe8 }
.transcript { max-width: 65ch; margin: 0 auto; padding: 2rem 1.5rem; font: 16px/1.7 ui-monospace, monospace }
.transcript h1 { font-size: 1.5em; font-weight: bold; line-height: 1.3; margin: 0 0 0.5em }
.transcript h2 { font-size: 1em; font-weight: bold; margin: 2.5em 0 0.5em }
.transcript p { margin: 0 0 1em }
`

export function renderLessonPage({ title, lesson, transcript, script, style }: LessonPage): string {
	const about = lesson.subject ? `${title} (${lesson.subject})` : title
	const sections = transcript.map(
		({ heading, text }) => `${heading ? `<h2>${escapeHtml(heading)}</h2>\n` : ""}<p>${escapeHtml(text)}</p>`,
	)
	return `<!doctype html>
<!-- Narrated code walkthrough: ${about.replaceAll(">", "")}.
     Select Preview to play it. Below are its transcript, its data and the player. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${TRANSCRIPT_STYLE}</style>
</head>
<body>
<div id="root">
<main class="transcript">
<h1>${escapeHtml(title)}</h1>
${lesson.subject ? `<p>${escapeHtml(lesson.subject)}</p>\n` : ""}${sections.join("\n")}
</main>
</div>
<script type="application/json" id="${LESSON_ELEMENT_ID}">${inlineJson(lesson)}</script>
<style>${inlineStyle(style)}</style>
<script id="${PLAYER_ELEMENT_ID}">window.lessonStarted=true;${inlineScript(script)}</script>
<img src="${PIXEL}" alt="" style="display:none" onload="${START_PLAYER}">
</body>
</html>
`
}
