// @vitest-environment jsdom
import { describe, expect, it } from "vitest"
import { embeddedFetch, LESSON_ELEMENT_ID } from "./lesson"
import { renderLessonPage } from "./page"

const page = (overrides: Partial<Parameters<typeof renderLessonPage>[0]> = {}) =>
	renderLessonPage({
		title: "Orders & <deadlines>",
		lesson: { chapter: "orders", subject: "acme/orders#42 at 1a2b3c4", files: {}, audio: {} },
		transcript: [{ heading: "Before", text: 'The call was "unbounded" </main>.' }, { text: "Now it isn't." }],
		script: "",
		style: "p { color: red }",
		...overrides,
	})

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html")

// Page scripts run in jsdom's own window, which tests can't reach. They report through the document instead.
const reported = () => document.documentElement.dataset

describe("renderLessonPage", () => {
	it("opens with a comment saying what it is and how to play it", () => {
		expect(page().split("\n").slice(1, 3).join("\n")).toBe(
			"<!-- Narrated code walkthrough: Orders & <deadlines (acme/orders#42 at 1a2b3c4).\n     Select Preview to play it. Below are its transcript, its data and the player. -->",
		)
	})

	it("shows the transcript until the player starts", () => {
		const root = parse(page()).getElementById("root")
		expect(root?.querySelector("h1")?.textContent).toBe("Orders & <deadlines>")
		expect([...(root?.querySelectorAll("h2, p") ?? [])].map((element) => element.textContent)).toEqual([
			"acme/orders#42 at 1a2b3c4",
			"Before",
			'The call was "unbounded" </main>.',
			"Now it isn't.",
		])
	})

	it("keeps data and code that mention script tags inside their elements, meaning the same", () => {
		const files = { "/content/orders/a.json": { code: "</script><script>alert(1)</script><!--" } }
		const script = 'document.documentElement.dataset.text = "</script><!--" + /^<\\/SCRIPT>$/i.test("</script>")'
		const embedded = parse(page({ lesson: { chapter: "orders", files, audio: {} }, script }))

		expect(embedded.querySelectorAll("script")).toHaveLength(2)
		expect(JSON.parse(embedded.getElementById(LESSON_ELEMENT_ID)?.textContent ?? "").files).toEqual(files)

		const player = document.createElement("script")
		player.textContent = embedded.getElementById("lesson-player")?.textContent ?? ""
		document.body.append(player)
		expect(reported().text).toBe("</script><!--true")
	})

	it("starts the player once where the host inserts the page without running its scripts", () => {
		const script = "document.documentElement.dataset.runs = Number(document.documentElement.dataset.runs ?? 0) + 1"
		// A window where no player has started yet
		document.body.append(
			Object.assign(document.createElement("script"), { textContent: "window.lessonStarted = false" }),
		)
		const insert = () => {
			document.body.innerHTML = page({ script })
			return document.querySelector("img") as HTMLImageElement
		}

		const image = insert()
		expect(reported().runs).toBeUndefined()
		image.dispatchEvent(new Event("load"))
		expect(reported().runs).toBe("1")
		expect(document.querySelector("img")).toBeNull()

		// Where the page's script did run, the image has nothing left to do
		insert().dispatchEvent(new Event("load"))
		expect(reported().runs).toBe("1")
	})
})

describe("embeddedFetch", () => {
	it("answers with the embedded files, and 404 for others", async () => {
		const fetch = embeddedFetch({ "/content/manifest.json": { chapters: [] } })
		expect(await (await fetch("/content/manifest.json")).json()).toEqual({ chapters: [] })
		expect((await fetch("/content/missing.json")).status).toBe(404)
	})
})
