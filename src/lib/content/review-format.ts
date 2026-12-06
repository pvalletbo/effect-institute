/**
 * Display helpers for review guide files. Browser-safe: the player imports these.
 *
 * @module
 */

/**
 * A path split into its directory (with a trailing `/`) and file name. With `keepDirs`, deeper
 * directories keep only their last `keepDirs` segments behind `…/`, so files with the same name stay
 * distinguishable: `crates/cli/src/ssh/export.rs` → `…/src/ssh/` + `export.rs`.
 */
export function splitPath(path: string, keepDirs = Number.POSITIVE_INFINITY): { dir: string; name: string } {
	const slash = path.lastIndexOf("/")
	if (slash < 0) return { dir: "", name: path }
	const dirs = path.slice(0, slash).split("/")
	const kept = dirs.length > keepDirs ? ["…", ...dirs.slice(-keepDirs)] : dirs
	return { dir: `${kept.join("/")}/`, name: path.slice(slash + 1) }
}

/** `12` for one line, `12–40` for a range. */
export function formatLines([start, end]: readonly [number, number]): string {
	return start === end ? `${start}` : `${start}–${end}`
}

/** Spoken-length description of a line range, for titles and screen readers. */
export function describeLines([start, end]: readonly [number, number], side?: "old"): string {
	const lines = start === end ? `line ${start}` : `lines ${start} to ${end}`
	return side === "old" ? `${lines} of the old code` : lines
}
