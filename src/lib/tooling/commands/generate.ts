/**
 * `narrate generate` - generate narration and word timings with text-to-speech (ElevenLabs or Kokoro).
 *
 * @module
 */
import { Effect, Option } from "effect"
import { Command } from "effect/cli"
import { Narration, SPEECH_PROVIDERS } from "@/authoring/server/Narration"
import { CourseService } from "@/backend/services"
import { jsonOpt, optionalSectionArg, printResult, reportFailure, selectSections } from "./narration-shared"
import { chapterOpt, Options } from "./shared"

const allOpt = Options.boolean("all").pipe(
	Options.withAlias("a"),
	Options.withDescription("Generate every section in the chapter that has no audio yet"),
	Options.withDefault(false),
)

const providerOpt = Options.literals("provider", SPEECH_PROVIDERS).pipe(
	Options.withAlias("p"),
	Options.withDescription(
		"Text-to-speech engine (default: AUTHORING_TTS_PROVIDER, else elevenlabs when ELEVENLABS_API_KEY is set, else kokoro)",
	),
	Options.optional,
)

const voiceOpt = Options.text("voice").pipe(
	Options.withDescription(
		"ElevenLabs voice ID (default: ELEVENLABS_VOICE_ID) or Kokoro voice (default: KOKORO_VOICE, else af_heart)",
	),
	Options.optional,
)

const modelOpt = Options.text("model").pipe(
	Options.withDescription("ElevenLabs model ID (default: ELEVENLABS_MODEL_ID, else eleven_v4)"),
	Options.optional,
)

export const generateCmd = Command.make(
	"generate",
	{
		section: optionalSectionArg,
		chapter: chapterOpt,
		all: allOpt,
		provider: providerOpt,
		voice: voiceOpt,
		model: modelOpt,
		json: jsonOpt,
	},
	(args) =>
		Effect.gen(function* () {
			const narration = yield* Narration
			const course = yield* CourseService
			const sections = yield* selectSections(
				course,
				narration,
				args.chapter,
				args.section,
				args.all,
				(hasAudio) => !hasAudio,
			)
			const options = {
				provider: Option.getOrUndefined(args.provider),
				voiceId: Option.getOrUndefined(args.voice),
				modelId: Option.getOrUndefined(args.model),
			}
			for (const section of sections) {
				const result = yield* narration.generate(args.chapter, section, options).pipe(reportFailure(args.json))
				yield* printResult(result, args.json)
			}
		}),
).pipe(
	Command.withDescription(
		"Generate narration with ElevenLabs (needs ELEVENLABS_API_KEY and a voice) or locally with Kokoro-82M (needs uv). Replaces existing audio.",
	),
)
