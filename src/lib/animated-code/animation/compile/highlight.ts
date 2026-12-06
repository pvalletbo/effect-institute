/**
 * Build-time syntax highlighting with Shiki (fine-grained core, JS regex engine, github-dark).
 *
 * Supported languages are listed in {@link codeLanguages}. Each language's grammar is imported the
 * first time a section is highlighted in it. To add one, add its name to `codeLanguages` and an
 * import of `shiki/langs/<grammar>.mjs` to `grammars`, then add a sample to `highlight.test.ts`
 * to check that the grammar works with the JavaScript regex engine.
 *
 * @module
 */

import type { LanguageRegistration } from "shiki"
import { createHighlighterCore, type HighlighterCore } from "shiki/core"
import { createJavaScriptRegexEngine } from "shiki/engine/javascript"
import githubDark from "shiki/themes/github-dark.mjs"
import type { Token } from "@/lib/animated-code/slideshow"

/** Languages a section's code can be highlighted as. One name each: no aliases such as "sh" or "yml". */
export const codeLanguages = [
	"typescript",
	"kotlin",
	"rust",
	"java",
	"swift",
	"go",
	"python",
	"sql",
	"bash",
	"dockerfile",
	"yaml",
	"toml",
	"json",
] as const

export type CodeLanguage = (typeof codeLanguages)[number]

/** The language used when a section and its chapter name none */
export const defaultCodeLanguage: CodeLanguage = "typescript"

export function isCodeLanguage(value: string): value is CodeLanguage {
	return (codeLanguages as readonly string[]).includes(value)
}

type Grammar = () => Promise<{ default: LanguageRegistration[] }>

/** Each language's Shiki grammar, loaded on first use. Shiki knows `bash` and `dockerfile` as aliases of the grammars imported for them. */
export const grammars: Record<CodeLanguage, Grammar> = {
	typescript: () => import("shiki/langs/typescript.mjs"),
	kotlin: () => import("shiki/langs/kotlin.mjs"),
	rust: () => import("shiki/langs/rust.mjs"),
	java: () => import("shiki/langs/java.mjs"),
	swift: () => import("shiki/langs/swift.mjs"),
	go: () => import("shiki/langs/go.mjs"),
	python: () => import("shiki/langs/python.mjs"),
	sql: () => import("shiki/langs/sql.mjs"),
	bash: () => import("shiki/langs/shellscript.mjs"),
	dockerfile: () => import("shiki/langs/docker.mjs"),
	yaml: () => import("shiki/langs/yaml.mjs"),
	toml: () => import("shiki/langs/toml.mjs"),
	json: () => import("shiki/langs/json.mjs"),
}

/** Tokens for one line of code */
export type Highlight = (code: string) => readonly Token[]

/** No highlighting: the whole text as one uncolored token */
export const plainText: Highlight = (code) => [{ text: code, type: "default" }]

let highlighterPromise: Promise<HighlighterCore> | null = null
const highlightersByLanguage = new Map<CodeLanguage, Promise<Highlight>>()

/** Load Shiki and `language`'s grammar once, then highlight synchronously. Results are cached by text. */
export function codeHighlighter(language: CodeLanguage = defaultCodeLanguage): Promise<Highlight> {
	const existing = highlightersByLanguage.get(language)
	if (existing) return existing
	const loading = loadHighlighter(language)
	highlightersByLanguage.set(language, loading)
	loading.catch(() => highlightersByLanguage.delete(language))
	return loading
}

async function loadHighlighter(language: CodeLanguage): Promise<Highlight> {
	const highlighter = await (highlighterPromise ??= createHighlighterCore({
		themes: [githubDark],
		langs: [],
		engine: createJavaScriptRegexEngine(),
	}))
	await highlighter.loadLanguage((await grammars[language]()).default)
	const cache = new Map<string, readonly Token[]>()
	return (code) => {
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
}

/** TypeScript highlighting (the default language) */
export const typescriptHighlighter = (): Promise<Highlight> => codeHighlighter("typescript")
