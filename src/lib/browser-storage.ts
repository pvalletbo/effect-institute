/**
 * The page's `localStorage`, or `null` where there is none: on the server, and in a sandboxed frame or with
 * site data blocked, where merely reading `window.localStorage` throws.
 */
export function browserStorage(): Storage | null {
	try {
		return typeof window === "undefined" ? null : window.localStorage
	} catch {
		return null
	}
}
