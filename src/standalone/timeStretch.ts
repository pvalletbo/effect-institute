/**
 * Change a recording's speed without changing its pitch (WSOLA, waveform-similarity overlap-add).
 *
 * Web Audio speeds a buffer up by playing it higher. This cuts the recording into short overlapping frames, sets
 * them closer together or further apart, and moves each by a few milliseconds to where its waveform lines up with
 * the frame before it. Media elements do the same, but a sandboxed page may not be allowed to use one.
 *
 * @module
 */

const FRAME_SEC = 0.04
/** How far a frame may move to line up with the previous one. Covers a full pitch period down to 100 Hz. */
const SEARCH_SEC = 0.01
/** The search runs at about this rate first, then refines around the best match */
const COARSE_RATE = 8000

/**
 * Where, within `search` samples of `target`, the recording looks most like what follows the previous frame
 * (`expected`): the offset with the highest normalized cross-correlation.
 */
function bestMatch(
	samples: Float32Array,
	expected: number,
	target: number,
	length: number,
	search: number,
	step: number,
) {
	const score = (candidate: number, stride: number) => {
		let product = 0
		let energy = 1e-9
		for (let i = 0; i < length; i += stride) {
			const value = samples[candidate + i]
			product += samples[expected + i] * value
			energy += value * value
		}
		return product / Math.sqrt(energy)
	}
	const pick = (from: number, to: number, by: number, stride: number) => {
		let best = Math.max(0, from)
		let bestScore = Number.NEGATIVE_INFINITY
		for (let candidate = best; candidate <= to; candidate += by) {
			const candidateScore = score(candidate, stride)
			if (candidateScore > bestScore) {
				bestScore = candidateScore
				best = candidate
			}
		}
		return best
	}
	const coarse = pick(target - search, target + search, step, step)
	return pick(coarse - step + 1, coarse + step - 1, 1, 2)
}

/** `input` played at `rate` times its speed, at its original pitch. */
export function timeStretch(input: Float32Array, rate: number, sampleRate: number): Float32Array<ArrayBuffer> {
	const hop = Math.round((FRAME_SEC * sampleRate) / 2)
	const frame = hop * 2
	const search = Math.round(SEARCH_SEC * sampleRate)
	const step = Math.max(1, Math.round(sampleRate / COARSE_RATE))
	const outputLength = Math.round(input.length / rate)

	// Silence at the end, so every read below stays in range
	const samples = new Float32Array(input.length + Math.ceil(hop * rate) + search + step + frame * 2)
	samples.set(input)
	const output = new Float32Array(outputLength + frame)

	// Hann halves add up to 1 where frames overlap. The first frame has nothing to overlap, so it starts at full level.
	const fadeIn = Float32Array.from({ length: hop }, (_, i) => 0.5 - 0.5 * Math.cos((Math.PI * i) / hop))

	let source = 0
	for (let at = 0; at < outputLength; at += hop) {
		if (at > 0) source = bestMatch(samples, source + hop, Math.round(at * rate), hop, search, step)
		for (let i = 0; i < hop; i++) {
			output[at + i] += samples[source + i] * (at === 0 ? 1 : fadeIn[i])
			output[at + hop + i] = samples[source + hop + i] * (1 - fadeIn[i])
		}
	}
	return output.slice(0, outputLength)
}
