// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest"
import { Context, Effect, Layer, Scope } from "effect"
import { AudioPlayer } from "@/atoms/services/AudioPlayer"
import { embeddedAudioPlayerLayer } from "./EmbeddedAudioPlayer"
import { LESSON_ELEMENT_ID } from "./lesson"

const SAMPLE_RATE = 1000

/** A clock the test moves by hand, and the sources started on it */
let clock: { currentTime: number; resumed: number }
let sources: FakeSource[]
let decodes: Array<{ resolve: (seconds: number) => Promise<void>; reject: (error: Error) => Promise<void> }>

class FakeNode {
	gain = {
		value: 1,
		setValueAtTime: () => {},
		linearRampToValueAtTime: () => {},
		cancelScheduledValues: () => {},
	}
	connect<A>(target: A) {
		return target
	}
}

class FakeSource extends FakeNode {
	buffer: AudioBuffer | null = null
	onended: (() => void) | null = null
	offset = 0
	stopped = false
	start(_when: number, offset: number) {
		this.offset = offset
		sources.push(this)
	}
	stop() {
		this.stopped = true
	}
	end() {
		this.onended?.()
	}
}

const buffer = (length: number) =>
	({
		duration: length / SAMPLE_RATE,
		length,
		sampleRate: SAMPLE_RATE,
		getChannelData: () => new Float32Array(length),
		copyToChannel: () => {},
	}) as unknown as AudioBuffer

class FakeAudioContext {
	destination = {}
	get currentTime() {
		return clock.currentTime
	}
	async resume() {
		clock.resumed++
	}
	async close() {}
	createGain = () => new FakeNode()
	createBufferSource = () => new FakeSource()
	createBuffer = (_channels: number, length: number) => buffer(length)
	decodeAudioData = () =>
		new Promise<AudioBuffer>((resolve, reject) => {
			const settled = () => new Promise<void>((done) => setTimeout(done))
			decodes.push({
				resolve: (seconds) => {
					resolve(buffer(seconds * SAMPLE_RATE))
					return settled()
				},
				reject: (error) => {
					reject(error)
					return settled()
				},
			})
		})
}

beforeEach(() => {
	clock = { currentTime: 0, resumed: 0 }
	sources = []
	decodes = []
	vi.stubGlobal("AudioContext", FakeAudioContext)
	const audio = { "/content/orders/a.webm": btoa("a"), "/content/orders/b.webm": btoa("b") }
	document.body.innerHTML = `<script type="application/json" id="${LESSON_ELEMENT_ID}">${JSON.stringify({ chapter: "orders", files: {}, audio })}</script>`
})
afterEach(() => vi.unstubAllGlobals())

const withPlayer = (test: (player: AudioPlayer["Service"]) => Effect.Effect<void>) =>
	Effect.gen(function* () {
		const services = yield* Layer.buildWithScope(embeddedAudioPlayerLayer, yield* Scope.Scope)
		yield* test(Context.get(services, AudioPlayer))
	}).pipe(Effect.scoped)

const last = () => sources[sources.length - 1] as FakeSource

describe("EmbeddedAudioPlayer", () => {
	it.effect("decodes a section, plays it to its end, and starts over from there", () =>
		withPlayer((player) =>
			Effect.gen(function* () {
				yield* player.loadSection("a", "orders", "a.webm")
				expect(yield* player.get).toMatchObject({ playbackState: "loading", loadedSectionId: "a" })
				yield* Effect.promise(() => decodes[0].resolve(10))
				expect(yield* player.get).toMatchObject({ playbackState: "idle", duration: 10, currentTime: 0 })

				yield* player.play()
				expect((yield* player.get).playbackState).toBe("playing")
				last().end()
				expect(yield* player.get).toMatchObject({ playbackState: "finished", currentTime: 10 })

				yield* player.play()
				expect(last().offset).toBe(0)

				last().end()
				yield* player.restart()
				expect(yield* player.get).toMatchObject({ playbackState: "playing", currentTime: 0 })
			}),
		),
	)

	it.effect("pauses and resumes where it was", () =>
		withPlayer((player) =>
			Effect.gen(function* () {
				yield* player.loadSection("a", "orders", "a.webm")
				yield* Effect.promise(() => decodes[0].resolve(10))
				yield* player.play()
				clock.currentTime = 4
				yield* player.toggle()
				expect(yield* player.get).toMatchObject({ playbackState: "paused", currentTime: 4 })
				expect(last().stopped).toBe(true)

				clock.currentTime = 60
				yield* player.toggle()
				expect(last().offset).toBe(4)
			}),
		),
	)

	it.effect("keeps its place when the speed changes while playing", () =>
		withPlayer((player) =>
			Effect.gen(function* () {
				yield* player.loadSection("a", "orders", "a.webm")
				yield* Effect.promise(() => decodes[0].resolve(10))
				yield* player.play()
				clock.currentTime = 4
				yield* player.setPlaybackRate(2)
				// 4 s in is 2 s into the recording stretched to half its length
				expect(last().buffer?.duration).toBe(5)
				expect(last().offset).toBe(2)

				clock.currentTime = 5
				yield* player.pause()
				expect((yield* player.get).currentTime).toBe(6)
			}),
		),
	)

	it.effect("seeks within the section, and out of the finished state", () =>
		withPlayer((player) =>
			Effect.gen(function* () {
				yield* player.loadSection("a", "orders", "a.webm")
				yield* Effect.promise(() => decodes[0].resolve(10))
				yield* player.play()
				last().end()
				yield* player.seekBy(-3)
				expect(yield* player.get).toMatchObject({ playbackState: "paused", currentTime: 7 })
				yield* player.seekTo(99)
				expect((yield* player.get).currentTime).toBe(10)
				yield* player.seekTo(-1)
				expect((yield* player.get).currentTime).toBe(0)
			}),
		),
	)

	it.effect("plays once loaded when asked while loading, resuming audio from the tap itself", () =>
		withPlayer((player) =>
			Effect.gen(function* () {
				yield* player.loadSection("a", "orders", "a.webm")
				yield* player.seekTo(3)
				yield* player.play()
				expect(clock.resumed).toBe(1)
				expect(sources).toHaveLength(0)
				yield* Effect.promise(() => decodes[0].resolve(10))
				expect((yield* player.get).playbackState).toBe("playing")
				expect(last().offset).toBe(3)
			}),
		),
	)

	it.effect("ignores a section that finishes decoding after another was chosen", () =>
		withPlayer((player) =>
			Effect.gen(function* () {
				yield* player.loadSection("a", "orders", "a.webm")
				yield* player.play()
				yield* player.loadSection("b", "orders", "b.webm")
				yield* Effect.promise(() => decodes[1].resolve(5))
				yield* Effect.promise(() => decodes[0].resolve(10))
				expect(yield* player.get).toMatchObject({ playbackState: "idle", loadedSectionId: "b", duration: 5 })
			}),
		),
	)

	it.effect("reports sections without narration, or with narration it can't decode, as unavailable", () =>
		withPlayer((player) =>
			Effect.gen(function* () {
				yield* player.loadSection("none", "orders", undefined)
				expect((yield* player.get).playbackState).toBe("unavailable")

				const error = vi.spyOn(console, "error").mockImplementation(() => {})
				yield* player.loadSection("a", "orders", "a.webm")
				yield* Effect.promise(() => decodes[0].reject(new Error("bad data")))
				expect((yield* player.get).playbackState).toBe("unavailable")
				yield* player.play()
				expect(sources).toHaveLength(0)
				error.mockRestore()
			}),
		),
	)
})
