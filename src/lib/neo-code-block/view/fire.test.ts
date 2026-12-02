import { describe, expect, it } from "vitest"
import { createFire, MAX_HEAT, paintFire, stepFire } from "./fire"

/** A repeatable random source */
const seeded =
	(seed = 1) =>
	() => {
		seed = (seed * 16807) % 2147483647
		return seed / 2147483647
	}

const rowHeat = (fire: ReturnType<typeof createFire>, y: number) =>
	[...fire.heat.subarray(y * fire.width, (y + 1) * fire.width)].reduce((a, b) => a + b, 0)

describe("fire", () => {
	it("rises from its fuel and cools on the way up", () => {
		const fire = createFire(20, 14)
		const random = seeded()
		for (let i = 0; i < 40; i++) stepFire(fire, () => 1, random)
		expect(rowHeat(fire, 13)).toBeGreaterThan(rowHeat(fire, 8))
		expect(rowHeat(fire, 8)).toBeGreaterThan(rowHeat(fire, 1))
		expect(rowHeat(fire, 8)).toBeGreaterThan(0)
		expect(Math.max(...fire.heat)).toBeLessThanOrEqual(MAX_HEAT)
	})

	it("burns only above columns with fuel, give or take drift", () => {
		const fire = createFire(60, 10)
		const random = seeded()
		for (let i = 0; i < 40; i++) stepFire(fire, (x) => (x < 20 ? 1 : 0), random)
		for (let y = 0; y < 10; y++) expect(fire.heat[y * 60 + 45]).toBe(0)
	})

	it("goes out when the fuel does", () => {
		const fire = createFire(20, 14)
		const random = seeded()
		for (let i = 0; i < 20; i++) stepFire(fire, () => 1, random)
		for (let i = 0; i < 40; i++) stepFire(fire, () => 0, random)
		const pixels = new Uint8ClampedArray(20 * 14 * 4)
		paintFire(fire, pixels)
		expect(pixels.every((v) => v === 0)).toBe(true)
	})
})
