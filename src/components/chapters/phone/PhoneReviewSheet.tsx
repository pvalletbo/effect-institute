import { XIcon } from "@phosphor-icons/react"
import { motion, type PanInfo, useDragControls } from "motion/react"
import { type PointerEvent, useEffect } from "react"
import type { SectionData } from "@/atoms/narration"
import { ReviewGuideList } from "@/components/chapters/review/ReviewGuideList"
import { SectionFiles } from "@/components/chapters/review/SectionFiles"
import { useClickSound } from "@/hooks/useClickSound"
import type { ReviewGuide } from "@/lib/tooling/types"

interface PhoneReviewSheetProps {
	guide: ReviewGuide
	sections: readonly SectionData[]
	activeSection: SectionData | undefined
	/** Go to a section; the sheet closes first */
	onSelectSection: (index: number) => void
	onClose: () => void
}

/** A swipe down past this distance (px) or speed (px/s) closes the sheet */
const CLOSE_DISTANCE = 96
const CLOSE_VELOCITY = 500

const sheetTransition = { type: "spring", visualDuration: 0.3, bounce: 0 } as const

/**
 * The review guide as a bottom sheet on phones: the current section's files, then the chapter's
 * files in suggested reading order. Closes with the X, a tap on the backdrop, a swipe down on its
 * header, or Escape. File links open in a new tab.
 */
export function PhoneReviewSheet({ guide, sections, activeSection, onSelectSection, onClose }: PhoneReviewSheetProps) {
	const playClick = useClickSound()
	const dragControls = useDragControls()
	const sectionFiles = activeSection?.files ?? []
	const activeIndex = activeSection ? sections.indexOf(activeSection) : -1

	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") onClose()
		}
		window.addEventListener("keydown", handleKeyDown)
		return () => window.removeEventListener("keydown", handleKeyDown)
	}, [onClose])

	const close = () => {
		playClick()
		onClose()
	}

	const handleDragEnd = (_event: unknown, info: PanInfo) => {
		if (info.offset.y > CLOSE_DISTANCE || info.velocity.y > CLOSE_VELOCITY) onClose()
	}

	// Only the header drags, so the list scrolls normally
	const startDrag = (event: PointerEvent) => dragControls.start(event)

	return (
		<>
			<motion.div
				aria-hidden
				className="absolute inset-0 z-[60] bg-black/70"
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				exit={{ opacity: 0 }}
				transition={{ duration: 0.2 }}
				onClick={close}
				data-phone-sheet-backdrop
			/>
			<motion.section
				role="dialog"
				aria-modal="true"
				aria-label="Review guide"
				className="absolute inset-x-0 bottom-0 z-[61] mx-auto flex w-full max-w-[640px] flex-col border-t border-x border-[var(--border-active)] bg-black"
				style={{
					maxHeight: "min(85%, calc(100% - env(safe-area-inset-top) - 56px))",
					paddingLeft: "env(safe-area-inset-left)",
					paddingRight: "env(safe-area-inset-right)",
				}}
				initial={{ y: "100%" }}
				animate={{ y: 0 }}
				exit={{ y: "100%" }}
				transition={sheetTransition}
				drag="y"
				dragListener={false}
				dragControls={dragControls}
				dragConstraints={{ top: 0, bottom: 0 }}
				dragElastic={{ top: 0, bottom: 0.7 }}
				onDragEnd={handleDragEnd}
				data-phone-review-sheet
			>
				<header
					className="flex-none touch-none select-none border-b border-[var(--border-subtle)]"
					onPointerDown={startDrag}
				>
					<div className="flex justify-center pt-2" aria-hidden>
						<span className="h-1 w-10 rounded-full bg-white/20" />
					</div>
					<div className="flex items-center justify-between pl-4">
						<h2 className="text-[11px] font-bold uppercase tracking-wider text-white/85">Review guide</h2>
						<button
							type="button"
							onClick={close}
							onPointerDown={(event) => event.stopPropagation()}
							aria-label="Close review guide"
							className="flex size-12 items-center justify-center text-white/60 active:bg-white/10 active:text-white [touch-action:manipulation]"
							data-phone-sheet-close
						>
							<XIcon size={18} weight="bold" />
						</button>
					</div>
				</header>

				<div
					className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
					style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
				>
					{sectionFiles.length > 0 ? (
						<div className="border-b border-[var(--border-subtle)] px-4 pt-4 pb-3" data-phone-sheet-section>
							<h3 className="flex items-baseline gap-2 text-[10px] uppercase tracking-[0.18em] text-white/45">
								<span>This section</span>
								{activeIndex >= 0 ? <span className="tabular-nums text-white/30">§{activeIndex + 1}</span> : null}
							</h3>
							{/* The heading above replaces the list's own "Files" label; rows are taller than on desktop, for fingers */}
							<SectionFiles
								files={sectionFiles}
								keepDirs={2}
								className="mt-1 border-t-0 pt-0 text-[14px] [&>div:first-child]:hidden [&_li>*]:py-[0.45em]"
							/>
						</div>
					) : null}
					<ReviewGuideList
						guide={guide}
						sections={sections}
						activeSectionId={activeSection?.id}
						onSelectSection={onSelectSection}
						compact
						className="[&_li]:py-3"
					/>
				</div>
			</motion.section>
		</>
	)
}
