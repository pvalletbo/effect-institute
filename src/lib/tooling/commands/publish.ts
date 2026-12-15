/**
 * `narrate publish` - put an exported lesson on its pull request.
 *
 * @module
 */
import { Console, Effect, Option, Path } from "effect"
import { Command } from "effect/cli"
import { AppConfig } from "@/backend/services/AppConfig"
import { publishLesson } from "../../../../scripts/publish-lesson/publish"
import { lessonDir } from "./export"
import { CommandError } from "./narration-shared"
import { Args, Options } from "./shared"

const chapterArg = Args.text({ name: "chapter" }).pipe(Args.withDescription("Chapter ID, already exported"))

const pullRequestOpt = Options.text("pr").pipe(
	Options.withDescription("Pull request URL (default: the chapter's source)"),
	Options.optional,
)

export const publishCmd = Command.make("publish", { chapter: chapterArg, pullRequest: pullRequestOpt }, (args) =>
	Effect.gen(function* () {
		const path = yield* Path.Path
		const config = yield* AppConfig
		const url = yield* Effect.try({
			try: () =>
				publishLesson({
					dir: path.join(config.projectRoot, lessonDir(args.chapter)),
					pullRequest: Option.getOrUndefined(args.pullRequest),
				}),
			catch: (error) => new CommandError({ message: error instanceof Error ? error.message : String(error) }),
		})
		yield* Console.log(`✓ Published to ${url}`)
	}),
).pipe(Command.withDescription("Publish an exported lesson to its pull request's Artifacts tab (needs gh, signed in)"))
