import { useEffect, useSyncExternalStore } from "react"
import { STANDALONE } from "@/lib/standalone"

const subscribeResize = (onChange: () => void) => {
	window.addEventListener("resize", onChange)
	window.addEventListener("orientationchange", onChange)
	return () => {
		window.removeEventListener("resize", onChange)
		window.removeEventListener("orientationchange", onChange)
	}
}

const isLandscapeNow = () => window.innerWidth > window.innerHeight

/** True while the viewport is wider than tall */
export function useIsLandscape(): boolean {
	return useSyncExternalStore(subscribeResize, isLandscapeNow, () => false)
}

/**
 * While mounted, let the page draw under the notch and home indicator
 * (`viewport-fit=cover`, so `env(safe-area-inset-*)` has values), and stop the
 * page from bouncing or pulling to refresh. Restores both on unmount, so other
 * pages and the desktop layout are untouched. A single-file lesson leaves both
 * alone: in a frame, scrolling past it should move the page around it.
 */
export function usePhoneViewport() {
	useEffect(() => {
		if (STANDALONE) return
		const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
		const original = meta?.content
		if (meta && original !== undefined && !original.includes("viewport-fit")) {
			meta.content = `${original}, viewport-fit=cover`
		}
		const root = document.documentElement
		const overscroll = root.style.overscrollBehavior
		root.style.overscrollBehavior = "none"
		return () => {
			if (meta && original !== undefined) meta.content = original
			root.style.overscrollBehavior = overscroll
		}
	}, [])
}
