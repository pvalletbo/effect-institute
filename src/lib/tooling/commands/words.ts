/**
 * `narrate words` - list a section's words with indices and nth values.
 *
 * @module
 */
import { Console, Effect, Option } from "effect"
import { Command } from "effect/cli"
import { CourseService } from "@/backend/services"
import { findTriggerMatches } from "@/lib/text"
import { Args, chapterOpt, Options } from "./shared"
import { formatWordRows } from "./words-format"

const wordsSectionArg = Args.text({ name: "section" }).pipe(Args.withDescription("Section ID (e.g., section1)"))

const findOpt = Options.text("find").pipe(
	Options.withAlias("f"),
	Options.withDescription(
		'Mark where a step ref (a word or phrase) matches, with each match\'s nth, e.g. --find "shared client"',
	),
	Options.optional,
)

export const wordsCmd = Command.make(
	"words",
	{ section: wordsSectionArg, chapter: chapterOpt, find: findOpt },
	(args) =>
		Effect.gen(function* () {
			const courseService = yield* CourseService
			const section = yield* courseService.readSection(args.chapter, args.section)
			const find = Option.getOrUndefined(args.find)

			yield* Console.log(`\nWords in ${args.chapter}/${args.section} (${section.wordTimings.length} total):`)
			yield* Console.log(`#n: the nth that makes on("<word>") fire on that word\n`)

			for (const row of formatWordRows(section.wordTimings, find)) {
				yield* Console.log(row)
			}
			if (
				find !== undefined &&
				findTriggerMatches(
					find,
					section.wordTimings.map((w) => w.word),
				).length === 0
			) {
				yield* Console.log(`\n"${find}" matches no word`)
			}
		}),
).pipe(Command.withDescription("List all words in a section with their indices and nth values"))
