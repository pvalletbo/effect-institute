import { describe, expect, it } from "vitest"
import { expandFrame } from "../../slideshow"
import { line, stack } from "../animation"
import { compileSlideshow } from "./compile"
import { codeHighlighter, codeLanguages, isCodeLanguage } from "./highlight"

/** github-dark's keyword color */
const KEYWORD = "#F97583"

const colorOf = (tokens: readonly { text: string; color?: string }[], text: string) =>
	tokens.find((t) => t.text.trim() === text)?.color

describe("codeHighlighter", () => {
	it("highlights Kotlin keywords", async () => {
		const highlight = await codeHighlighter("kotlin")
		const tokens = highlight("suspend fun fetchOrder(id: OrderId): Order = repository.find(id)")
		expect(tokens.map((t) => t.text).join("")).toBe(
			"suspend fun fetchOrder(id: OrderId): Order = repository.find(id)",
		)
		expect(colorOf(tokens, "fun")).toBe(KEYWORD)
		expect(colorOf(tokens, "suspend")).toBe(KEYWORD)
	})

	it("highlights Rust keywords", async () => {
		const highlight = await codeHighlighter("rust")
		const tokens = highlight("pub async fn handle(req: Request) -> Result<Response, Error> {")
		expect(colorOf(tokens, "fn")).toBe(KEYWORD)
		expect(colorOf(tokens, "pub")).toBe(KEYWORD)
	})

	it("keeps a separate cache per language", async () => {
		const kotlin = await codeHighlighter("kotlin")
		const rust = await codeHighlighter("rust")
		// `fun` is a Kotlin keyword but a plain identifier in Rust
		expect(colorOf(kotlin("fun main() {}"), "fun")).toBe(KEYWORD)
		expect(colorOf(rust("let fun = 1;"), "fun")).not.toBe(KEYWORD)
	})

	it("recognizes only supported languages", () => {
		expect(codeLanguages).toEqual(["typescript", "kotlin", "rust"])
		expect(isCodeLanguage("rust")).toBe(true)
		expect(isCodeLanguage("cobol")).toBe(false)
	})
})

describe("compileSlideshow language", () => {
	it("highlights frames in the requested language", async () => {
		const slideshow = await compileSlideshow(
			{ animation: stack(line("sig", "fn main() {}")), snapshots: [{ slots: {}, annotations: [] }] },
			"rust",
		)
		const tokens = expandFrame(slideshow.frames[0], slideshow.template).lines.flatMap((l) =>
			l.parts.filter((p) => p.isVisible).flatMap((p) => p.tokens),
		)
		expect(colorOf(tokens, "fn")).toBe(KEYWORD)
	})
})
