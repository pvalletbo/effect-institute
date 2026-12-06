import { XIcon } from "@phosphor-icons/react"
import { motion } from "motion/react"
import { useEffect } from "react"
import type { ReviewGuide } from "@/lib/tooling/types"
import { GROUP_HEADER_HEIGHT, NAV_BAR_HEIGHT } from "../constants"
import { NavIconButton } from "../NavIconButton"
import { ReviewGuideList, type ReviewGuideSection } from "./ReviewGuideList"

interface ReviewGuidePanelProps {
	guide: ReviewGuide
	sections: readonly ReviewGuideSection[]
	activeSectionId?: string | undefined
	/** Go to a section; the panel closes first */
	onSelectSection: (index: number) => void
	onClose: () => void
}

/**
 * The review guide over the narration column, between the title bar and the playback bar,
 * like the group outline. Escape closes it; its scrolling doesn't trigger the scroll-jacking hint.
 */
export function ReviewGuidePanel({
	guide,
	sections,
	activeSectionId,
	onSelectSection,
	onClose,
}: ReviewGuidePanelProps) {
	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") onClose()
		}
		window.addEventListener("keydown", handleKeyDown)
		return () => window.removeEventListener("keydown", handleKeyDown)
	}, [onClose])

	return (
		<motion.section
			aria-label="Review guide"
			className="absolute left-0 right-0 z-30 flex flex-col bg-black"
			style={{ top: NAV_BAR_HEIGHT, bottom: NAV_BAR_HEIGHT }}
			initial={{ opacity: 0, y: -8 }}
			animate={{ opacity: 1, y: 0 }}
			exit={{ opacity: 0, y: -8 }}
			transition={{ type: "spring", visualDuration: 0.25, bounce: 0 }}
			onWheel={(event) => event.stopPropagation()}
			onClick={(event) => event.stopPropagation()}
		>
			<div
				className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] pl-8 text-sm font-medium uppercase tracking-wide text-white"
				style={{ height: GROUP_HEADER_HEIGHT }}
			>
				<h2>Review guide</h2>
				<NavIconButton aria-label="Close review guide" className="text-white/60" onClick={onClose}>
					<XIcon size={16} weight="bold" />
				</NavIconButton>
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
				<ReviewGuideList
					guide={guide}
					sections={sections}
					activeSectionId={activeSectionId}
					onSelectSection={(index) => {
						onClose()
						onSelectSection(index)
					}}
				/>
			</div>
		</motion.section>
	)
}
