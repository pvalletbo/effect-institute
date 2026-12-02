/**
 * Build-time syntax highlighting with Shiki (fine-grained core, JS regex engine, github-dark).
 *
 * Supported languages are listed in {@link codeLanguages}. To add one, import its grammar from
 * `shiki/langs/<name>.mjs`, add it to `grammars`, and add its name to `codeLanguages`.
 *
 * @module
 */

import { createHighlighterCore, type HighlighterCore } from "shiki/core"
import { createJavaScriptRegexEngine } from "shiki/engine/javascript"
import kotlin from "shiki/langs/kotlin.mjs"
import rust from "shiki/langs/rust.mjs"
import typescript from "shiki/langs/typescript.mjs"
import githubDark from "shiki/themes/github-dark.mjs"
import type { Token } from "@/lib/animated-code/slideshow"

/** Languages a section's code can be highlighted as */
export const codeLanguages = ["typescript", "kotlin", "rust"] as const

export type CodeLanguage = (typeof codeLanguages)[number]

/** The language used when a section and its chapter name none */
export const defaultCodeLanguage: CodeLanguage = "typescript"

export function isCodeLanguage(value: string): value is CodeLanguage {
	return (codeLanguages as readonly string[]).includes(value)
}

const grammars = [typescript, kotlin, rust]

/** Tokens for one line of code */
export type Highlight = (code: string) => readonly Token[]

/** No highlighting: the whole text as one uncolored token */
export const plainText: Highlight = (code) => [{ text: code, type: "default" }]

let highlighterPromise: Promise<HighlighterCore> | null = null
const highlightersByLanguage = new Map<CodeLanguage, Highlight>()

/** Load Shiki once, then highlight synchronously in `language`. Results are cached by text. */
export async function codeHighlighter(language: CodeLanguage = defaultCodeLanguage): Promise<Highlight> {
	const existing = highlightersByLanguage.get(language)
	if (existing) return existing
	const highlighter = await (highlighterPromise ??= createHighlighterCore({
		themes: [githubDark],
		langs: grammars,
		engine: createJavaScriptRegexEngine(),
	}))
	const cache = new Map<string, readonly Token[]>()
	const highlight: Highlight = (code) => {
		const cached = cache.get(code)
		if (cached) return cached
		const tokens: Token[] = []
		const lines = highlighter.codeToTokens(code, { lang: language, theme: "github-dark" }).tokens
		for (const [index, line] of lines.entries()) {
			for (const token of line) {
				tokens.push(
					token.color
						? { text: token.content, type: "default", color: token.color }
						: { text: token.content, type: "default" },
				)
			}
			if (index < lines.length - 1) tokens.push({ text: "\n", type: "default" })
		}
		cache.set(code, tokens)
		return tokens
	}
	highlightersByLanguage.set(language, highlight)
	return highlight
}

/** TypeScript highlighting (the default language) */
export const typescriptHighlighter = (): Promise<Highlight> => codeHighlighter("typescript")
