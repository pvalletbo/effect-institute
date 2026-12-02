/**
 * Local text-to-speech with Kokoro-82M (https://huggingface.co/hexgrad/Kokoro-82M, Apache-2.0).
 *
 * The model runs in scripts/kokoro/speak.py, which uv runs in its own locked Python environment, so nothing
 * has to be installed besides uv. The first run downloads that environment and the model; later runs need no
 * network. Word timings come from the model's own durations.
 *
 * @module
 */
import { ConfigProvider, Context, Effect, FileSystem, Layer, Option, Path, Schema } from "effect"
import { AppConfig } from "@/backend/services/AppConfig"
import { locateWords, planSpeech, type SpeechSegment, type SpeechWord } from "../core/speech"
import type { MappedTiming } from "../core/timings"
import { setting } from "./env"
import { run } from "./exec"

/**
 * English voices: a = American, b = British; f = female, m = male. The model's other languages have no
 * word timings. Samples and quality grades: https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md
 */
export const KOKORO_VOICES: ReadonlyArray<string> = [
	..."heart alloy aoede bella jessica kore nicole nova river sarah sky".split(" ").map((name) => `af_${name}`),
	..."adam echo eric fenrir liam michael onyx puck santa".split(" ").map((name) => `am_${name}`),
	..."alice emma isabella lily".split(" ").map((name) => `bf_${name}`),
	..."daniel fable george lewis".split(" ").map((name) => `bm_${name}`),
]

/** The voice its author grades highest. Override with KOKORO_VOICE or --voice. */
export const DEFAULT_KOKORO_VOICE = "af_heart"

export class KokoroError extends Schema.TaggedError<KokoroError>()("KokoroError", {
	message: Schema.String,
}) {}

const SpeakResponse = Schema.fromJsonString(
	Schema.Struct({
		segments: Schema.Array(
			Schema.Struct({
				tokens: Schema.Array(
					Schema.Struct({
						text: Schema.String,
						start: Schema.NullOr(Schema.Finite),
						end: Schema.NullOr(Schema.Finite),
					}),
				),
			}),
		),
	}),
)

export interface SpeakRequest {
	readonly voice: string
	readonly segments: ReadonlyArray<Pick<SpeechSegment, "text" | "pauseAfter">>
}

export interface LocalSpeech {
	/** WAV bytes */
	readonly audio: Uint8Array
	/** Times of the transcript words, by index; words the model gave no time are missing */
	readonly timings: ReadonlyArray<MappedTiming>
}

const UV = {
	label: "uv",
	installHint: "Kokoro runs through it: https://docs.astral.sh/uv/getting-started/installation/",
}

/** Runs the model: writes a WAV to the output path and returns the script's JSON. Tests provide a fake. */
export class Speak extends Context.Service<
	Speak,
	{
		readonly speak: (request: SpeakRequest, output: string) => Effect.Effect<string, KokoroError>
		/** The installed uv version line, or None when uv is not on PATH. */
		readonly uvVersion: Effect.Effect<Option.Option<string>>
	}
>()("@app/authoring/Speak") {
	static readonly layer = Layer.effect(
		Speak,
		Effect.gen(function* () {
			const path = yield* Path.Path
			const config = yield* AppConfig
			const script = path.join(config.projectRoot, "scripts", "kokoro", "speak.py")
			return Speak.of({
				speak: (request, output) =>
					run(
						{
							command: "uv",
							args: ["run", "--script", "--frozen", script, output],
							stdin: JSON.stringify(request),
							echoStderr: true,
						},
						UV,
					).pipe(
						Effect.map(({ stdout }) => stdout),
						Effect.mapError((e) => new KokoroError({ message: e.message })),
					),
				uvVersion: run({ command: "uv", args: ["--version"] }, UV).pipe(
					Effect.map(({ stdout }) => Option.some(stdout.trim())),
					Effect.orElseSucceed(() => Option.none<string>()),
				),
			})
		}),
	)
}

export class Kokoro extends Context.Service<
	Kokoro,
	{
		/** The voice that would be used: the one given, else KOKORO_VOICE, else the default. */
		readonly voice: (voiceId?: string) => Effect.Effect<string>
		readonly uvVersion: Effect.Effect<Option.Option<string>>
		/** Synthesized speech plus word timings. */
		readonly textToSpeech: (
			words: ReadonlyArray<SpeechWord>,
			options?: { readonly voiceId?: string | undefined },
		) => Effect.Effect<LocalSpeech, KokoroError>
	}
>()("@app/authoring/Kokoro") {
	static readonly layer = Layer.effect(
		Kokoro,
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const path = yield* Path.Path
			const { speak, uvVersion } = yield* Speak
			const provider = yield* ConfigProvider.ConfigProvider

			const voice = (voiceId?: string) =>
				voiceId === undefined
					? setting("KOKORO_VOICE").pipe(
							Effect.map(Option.getOrElse(() => DEFAULT_KOKORO_VOICE)),
							Effect.provideService(ConfigProvider.ConfigProvider, provider),
						)
					: Effect.succeed(voiceId)

			const textToSpeech = Effect.fn("Kokoro.textToSpeech")(
				function* (words: ReadonlyArray<SpeechWord>, options?: { readonly voiceId?: string | undefined }) {
					const voiceId = yield* voice(options?.voiceId)
					if (!KOKORO_VOICES.includes(voiceId)) {
						return yield* new KokoroError({
							message: `Unknown Kokoro voice "${voiceId}". English voices: ${KOKORO_VOICES.join(", ")}`,
						})
					}
					const segments = planSpeech(words)
					if (segments.length === 0) return yield* new KokoroError({ message: "The transcript has nothing to say" })

					const dir = yield* fs.makeTempDirectoryScoped({ prefix: "narrate-kokoro-" })
					const wav = path.join(dir, "speech.wav")
					yield* Effect.logInfo(`Running Kokoro-82M locally (voice ${voiceId}); the first run downloads about 650 MB`)
					const stdout = yield* speak(
						{ voice: voiceId, segments: segments.map(({ text, pauseAfter }) => ({ text, pauseAfter })) },
						wav,
					)
					const response = yield* Schema.decodeEffect(SpeakResponse)(stdout.trim()).pipe(
						Effect.mapError((e) => new KokoroError({ message: `Kokoro returned an unexpected result: ${e.message}` })),
					)
					if (response.segments.length !== segments.length) {
						return yield* new KokoroError({
							message: `Kokoro spoke ${response.segments.length} of ${segments.length} segments`,
						})
					}
					return {
						audio: yield* fs.readFile(wav),
						timings: segments.flatMap((segment, i) => locateWords(segment, response.segments[i].tokens)),
					}
				},
				(effect) =>
					effect.pipe(
						Effect.scoped,
						Effect.catchTag("PlatformError", (e) => Effect.fail(new KokoroError({ message: e.message }))),
					),
			)

			return Kokoro.of({ voice, uvVersion, textToSpeech })
		}),
	)

	static readonly defaultLayer = Kokoro.layer.pipe(Layer.provide(Speak.layer))
}
