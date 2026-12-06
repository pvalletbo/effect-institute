import { useAtom, useAtomValue } from "@effect/atom-react"
import { AnimatePresence } from "motion/react"
import { useCallback, useEffect } from "react"
import { outlineModeAtom } from "@/atoms/outline"
import { useClickSound } from "@/hooks/useClickSound"
import type { ReviewGuideSection } from "./ReviewGuideList"
import { ReviewGuidePanel } from "./ReviewGuidePanel"
import { reviewGuideOpenAtom, useOpenReviewGuideAtChapterEnd, useReviewGuide } from "./reviewGuideState"

interface DesktopReviewGuideProps {
	chapter: string
	sections: readonly ReviewGuideSection[]
	activeSectionId?: string | undefined
	onSelectSection: (index: number) => void
}

/**
 * The review guide panel for the desktop narration column: shown from the title bar button, the
 * end-of-chapter prompt, or automatically when the last section finishes. Closes when the outline opens.
 */
export function DesktopReviewGuide({ chapter, sections, activeSectionId, onSelectSection }: DesktopReviewGuideProps) {
	const guide = useReviewGuide(chapter)
	const [open, setOpen] = useAtom(reviewGuideOpenAtom)
	const outlineMode = useAtomValue(outlineModeAtom)
	const playClick = useClickSound()
	useOpenReviewGuideAtChapterEnd(chapter, guide !== null)

	useEffect(() => {
		if (outlineMode) setOpen(false)
	}, [outlineMode, setOpen])

	const close = useCallback(() => setOpen(false), [setOpen])
	const selectSection = useCallback(
		(index: number) => {
			playClick()
			onSelectSection(index)
		},
		[onSelectSection, playClick],
	)

	return (
		<AnimatePresence>
			{guide && open && (
				<ReviewGuidePanel
					guide={guide}
					sections={sections}
					activeSectionId={activeSectionId}
					onSelectSection={selectSection}
					onClose={close}
				/>
			)}
		</AnimatePresence>
	)
}
