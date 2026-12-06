"use client"

import React from "react"
import type { FrameLine } from "@/lib/animated-code/slideshow"
import {
	BURN_COOL_MS,
	BURN_FADE_DELAY_MS,
	BURN_FADE_MS,
	BURN_HOLD_MS,
	BURN_SPREAD_MS,
	BURN_TICK_MS,
	BURN_TOTAL_MS,
} from "../constants"
import { createFire, paintFire, stepFire } from "./fire"
import { LineParts } from "./LineParts"

/** Unlit columns on each side for flames to lean into, and lit ones that taper toward them */
const EDGE = 3

interface LineBurnProps {
	/** The line as it last looked */
	line: FrameLine
	/** Where it last was, from the top of the block */
	y: number
	lineHeight: number
	/** When the fire started (`performance.now()`), so a new line height resizes it without starting over */
	startedAt: number
	onDone: () => void
}

/**
 * A line burning away: a copy of its text that fades behind a fire front moving left to right, under
 * pixel-art flames. The real line is already hidden (see CodeLine), so nothing here affects layout.
 */
export const LineBurn = React.memo(function LineBurn({ line, y, lineHeight, startedAt, onDone }: LineBurnProps) {
	const textRef = React.useRef<HTMLDivElement | null>(null)
	const canvasRef = React.useRef<HTMLCanvasElement | null>(null)
	const onDoneRef = React.useRef(onDone)
	onDoneRef.current = onDone

	React.useLayoutEffect(() => {
		const text = textRef.current
		const canvas = canvasRef.current
		if (!text || !canvas) return

		// Only the code burns, not its indentation
		const indent = line.text.length - line.text.trimStart().length
		const left = line.text.length > 0 ? (text.offsetWidth * indent) / line.text.length : 0
		const width = text.offsetWidth - left

		const cell = Math.max(2, Math.round(lineHeight / 7))
		const columns = Math.max(1, Math.ceil(width / cell))
		const fire = createFire(columns + 2 * EDGE, Math.max(2, Math.round((lineHeight * 2.4) / cell)))
		canvas.width = fire.width
		canvas.height = fire.height
		canvas.style.width = `${fire.width * cell}px`
		canvas.style.height = `${fire.height * cell}px`
		canvas.style.left = `${left - EDGE * cell}px`
		// The fire's base sits at the bottom of the letters
		canvas.style.top = `${lineHeight * 0.85 - fire.height * cell}px`
		const context = canvas.getContext("2d")
		const image = context?.createImageData(fire.width, fire.height)

		const fuelAt = (elapsed: number) => (column: number) => {
			const x = column - EDGE
			const age = elapsed - (x / columns) * BURN_SPREAD_MS
			if (x < 0 || x >= columns || age < 0) return 0
			const strength = age < BURN_HOLD_MS ? 1 : 1 - (age - BURN_HOLD_MS) / BURN_COOL_MS
			// Waves moving along the base make separate tongues of flame
			const tongues = 0.72 + 0.28 * Math.sin(x * 0.75 + elapsed / 110) * Math.sin(x * 0.31 - elapsed / 170)
			const edge = Math.min(1, (Math.min(x, columns - 1 - x) + 1) / EDGE)
			return strength * tongues * edge
		}

		const start = startedAt
		let ticks = 0
		let handle = 0
		const draw = () => {
			const elapsed = performance.now() - start
			if (elapsed >= BURN_TOTAL_MS) {
				onDoneRef.current()
				return
			}

			// Fully gone at `gone`, untouched at `intact`, fading in between
			const at = (ms: number) => left + ((elapsed - BURN_FADE_DELAY_MS - ms) / BURN_SPREAD_MS) * width
			const [gone, intact] = [at(BURN_FADE_MS), at(0)]
			text.style.maskImage = `linear-gradient(90deg, transparent ${gone}px, #000 ${intact}px)`

			const due = Math.floor(elapsed / BURN_TICK_MS)
			// After a pause (a background tab), catch up without replaying every tick
			if (due - ticks > 3) ticks = due - 3
			if (ticks < due) {
				for (; ticks < due; ticks++) stepFire(fire, fuelAt(elapsed))
				if (context && image) {
					paintFire(fire, image.data)
					context.putImageData(image, 0, 0)
				}
			}
			handle = requestAnimationFrame(draw)
		}
		draw()
		return () => cancelAnimationFrame(handle)
	}, [line, lineHeight, startedAt])

	return (
		<div
			aria-hidden="true"
			data-line-burn={line.lineId}
			className="absolute left-0 top-0 flex items-baseline pointer-events-none select-none"
			style={{ height: lineHeight, transform: `translateY(${y}px)`, zIndex: 20 }}
		>
			<div ref={textRef} className="flex items-baseline">
				<LineParts line={line} lineIndex={-1} renderMode="static" />
			</div>
			<canvas ref={canvasRef} className="absolute max-w-none" style={{ imageRendering: "pixelated" }} />
		</div>
	)
})
