import { createHash } from "node:crypto"
import example from "@content/example/index.ts"
import threadsToTokio from "@content/threads-to-tokio/index.ts"
import { describe, expect, it } from "vitest"
import { compileSlideshow } from "@/lib/animated-code/animation"
import { expandFrame, type Frame } from "@/lib/animated-code/slideshow"
import { compileSectionsWithGroups } from "./compile"

/**
 * Every lesson's code animation and diagram, frame by frame, exactly as the player receives them.
 * Add your chapters to `render` below so a change to the animation engine can't silently alter them.
 * Update a hash only for an intended visual change, and say which lesson and step changed.
 */
const expected: Record<string, string> = {
	"example/kotlin-timeout": "d6e9574a3f00595e",
	"example/rust-error-handling": "0739e3b22b51a1ba",
	"threads-to-tokio/async-handler": "8a42d7d8ee815813",
	"threads-to-tokio/blocked-threads": "fd51311e51a9c67e",
	"threads-to-tokio/blocking-work": "f096569d93208d2a",
	"threads-to-tokio/spawning-tasks": "8b373269e5cdf80e",
	"threads-to-tokio/thread-per-connection": "d7828a7a171ab0d2",
}

/** The render frame with overlays resolved to line IDs, so the comparison survives wire-format changes. */
function normalize(frame: Frame) {
	const lineId = (index: number) => frame.lines[index]?.lineId ?? `#${index}`
	const byLineId = (ranges: Record<number, unknown>) =>
		Object.fromEntries(
			Object.entries(ranges)
				.map(([index, value]) => [lineId(Number(index)), value] as const)
				.sort(([a], [b]) => a.localeCompare(b)),
		)
	const overlay = ({ lineIndex, ...rest }: { lineIndex: number }) => ({ lineId: lineId(lineIndex), ...rest })
	return {
		...frame,
		marks: frame.marks.map(overlay),
		glows: frame.glows.map(overlay),
		squiggles: frame.squiggles.map(overlay),
		brightRanges: frame.brightRanges.map(overlay),
		bursts: frame.bursts.map(overlay),
		cursor: frame.cursor && overlay(frame.cursor),
		spotlight: frame.spotlight && { ...frame.spotlight, ranges: byLineId(frame.spotlight.ranges) },
		status: frame.status && { ...frame.status, ranges: byLineId(frame.status.ranges) },
	}
}

/** JSON with sorted keys, so property order never changes a hash. */
const canonical = (value: unknown): string =>
	JSON.stringify(value, (_key, v: unknown) =>
		v && typeof v === "object" && !Array.isArray(v)
			? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
			: v,
	)

const render = async () => {
	const hashes: Record<string, string> = {}
	for (const chapter of [example, threadsToTokio]) {
		for (const section of compileSectionsWithGroups(chapter, { includeDrafts: true })) {
			const slideshowData = section.animation && (await compileSlideshow(section.animation, section.animation.language))
			const steps = section.animation?.steps
			const frames = slideshowData?.frames.map((state) => normalize(expandFrame(state, slideshowData.template)))
			const component = section.componentFlow
			const digest = createHash("sha256").update(canonical({ frames, steps, component })).digest("hex")
			hashes[`${chapter.id}/${section.id}`] = digest.slice(0, 16)
		}
	}
	return hashes
}

describe("lesson code animations", () => {
	it("render every frame exactly as before", async () => {
		expect(await render()).toEqual(expected)
	}, 60_000)
})
