/**
 * The audio player of the single-file build: plays narration embedded in the page through Web Audio.
 *
 * It can't use `<audio>` like the site does. GitHub shows HTML artifacts under a content security policy without
 * `media-src`, which blocks media elements from loading anything, `data:` and `blob:` URLs included. Decoding the
 * bytes in script isn't loading, so the policy doesn't apply.
 *
 * @module
 */
import { Effect, Layer, SubscriptionRef } from "effect"
import { AudioPlayer, type AudioPlayerState, type PlaybackRate } from "@/atoms/services/AudioPlayer"
import { ChapterPaths } from "@/lib/chapter-paths"
import { decodeAudio, embeddedLesson } from "./lesson"
import { timeStretch } from "./timeStretch"

/** Long enough to hide the click of cutting into a waveform */
const FADE_SEC = 0.015

/** A section's narration while it plays */
interface Playback {
	readonly source: AudioBufferSourceNode
	readonly gain: GainNode
	/** Context time it started at, and the section time it started from */
	readonly startedAt: number
	readonly from: number
	readonly rate: PlaybackRate
}

/** On iPhones, play like a podcast (even with the ring switch on silent) rather than like a sound effect. */
const useMediaPlaybackSession = () => {
	const session = (navigator as { audioSession?: { type: string } }).audioSession
	if (session) session.type = "playback"
}

// Both calls are marked pure so that the site's bundle, which never uses this, leaves it out
export const embeddedAudioPlayerLayer = /* @__PURE__ */ Layer.effect(
	AudioPlayer,
	/* @__PURE__ */ Effect.gen(function* () {
		const stateRef = yield* SubscriptionRef.make<AudioPlayerState>({
			playbackState: "idle",
			duration: 0,
			currentTime: 0,
			loadedSectionId: null,
		})
		const runSync = Effect.runSyncWith(yield* Effect.context<never>())
		const update = (changes: Partial<AudioPlayerState>) =>
			runSync(SubscriptionRef.update(stateRef, (state) => ({ ...state, ...changes })))
		const state = () => runSync(SubscriptionRef.get(stateRef))

		useMediaPlaybackSession()
		const context = new AudioContext()
		const output = context.createGain()
		output.connect(context.destination)

		let url: string | null = null
		let loads = 0
		/** The loaded section at normal speed, and at the last other speed it was played at */
		let recording: AudioBuffer | null = null
		let stretched: { readonly rate: PlaybackRate; readonly buffer: AudioBuffer } | null = null
		let rate: PlaybackRate = 1
		let playing: Playback | null = null
		/** Section time while nothing plays */
		let position = 0
		let playWhenLoaded = false
		let frame: number | null = null

		const duration = () => recording?.duration ?? 0

		const now = () => {
			if (!playing) return position
			const elapsed = Math.max(0, context.currentTime - playing.startedAt) * playing.rate
			return Math.min(playing.from + elapsed, duration())
		}

		const followClock = () => {
			update({ currentTime: now() })
			frame = requestAnimationFrame(followClock)
		}

		const stopClock = () => {
			if (frame !== null) cancelAnimationFrame(frame)
			frame = null
		}

		const atRate = (original: AudioBuffer) => {
			if (rate === 1) return original
			if (stretched?.rate !== rate) {
				const samples = timeStretch(original.getChannelData(0), rate, original.sampleRate)
				const buffer = context.createBuffer(1, Math.max(1, samples.length), original.sampleRate)
				buffer.copyToChannel(samples, 0)
				stretched = { rate, buffer }
			}
			return stretched.buffer
		}

		const start = (from: number) => {
			if (!recording) return
			const source = context.createBufferSource()
			source.buffer = atRate(recording)
			const gain = context.createGain()
			const startedAt = context.currentTime
			gain.gain.setValueAtTime(0, startedAt)
			gain.gain.linearRampToValueAtTime(1, startedAt + FADE_SEC)
			source.connect(gain).connect(output)

			const playback: Playback = { source, gain, startedAt, from, rate }
			source.onended = () => {
				if (playing !== playback) return
				playing = null
				position = duration()
				stopClock()
				update({ playbackState: "finished", currentTime: position })
			}
			source.start(startedAt, from / rate)
			playing = playback
			if (frame === null) followClock()
		}

		const stop = () => {
			if (!playing) return
			position = now()
			const { source, gain } = playing
			playing = null
			stopClock()
			const at = context.currentTime
			gain.gain.cancelScheduledValues(at)
			gain.gain.setValueAtTime(gain.gain.value, at)
			gain.gain.linearRampToValueAtTime(0, at + FADE_SEC)
			source.stop(at + FADE_SEC)
		}

		// Browsers keep the context suspended until it is resumed by a tap or key press itself, not by something the
		// press leads to a frame later
		const unlock = () => void context.resume().catch(() => {})
		const unlockEvents = ["click", "keydown"] as const
		for (const type of unlockEvents) window.addEventListener(type, unlock, { capture: true })

		yield* Effect.addFinalizer(() =>
			Effect.sync(() => {
				for (const type of unlockEvents) window.removeEventListener(type, unlock, { capture: true })
				stop()
				void context.close().catch(() => {})
			}),
		)

		const play = () => {
			unlock()
			if (playing || state().playbackState === "unavailable") return
			if (!recording) {
				playWhenLoaded = true
				return
			}
			start(position < duration() ? position : 0)
			update({ playbackState: "playing" })
		}

		const pause = () => {
			playWhenLoaded = false
			if (!playing) return
			stop()
			update({ playbackState: "paused", currentTime: position })
		}

		const seekTo = (timeSec: number) => {
			const target = recording ? Math.max(0, Math.min(timeSec, duration())) : Math.max(0, timeSec)
			if (playing) {
				stop()
				start(target)
			}
			position = target
			// Until the section is loaded, only remember where to start
			if (!recording) return
			update({
				currentTime: target,
				...(state().playbackState === "finished" && target < duration() && { playbackState: "paused" }),
			})
		}

		const loaded = (buffer: AudioBuffer) => {
			recording = buffer
			position = Math.min(position, buffer.duration)
			update({ playbackState: "idle", duration: buffer.duration, currentTime: position })
			if (playWhenLoaded) play()
		}

		const unload = () => {
			loads++
			stop()
			recording = null
			stretched = null
			position = 0
			playWhenLoaded = false
		}

		return AudioPlayer.of({
			changes: SubscriptionRef.changes(stateRef),
			stateRef,
			get: SubscriptionRef.get(stateRef),

			loadSection: (sectionId, chapter, audioFile) =>
				Effect.sync(() => {
					const nextUrl = audioFile ? ChapterPaths.audioUrl(chapter, audioFile) : null
					if (nextUrl !== null && nextUrl === url) return
					url = nextUrl
					unload()

					const section = { duration: 0, currentTime: 0, loadedSectionId: sectionId }
					const bytes = nextUrl === null ? undefined : decodeAudio(embeddedLesson().audio, nextUrl)
					if (!bytes) return update({ ...section, playbackState: "unavailable" })

					update({ ...section, playbackState: "loading" })
					const load = loads
					context.decodeAudioData(bytes).then(
						(buffer) => {
							if (load === loads) loaded(buffer)
						},
						(error) => {
							if (load !== loads) return
							console.error(`[AudioPlayer] Couldn't decode the narration of ${sectionId}:`, error)
							update({ playbackState: "unavailable" })
						},
					)
				}),

			// Everything is in the page already
			preload: () => Effect.void,

			play: () => Effect.sync(play),
			pause: () => Effect.sync(pause),
			toggle: () => Effect.sync(() => (playing ? pause() : play())),
			restart: () =>
				Effect.sync(() => {
					seekTo(0)
					play()
				}),
			seekTo: (timeSec) => Effect.sync(() => seekTo(timeSec)),
			seekBy: (deltaSec) => Effect.sync(() => seekTo(now() + deltaSec)),

			setPlaybackRate: (nextRate) =>
				Effect.sync(() => {
					if (nextRate === rate) return
					const wasPlaying = playing !== null
					stop()
					rate = nextRate
					if (wasPlaying) start(position)
				}),

			setVolume: (volume) =>
				Effect.sync(() => {
					output.gain.value = Math.max(0, Math.min(1, volume))
				}),
		})
	}),
)
