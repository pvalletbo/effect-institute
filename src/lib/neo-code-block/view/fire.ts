/**
 * Pixel-art fire: a coarse grid of heat that rises, cools and drifts, drawn with a small palette.
 *
 * Pure apart from the random source passed in. LineBurn draws it over a burning line.
 *
 * @module
 */

export const MAX_HEAT = 36

/** Cold to hot, as [r, g, b, a]. Few colors with hard steps, so it reads as pixel art. */
const PALETTE: ReadonlyArray<readonly [number, number, number, number]> = [
	[0, 0, 0, 0],
	[64, 14, 12, 150],
	[122, 24, 14, 215],
	[176, 40, 14, 255],
	[220, 72, 16, 255],
	[242, 116, 24, 255],
	[250, 160, 36, 255],
	[253, 200, 64, 255],
	[255, 232, 128, 255],
	[255, 250, 214, 255],
]

const colorOf = (heat: number) => PALETTE[Math.ceil((heat / MAX_HEAT) * (PALETTE.length - 1))]

interface Ember {
	x: number
	y: number
	vx: number
	vy: number
	life: number
}

export interface Fire {
	readonly width: number
	readonly height: number
	/** Heat per cell, top row first */
	readonly heat: Uint8Array
	embers: Ember[]
}

export const createFire = (width: number, height: number): Fire => ({
	width,
	height,
	heat: new Uint8Array(width * height),
	embers: [],
})

/**
 * Advance one tick: light the bottom row from `fuel` (0 to 1 per column), then let every cell take
 * the heat below it, a little cooler and shifted sideways.
 */
export function stepFire(fire: Fire, fuel: (x: number) => number, random: () => number = Math.random): void {
	const { width, height, heat } = fire
	const bottom = (height - 1) * width
	for (let x = 0; x < width; x++) {
		const flicker = 0.7 + 0.3 * random()
		heat[bottom + x] = Math.round(Math.min(1, Math.max(0, fuel(x))) * flicker * MAX_HEAT)
	}

	// Tall enough to lick the line above, whatever the grid's resolution
	const cooling = (2 * MAX_HEAT) / (height * 0.75)
	for (let y = 0; y < height - 1; y++) {
		for (let x = 0; x < width; x++) {
			const drift = Math.floor(random() * 3) - 1
			const from = Math.min(width - 1, Math.max(0, x + drift))
			heat[y * width + x] = Math.max(0, heat[(y + 1) * width + from] - Math.floor(random() * (cooling + 1)))
		}
	}

	for (const ember of fire.embers) {
		ember.x += ember.vx
		ember.y += ember.vy
		ember.vx += (random() - 0.5) * 0.3
		ember.life -= 1
	}
	fire.embers = fire.embers.filter((e) => e.life > 0 && e.y >= 0 && e.x >= 0 && e.x < width)
	if (width > 0 && random() < 0.6) {
		const x = Math.floor(random() * width)
		if (fuel(x) > 0.5) {
			fire.embers.push({ x, y: height * 0.6, vx: 0, vy: -0.5 - random() * 0.5, life: 8 + random() * 10 })
		}
	}
}

/** Draw the fire into RGBA pixels, one pixel per cell. */
export function paintFire(fire: Fire, pixels: Uint8ClampedArray): void {
	for (let i = 0; i < fire.heat.length; i++) pixels.set(colorOf(fire.heat[i]), i * 4)
	for (const ember of fire.embers) {
		pixels.set(PALETTE[ember.life > 6 ? 7 : 4], (Math.floor(ember.y) * fire.width + Math.floor(ember.x)) * 4)
	}
}
