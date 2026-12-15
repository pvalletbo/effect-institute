/**
 * # Course DSL
 *
 * TypeScript DSL for defining course content. Compiles to JSON for runtime.
 *
 * @example
 * ```typescript
 * import { section, chapter } from "./dsl"
 *
 * const overview = section("overview", {
 *   transcript: `
 *     Every order starts here. The **handler** looks up the order
 *     with \`orders.find\`.
 *   `,
 *   code: `val order = orders.find(id)`,
 *   language: "kotlin",
 * })
 *
 * export default chapter("orders", "Order service", [overview])
 * ```
 *
 * @module
 */

import type { Animation, CodeLanguage } from "@/lib/animated-code/animation"
import type { StepBuilder } from "@/lib/animated-code/flow"
import { ChapterId, GroupId, SectionId } from "@/lib/tooling/types"

export type { CodeLanguage } from "@/lib/animated-code/animation"
export type { StepBuilder } from "@/lib/animated-code/flow"
// Re-export flow builder for convenience (sections use `on` to define steps)
export { on } from "@/lib/animated-code/flow"

// ============================================================================
// Code Types
// ============================================================================

/** Code can be static string or flow-based animated code */
export type CodeDef = string | AnimatedCodeFlow

// ============================================================================
// Section Definition
// ============================================================================

export interface SectionDef {
	readonly id: SectionId
	/** Markdown transcript with **bold**, *italic*, `code` */
	readonly transcript: string
	/** Static code string or animated code block */
	readonly code?: CodeDef
	/**
	 * Language the code is highlighted as: `"typescript"`, `"kotlin"`, `"rust"`, `"java"`, `"swift"`, `"go"`,
	 * `"python"`, `"sql"`, `"bash"`, `"dockerfile"`, `"yaml"`, `"toml"` or `"json"` (see `codeLanguages`).
	 * Defaults to the chapter's language, then `"typescript"`.
	 */
	readonly language?: CodeLanguage
	/** Step-driven component flow */
	readonly component?: ComponentFlow
	/** Dictionary definitions for words (word → definition) */
	readonly glossary?: Record<string, string>
	/** Hyperlinks for words (word → URL) */
	readonly links?: Record<string, string>
	/** The files the section talks about, linked from under its transcript (see `docs/review-guides.md`) */
	readonly files?: readonly FileRefInput[]
}

// ============================================================================
// Group Definition
// ============================================================================

export interface GroupDef {
	readonly id: GroupId
	readonly title: string
	readonly sections: readonly SectionDef[]
	readonly draft?: boolean
}

// ============================================================================
// Chapter Definition
// ============================================================================

/** A chapter item is either a section (ungrouped) or a group of sections */
export type ChapterItem = SectionDef | GroupDef

/** Type guard for GroupDef */
export function isGroup(item: ChapterItem): item is GroupDef {
	return "sections" in item && Array.isArray(item.sections)
}

export interface ChapterDef {
	readonly id: ChapterId
	readonly title: string
	readonly description?: string
	/** Items can be sections (ungrouped) or groups of sections */
	readonly items: readonly ChapterItem[]
	/** Draft chapters are hidden in production, shown with badge in dev */
	readonly draft?: boolean
	/** Coming soon chapters are always visible but non-clickable with a badge */
	readonly comingSoon?: boolean
	/** Explicit ordering (lower numbers first). Chapters without order are sorted alphabetically after ordered ones. */
	readonly order?: number
	/** Default code language for every section in the chapter (a section's own `language` wins); see {@link SectionDef.language} */
	readonly language?: CodeLanguage
	/** Where the files that sections list live, so they can be linked (see `docs/review-guides.md`) */
	readonly source?: ReviewSource
	/** Suggested order for reading the diff, one note per file (see `docs/review-guides.md`) */
	readonly reviewOrder?: readonly ReviewStep[]
	/** An agent wrote the lesson. Exported lessons say so (see `docs/pr-lessons.md`). */
	readonly generated?: boolean
}

// ============================================================================
// Review Guide
// ============================================================================

/** A single line, or an inclusive `[start, end]` range. Lines count from 1. */
export type LineRange = number | readonly [start: number, end: number]

/** A file a section talks about. `path` is relative to the repository root, e.g. `"src/server.rs"`. */
export interface FileRef {
	readonly path: string
	/** The lines the section talks about */
	readonly lines?: LineRange
	/** Which side of the diff `lines` count in: the new code (default) or the old code */
	readonly side?: "new" | "old"
	/** A short note shown next to the file */
	readonly note?: string
}

/** A file path, or a {@link FileRef} with lines and a note */
export type FileRefInput = string | FileRef

/**
 * Where a chapter's files live: a pull request (links go to its diff) or a repository at a ref
 * (links go to the file at that commit or branch).
 */
export type ReviewSource =
	| {
			readonly pullRequest: string
			/** Full SHA of the pull request's head when the lesson was written: the version it describes */
			readonly commit?: string
			readonly repository?: never
			readonly ref?: never
	  }
	| { readonly repository: string; readonly ref: string; readonly pullRequest?: never; readonly commit?: never }

/** One file in the suggested reading order of the diff */
export interface ReviewStep {
	readonly path: string
	readonly note: string
}

/** Chapter options for review guides */
export interface ReviewGuideOptions {
	readonly source?: ReviewSource
	readonly reviewOrder?: readonly ReviewStep[]
}

// ============================================================================
// Smart Constructors
// ============================================================================

/**
 * Define a section.
 *
 * @example
 * ```typescript
 * section("lookup", {
 *   transcript: `The handler calls \`orders.find\`...`,
 *   code: `const order = await orders.find(id)`,
 *   // Optional: the files the section talks about
 *   files: [{ path: "src/orders/handler.ts", lines: [12, 30], note: "The lookup" }],
 * })
 * ```
 */
export function section(id: string, config: Omit<SectionDef, "id">): SectionDef {
	return { id: SectionId.make(id), ...config }
}

/**
 * Define a group of related sections with a title.
 *
 * @example
 * ```typescript
 * group("before", "Before the change", [
 *   requestFlow,
 *   slowDependency,
 * ])
 * ```
 */
export function group(
	id: string,
	title: string,
	sections: readonly SectionDef[],
	options?: { draft?: boolean },
): GroupDef {
	return { id: GroupId.make(id), title, sections, ...options }
}

/**
 * Define a chapter containing sections or groups.
 *
 * @example
 * ```typescript
 * chapter("orders", "Order service timeouts", [
 *   group("before", "Before the change", [
 *     requestFlow,
 *     slowDependency,
 *   ]),
 *   group("after", "After the change", [
 *     timeoutFix,
 *   ]),
 * ], {
 *   // Optional: link sections' `files` into the pull request, and suggest an order for its diff
 *   source: { pullRequest: "https://github.com/acme/orders/pull/42" },
 *   reviewOrder: [{ path: "src/orders/client.ts", note: "The new timeout" }],
 * })
 * ```
 */
export function chapter(
	id: string,
	title: string,
	items: readonly ChapterItem[],
	options?: {
		description?: string
		draft?: boolean
		comingSoon?: boolean
		order?: number
		language?: CodeLanguage
		generated?: boolean
	} & ReviewGuideOptions,
): ChapterDef {
	return { id: ChapterId.make(id), title, items, ...options }
}

// ============================================================================
// Flow-Based Animated Code
// ============================================================================

/** Flow-based animated code (new API) */
export interface AnimatedCodeFlow {
	readonly animation: Animation
	/** Initial slot state (optional, defaults to first value for each slot) */
	readonly base?: Record<string, string>
	/** Step definitions with slot changes and annotations */
	readonly flow: readonly StepBuilder[]
}

/** Step-driven component definition */
export interface ComponentFlow {
	/** Component name (must be registered in componentRegistry) */
	readonly name: string
	/** Initial component state */
	readonly base?: Record<string, unknown>
	/** Step definitions with state changes */
	readonly flow: readonly StepBuilder[]
}

// ============================================================================
// Helper Functions
// ============================================================================

/** Extract all sections from a chapter, flattening groups */
export function flattenSections(chapter: ChapterDef): readonly SectionDef[] {
	return chapter.items.flatMap((item) => (isGroup(item) ? item.sections : [item]))
}

/** Extract published (non-draft) sections from a chapter, flattening groups */
export function flattenPublishedSections(chapter: ChapterDef): readonly SectionDef[] {
	return chapter.items.flatMap((item) => {
		if (isGroup(item)) {
			return item.draft ? [] : item.sections
		}
		// Standalone sections are always published
		return [item]
	})
}

// ============================================================================
// Type Guards
// ============================================================================

export function isAnimatedCodeFlow(code: CodeDef): code is AnimatedCodeFlow {
	return typeof code !== "string" && "animation" in code && "flow" in code
}

export function isComponentFlow(component: ComponentFlow | undefined): component is ComponentFlow {
	return typeof component === "object" && component !== null && "name" in component && "flow" in component
}
