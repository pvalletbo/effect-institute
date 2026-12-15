import { describe, expect, it } from "vitest"
import { timeStretch } from "./timeStretch"

const SAMPLE_RATE = 48_000

const tone = (frequency: number, seconds: number) =>
	Float32Array.from(
		{ length: seconds * SAMPLE_RATE },
		(_, i) => 0.5 * Math.sin((2 * Math.PI * frequency * i) / SAMPLE_RATE),
	)

/** Frequency from upward zero crossings, away from the edges */
const frequencyOf = (samples: Float32Array) => {
	const from = Math.round(samples.length * 0.1)
	const to = Math.round(samples.length * 0.9)
	let crossings = 0
	for (let i = from; i < to; i++) if (samples[i - 1] < 0 && samples[i] >= 0) crossings++
	return (crossings * SAMPLE_RATE) / (to - from)
}

const rms = (samples: Float32Array) =>
	Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length)

describe("timeStretch", () => {
	it.each([0.5, 0.75, 1.25, 1.5, 2, 3])("plays at %sx with the same pitch and loudness", (rate) => {
		const input = tone(180, 2)
		const output = timeStretch(input, rate, SAMPLE_RATE)

		expect(output.length).toBe(Math.round(input.length / rate))
		expect(frequencyOf(output)).toBeGreaterThan(177)
		expect(frequencyOf(output)).toBeLessThan(183)
		expect(rms(output) / rms(input)).toBeGreaterThan(0.95)
		expect(rms(output) / rms(input)).toBeLessThan(1.05)
	})

	it("keeps events at their scaled time", () => {
		const input = new Float32Array(2 * SAMPLE_RATE)
		input.set(tone(200, 0.5), SAMPLE_RATE)
		const output = timeStretch(input, 2, SAMPLE_RATE)
		const onset = output.findIndex((value) => Math.abs(value) > 0.1) / SAMPLE_RATE
		expect(onset).toBeGreaterThan(0.47)
		expect(onset).toBeLessThan(0.53)
	})

	it("handles recordings shorter than a frame", () => {
		expect(timeStretch(new Float32Array(100), 2, SAMPLE_RATE).length).toBe(50)
		expect(timeStretch(new Float32Array(0), 2, SAMPLE_RATE).length).toBe(0)
	})
})
