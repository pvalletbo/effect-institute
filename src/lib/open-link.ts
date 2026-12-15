import { STANDALONE } from "./standalone"

/** Copy text from inside a click. Unlike `navigator.clipboard`, this also works in a frame without clipboard permission. */
function copyText(text: string): boolean {
	const field = document.createElement("textarea")
	field.value = text
	field.readOnly = true
	field.style.cssText = "position:fixed;top:0;opacity:0"
	const focused = document.activeElement as HTMLElement | null
	document.body.append(field)
	field.focus({ preventScroll: true })
	field.select()
	const copied = document.execCommand("copy")
	field.remove()
	focused?.focus({ preventScroll: true })
	return copied
}

/**
 * Open a URL in a new tab. Call it straight from a click.
 *
 * A single-file lesson may sit in a frame that can't open tabs, like GitHub's HTML preview. The URL is copied there
 * instead, and the caller should say so.
 */
export function openLink(url: string): "opened" | "copied" | "failed" {
	if (!STANDALONE) {
		window.open(url, "_blank", "noopener,noreferrer")
		return "opened"
	}
	// Without "noopener", a blocked tab is null and an opened one isn't
	const tab = window.open(url, "_blank")
	if (!tab) return copyText(url) ? "copied" : "failed"
	tab.opener = null
	return "opened"
}
