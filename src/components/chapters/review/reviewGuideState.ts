/**
 * Review guide state shared by the desktop panel and any other layout (e.g. a phone sheet).
 *
 * - {@link useReviewGuide}: the chapter's guide from its manifest, or `null`
 * - {@link reviewGuideOpenAtom}: whether the guide is showing
 * - {@link useOpenReviewGuideAtChapterEnd}: opens it when the last section finishes playing
 */
import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { Effect } from "effect"
import { AsyncResult, Atom } from "effect/reactivity"
import { useEffect, useRef } from "react"
import { isFinishedAtom } from "@/atoms/audioPlayer"
import { canGoNextAtom, sectionsAtom } from "@/atoms/narration"
import { fetchChapterManifest } from "@/lib/content/delivery"
import type { ReviewGuide } from "@/lib/tooling/types"

/**
 * The chapter's review guide, read from its manifest (`null` when the chapter has none).
 * Reloads with the chapter's sections, so authoring rebuilds (HMR) show up.
 */
export const reviewGuideFamily = Atom.family((chapterId: string | null) =>
	Atom.make((get) => {
		get(sectionsAtom)
		if (!chapterId) return Effect.succeed(null)
		return Effect.tryPromise(() =>
			fetchChapterManifest(chapterId, { cache: import.meta.env.DEV ? "no-store" : "default" }),
		).pipe(Effect.map((manifest) => manifest.reviewGuide ?? null))
	}),
)

/** The chapter's review guide, or `null` while loading, on error, or when the chapter has none. */
export function useReviewGuide(chapterId: string | null | undefined): ReviewGuide | null {
	const result = useAtomValue(reviewGuideFamily(chapterId ?? null))
	return AsyncResult.isSuccess(result) ? result.value : null
}

/** Whether the review guide is showing */
export const reviewGuideOpenAtom = Atom.make(false)

/** Delay before opening the guide at the chapter's end, so the completion effects play first */
const OPEN_AT_END_DELAY_MS = 900

/**
 * Open the guide when the chapter's last section finishes playing, and close it when the chapter changes.
 * @param enabled - Whether the chapter has a guide
 */
export function useOpenReviewGuideAtChapterEnd(chapterId: string, enabled: boolean): void {
	const isFinished = useAtomValue(isFinishedAtom)
	const canGoNext = useAtomValue(canGoNextAtom)
	const setOpen = useAtomSet(reviewGuideOpenAtom)
	const atEnd = isFinished && !canGoNext
	const wasAtEnd = useRef(atEnd)

	useEffect(() => {
		const reachedEnd = atEnd && !wasAtEnd.current
		wasAtEnd.current = atEnd
		if (!enabled || !reachedEnd) return
		const timeout = setTimeout(() => setOpen(true), OPEN_AT_END_DELAY_MS)
		return () => clearTimeout(timeout)
	}, [atEnd, enabled, setOpen])

	useEffect(() => {
		if (!chapterId) return
		return () => setOpen(false)
	}, [chapterId, setOpen])
}
