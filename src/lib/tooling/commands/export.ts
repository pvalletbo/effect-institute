/**
 * `narrate export` - write a chapter as one self-contained HTML file, voice included.
 *
 * @module
 */
import { readFileSync } from "node:fs"
import { Console, Effect, FileSystem, Path } from "effect"
import { Command } from "effect/cli"
import { Audio } from "@/authoring/server/Audio"
import { run } from "@/authoring/server/exec"
import { Narration } from "@/authoring/server/Narration"
import { CourseService } from "@/backend/services"
import { AppConfig } from "@/backend/services/AppConfig"
import { flattenPublishedSections } from "@/lib/content/dsl"
import { chapterSource } from "@/lib/content/review"
import { embedLesson, inlineAssets, lessonSubject, lessonTranscript } from "@/standalone/embed"
import { renderLessonPage } from "@/standalone/page"
import { LESSON_HTML, LESSON_INFO, type LessonInfo } from "../../../../scripts/publish-lesson/publish"
import { checkSection } from "./doctor"
import { CommandError } from "./narration-shared"
import { Args, Options } from "./shared"

/**
 * GitHub documents no size limit for an HTML artifact. Its own sample recipe refuses to embed more than 4 MiB, so
 * larger lessons get a warning.
 */
const LARGE_BYTES = 4 * 1024 * 1024

const chapterArg = Args.text({ name: "chapter" }).pipe(Args.withDescription("Chapter ID to export"))

const bitrateOpt = Options.text("bitrate").pipe(
	Options.withDescription('Opus bitrate of the embedded narration, or "original" to embed the audio files as they are'),
	Options.withDefault("32k"),
)

const kilobytes = (bytes: number) => `${Math.round(bytes / 1024)} KB`

/** Where a chapter's exported lesson goes, relative to the project root */
export const lessonDir = (chapter: string) => `.authoring/lessons/${chapter}`

export const exportCmd = Command.make("export", { chapter: chapterArg, bitrate: bitrateOpt }, (args) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const config = yield* AppConfig
		const course = yield* CourseService
		const narration = yield* Narration
		const audio = yield* Audio
		const chapter = args.chapter

		const def = yield* course.loadChapter(chapter)
		yield* course.build(chapter, { failOnError: true })

		const published = flattenPublishedSections(def)
		if (published.length === 0) {
			return yield* new CommandError({ message: `${chapter} has nothing to export: all of its groups are drafts` })
		}
		// Every section needs a voice that matches its words; a lesson with gaps isn't worth publishing
		const problems: string[] = []
		for (const { id, transcript } of published) {
			const files = narration.paths(chapter, id)
			const timings = (yield* fs.exists(files.timings)) ? yield* fs.readFileString(files.timings) : null
			const state = checkSection(transcript, yield* fs.exists(files.audio), timings)
			if (state !== "ok" && state !== "estimated") problems.push(`${id} (${state})`)
		}
		if (problems.length > 0) {
			return yield* new CommandError({
				message: `These sections have no up-to-date narration: ${problems.join(", ")}. Generate it with bun narrate generate -c ${chapter} <section>, or --all for every section without audio.`,
			})
		}

		const work = yield* fs.makeTempDirectoryScoped({ prefix: "narrate-export-" })
		const sections = yield* Effect.forEach(published, ({ id }) =>
			Effect.gen(function* () {
				const original = narration.paths(chapter, id).audio
				const compressed = path.join(work, `${id}.webm`)
				if (args.bitrate !== "original") yield* audio.compress(original, compressed, args.bitrate)
				return {
					section: yield* course.readSection(chapter, id),
					audio: yield* fs.readFile(args.bitrate === "original" ? original : compressed),
				}
			}),
		)

		yield* Console.log("Building the player...")
		yield* run(
			{
				command: process.execPath,
				args: ["run", "vite", "build", "--config", "vite.standalone.config.ts", "--logLevel", "error"],
			},
			{ label: "vite", installHint: "Run bun install." },
		)
		const player = path.join(config.projectRoot, ".authoring", "player")
		const style = inlineAssets(yield* fs.readFileString(path.join(player, "player.css")), (file) =>
			readFileSync(path.join(config.projectRoot, "public", file)),
		)

		const source = chapterSource(def)
		const lesson = embedLesson(def, sections, lessonSubject(def, source))
		const html = renderLessonPage({
			title: def.title,
			lesson,
			transcript: lessonTranscript(sections),
			script: yield* fs.readFileString(path.join(player, "player.js")),
			style,
		})
		const info: LessonInfo = {
			chapter,
			...(source?.kind === "pullRequest" && { pullRequest: source.url }),
		}

		const output = path.join(config.projectRoot, lessonDir(chapter))
		yield* fs.makeDirectory(output, { recursive: true })
		yield* fs.writeFileString(path.join(output, LESSON_HTML), html)
		yield* fs.writeFileString(path.join(output, LESSON_INFO), `${JSON.stringify(info, null, "\t")}\n`)

		const size = Buffer.byteLength(html)
		const voice = Object.values(lesson.audio).reduce((sum, base64) => sum + base64.length, 0)
		yield* Console.log(`\n✓ ${lessonDir(chapter)}/${LESSON_HTML}`)
		yield* Console.log(
			`  ${kilobytes(size)}: narration ${kilobytes(voice)}, player and data ${kilobytes(size - voice)}`,
		)
		if (size > LARGE_BYTES) {
			yield* Console.log(
				`\n! Over ${kilobytes(LARGE_BYTES)}, GitHub may refuse or struggle to show it. Shorten the lesson or lower --bitrate.`,
			)
		}
	}).pipe(Effect.scoped),
).pipe(Command.withDescription("Write a chapter as one self-contained HTML file, voice included (needs ffmpeg)"))
