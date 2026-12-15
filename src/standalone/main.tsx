/**
 * The single-file lesson's player. Replaces the transcript the page opens with, and brings it back if the player
 * crashes, so there is always something to read.
 */
import { createRoot } from "react-dom/client"
import { ChapterPage } from "@/components/chapters/ChapterPage"
import { fetchChapterManifest, setContentFetch } from "@/lib/content/delivery"
import { embeddedFetch, embeddedLesson } from "./lesson"
import "@/styles.css"
import "./standalone.css"

async function start(container: HTMLElement) {
	const { chapter, files } = embeddedLesson()
	setContentFetch(embeddedFetch(files))
	const manifest = await fetchChapterManifest(chapter)

	const transcript = container.innerHTML
	const root = createRoot(container, {
		onUncaughtError: (error) => {
			console.error(error)
			container.innerHTML = transcript
		},
	})
	root.render(<ChapterPage chapter={chapter} manifest={manifest} />)
}

const container = document.getElementById("root")
if (container) void start(container)
