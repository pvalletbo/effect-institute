/**
 * Turns a built chapter into the data of a single-file lesson. Runs in `bun narrate export`, not in the player.
 *
 * @module
 */
import { ChapterPaths } from "@/lib/chapter-paths"
import { compileChapter } from "@/lib/content/compile"
import type { ChapterDef } from "@/lib/content/dsl"
import { type ParsedSource, sourceInfo } from "@/lib/content/review"
import type { SectionData } from "@/lib/tooling/types"
import type { EmbeddedLesson } from "./lesson"
import type { TranscriptSection } from "./page"

/** A section and its narration. Draft groups stay out, as on the published site; a draft chapter is fine. */
export interface NarratedSection {
	readonly section: SectionData
	/** Opus/WebM bytes */
	readonly audio: Uint8Array
}

/** What the lesson is about: `owner/repo#42 at 1a2b3c4`, and whether an agent wrote it. */
export function lessonSubject(def: ChapterDef, source: ParsedSource | undefined): string | undefined {
	const about = source && sourceInfo(source).label
	const commit = source?.kind === "pullRequest" && source.commit ? ` at ${source.commit.slice(0, 7)}` : ""
	const parts = [...(about ? [`${about}${commit}`] : []), ...(def.generated ? ["AI-generated"] : [])]
	return parts.length > 0 ? parts.join(" · ") : undefined
}

export function embedLesson(
	def: ChapterDef,
	sections: readonly NarratedSection[],
	subject: string | undefined,
): EmbeddedLesson {
	const { draft: _, ...manifest } = compileChapter(def)
	return {
		chapter: def.id,
		...(subject && { subject }),
		files: {
			[ChapterPaths.courseManifestUrl()]: { chapters: [{ id: def.id, title: def.title, order: 1 }] },
			[ChapterPaths.chapterManifestUrl(def.id)]: manifest,
			...Object.fromEntries(
				sections.map(({ section: { _debug, ...section } }) => [
					ChapterPaths.sectionJsonFileUrl(def.id, `${section.id}.json`),
					section,
				]),
			),
		},
		audio: Object.fromEntries(
			sections.map(({ section, audio }) => [
				ChapterPaths.audioUrl(def.id, section.audioFile ?? ""),
				Buffer.from(audio).toString("base64"),
			]),
		),
	}
}

export const lessonTranscript = (sections: readonly NarratedSection[]): TranscriptSection[] =>
	sections.map(({ section }) => ({
		...(section.isFirstInGroup && section.groupTitle && { heading: section.groupTitle }),
		text: section.text,
	}))

/** Replace the stylesheet's `url(/...)` references with the files themselves. `readPublic` reads a file of `public/`. */
export const inlineAssets = (css: string, readPublic: (file: string) => Uint8Array) =>
	css.replace(/url\((["']?)\/([^)"']+)\1\)/g, (_, _quote, file: string) => {
		if (!file.endsWith(".woff2")) throw new Error(`Don't know how to inline /${file}, used by the player's stylesheet`)
		return `url(data:font/woff2;base64,${Buffer.from(readPublic(file)).toString("base64")})`
	})
