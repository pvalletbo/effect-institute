import { NodeServices } from "@effect/platform-node"
import { describe, expect, it } from "@effect/vitest"
import { ConfigProvider, Effect, FileSystem, Layer, Option } from "effect"
import { parseTranscript } from "@/lib/content/compile"
import { DEFAULT_KOKORO_VOICE, KOKORO_VOICES, Kokoro, KokoroError, Speak, type SpeakRequest } from "./Kokoro"

const { words } = parseTranscript("Call `thread::spawn` once.\n\nThen wait.")

/** Two tokens a second, the way scripts/kokoro/speak.py reports them. */
const spokenBy = (request: SpeakRequest) => {
	let at = 0
	return {
		segments: request.segments.map(({ text }) => ({
			tokens: (text.match(/\w+|[^\w\s]/g) ?? []).map((token) => ({ text: token, start: at++ / 2, end: at / 2 })),
		})),
	}
}

/** A Kokoro layer that never starts uv or the model: it records each request and answers with respond(). */
const mocked = (
	env: Record<string, string> = {},
	respond: (request: SpeakRequest) => Effect.Effect<string, KokoroError> = (request) =>
		Effect.succeed(`${JSON.stringify(spokenBy(request))}\n`),
) => {
	const requests: SpeakRequest[] = []
	const fakeSpeak = Layer.effect(
		Speak,
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			return Speak.of({
				speak: (request, output) => {
					requests.push(request)
					return fs.writeFile(output, new Uint8Array([1, 2, 3])).pipe(Effect.orDie, Effect.andThen(respond(request)))
				},
				uvVersion: Effect.succeed(Option.none()),
			})
		}),
	)
	const layer = Kokoro.layer.pipe(
		Layer.provide(fakeSpeak),
		Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown(env))),
		Layer.provide(NodeServices.layer),
	)
	return { layer, requests }
}

describe("Kokoro", () => {
	it.effect("speaks the transcript and returns the audio with times per transcript word", () => {
		const { layer, requests } = mocked()
		return Effect.gen(function* () {
			const kokoro = yield* Kokoro
			const speech = yield* kokoro.textToSpeech(words)
			expect([...speech.audio]).toEqual([1, 2, 3])
			expect(requests).toEqual([
				{
					voice: DEFAULT_KOKORO_VOICE,
					segments: [
						{ text: "Call thread spawn once.", pauseAfter: 0.4 },
						{ text: "Then wait.", pauseAfter: 0 },
					],
				},
			])
			// Call, thread::spawn (two tokens), once, then after the full stop: Then, wait.
			expect(speech.timings).toEqual([
				{ sourceIndex: 0, start: 0, end: 0.5 },
				{ sourceIndex: 1, start: 0.5, end: 1.5 },
				{ sourceIndex: 2, start: 1.5, end: 2 },
				{ sourceIndex: 3, start: 2.5, end: 3 },
				{ sourceIndex: 4, start: 3, end: 3.5 },
			])
		}).pipe(Effect.provide(layer))
	})

	it.effect("prefers an explicit voice over KOKORO_VOICE", () => {
		const { layer, requests } = mocked({ KOKORO_VOICE: "bm_george" })
		return Effect.gen(function* () {
			const kokoro = yield* Kokoro
			yield* kokoro.textToSpeech(words)
			yield* kokoro.textToSpeech(words, { voiceId: "am_michael" })
			expect(requests.map((r) => r.voice)).toEqual(["bm_george", "am_michael"])
		}).pipe(Effect.provide(layer))
	})

	it.effect("lists the voices when one is unknown, without running the model", () => {
		const { layer, requests } = mocked({ KOKORO_VOICE: "../../etc/passwd" })
		return Effect.gen(function* () {
			const kokoro = yield* Kokoro
			const error = yield* Effect.flip(kokoro.textToSpeech(words))
			expect(error.message).toContain('Unknown Kokoro voice "../../etc/passwd"')
			expect(error.message).toContain("af_heart")
			expect(requests).toEqual([])
		}).pipe(Effect.provide(layer))
	})

	it.effect("fails when there is nothing to say, without running the model", () => {
		const { layer, requests } = mocked()
		return Effect.gen(function* () {
			const kokoro = yield* Kokoro
			const error = yield* Effect.flip(kokoro.textToSpeech(parseTranscript("`=>`").words))
			expect(error.message).toContain("nothing to say")
			expect(requests).toEqual([])
		}).pipe(Effect.provide(layer))
	})

	it.effect("passes on the script's failure", () => {
		const { layer } = mocked({}, () => Effect.fail(new KokoroError({ message: "uv not found." })))
		return Effect.gen(function* () {
			const kokoro = yield* Kokoro
			expect((yield* Effect.flip(kokoro.textToSpeech(words))).message).toBe("uv not found.")
		}).pipe(Effect.provide(layer))
	})

	it.effect("rejects output that is not a result for every segment", () => {
		const garbage = mocked({}, () => Effect.succeed("Traceback"))
		const short = mocked({}, () => Effect.succeed('{"segments":[]}'))
		return Effect.gen(function* () {
			const fails = (layer: Layer.Layer<Kokoro>) =>
				Effect.gen(function* () {
					return (yield* Effect.flip((yield* Kokoro).textToSpeech(words))).message
				}).pipe(Effect.provide(layer))
			expect(yield* fails(garbage.layer)).toContain("unexpected result")
			expect(yield* fails(short.layer)).toContain("0 of 2 segments")
		})
	})

	it("offers only English voices, the ones the model gives word timings for", () => {
		expect(KOKORO_VOICES).toHaveLength(28)
		expect(KOKORO_VOICES.every((voice) => /^[ab][fm]_[a-z]+$/.test(voice))).toBe(true)
		expect(KOKORO_VOICES).toContain(DEFAULT_KOKORO_VOICE)
	})
})
