"use client"

import React from "react"
import type { CodeSlideshow } from "@/lib/animated-code/slideshow"
import { type CodeFit, fitFontSize, type LineExtent, type LineWidth, lineExtents } from "../fit"

/** Two font sizes to measure at: their difference gives each line's width per px of font size */
const PROBE_SIZES = [50, 100] as const

/** Room left unused at the right edge, against rounding in the browser's layout */
const SAFETY_PX = 1

/**
 * Measure how each line's width depends on the font size, by laying its text out in `host` (the
 * code block, so it inherits the same font, features and letter spacing) at two sizes.
 */
function measureLineWidths(host: HTMLElement, extents: readonly LineExtent[]): LineWidth[] {
	if (extents.length === 0) return []

	const probe = document.createElement("div")
	probe.setAttribute("aria-hidden", "true")
	probe.style.cssText =
		"position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;white-space:pre;line-height:1;contain:layout style"
	const rows = PROBE_SIZES.map((size) => {
		const group = document.createElement("div")
		group.style.fontSize = `${size}px`
		const spans = extents.map((extent) => {
			const span = document.createElement("span")
			span.style.cssText = "display:block;width:max-content"
			span.textContent = extent.text
			group.appendChild(span)
			return span
		})
		probe.appendChild(group)
		return spans
	})
	host.appendChild(probe)

	// Rects include CSS transforms on the way up; divide out any scale to get layout px
	const scale = host.offsetWidth > 0 ? host.getBoundingClientRect().width / host.offsetWidth : 1
	const widths = rows.map((spans) => spans.map((span) => span.getBoundingClientRect().width / (scale || 1)))
	probe.remove()

	const [small, large] = PROBE_SIZES
	return extents.map((extent, i) => {
		const perPx = (widths[1][i] - widths[0][i]) / (large - small)
		return { perPx, fixedPx: widths[0][i] - perPx * small + extent.extraPx }
	})
}

/** Width of an element's content box in layout px (unaffected by transforms) */
function contentWidth(el: HTMLElement): number {
	return parseFloat(window.getComputedStyle(el).width) || 0
}

/**
 * The font size at which every line of `data`, in every frame, fits the width of `el`, between
 * `min` and `max`. Follows the element's width as it resizes, and measures again once web fonts
 * finish loading. Until it has measured (and during SSR) the size is `max`.
 */
export function useCodeFit(
	el: HTMLElement | null,
	data: CodeSlideshow,
	{ min, max }: { readonly min: number; readonly max: number },
): CodeFit {
	const extents = React.useMemo(() => lineExtents(data), [data])
	const [lines, setLines] = React.useState<readonly LineWidth[]>([])
	const [width, setWidth] = React.useState(0)
	const [fontsLoaded, setFontsLoaded] = React.useState(0)

	// Layout effects, so the first paint already has the fitted size
	React.useLayoutEffect(() => {
		if (!el) return
		setLines(measureLineWidths(el, extents))
	}, [el, extents, fontsLoaded])

	React.useLayoutEffect(() => {
		if (!el) return
		// A block hidden with display: none measures 0 wide; it keeps its last size until it shows again
		const update = (next: number) => {
			if (next > 0) setWidth(next)
		}
		update(contentWidth(el))
		if (typeof ResizeObserver === "undefined") return
		const observer = new ResizeObserver(([entry]) => update(entry.contentRect.width))
		observer.observe(el)
		return () => observer.disconnect()
	}, [el])

	React.useEffect(() => {
		const fonts = typeof document === "undefined" ? undefined : document.fonts
		if (!fonts) return
		let cancelled = false
		const remeasure = () => {
			if (!cancelled) setFontsLoaded((n) => n + 1)
		}
		// Text measured in a fallback font has the wrong width
		if (fonts.status !== "loaded") fonts.ready.then(remeasure, () => {})
		fonts.addEventListener("loadingdone", remeasure)
		return () => {
			cancelled = true
			fonts.removeEventListener("loadingdone", remeasure)
		}
	}, [])

	return React.useMemo(() => fitFontSize({ width: width - SAFETY_PX, lines, min, max }), [width, lines, min, max])
}
