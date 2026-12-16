import { useAtom, useAtomValue } from "@effect/atom-react"
import {
	ArrowCounterClockwiseIcon,
	ArrowRightIcon,
	CheckIcon,
	ClosedCaptioningIcon,
	PauseIcon,
	PlayIcon,
	SkipBackIcon,
	SkipForwardIcon,
} from "@phosphor-icons/react"
import { AnimatePresence, motion } from "motion/react"
import { type CSSProperties, lazy, type ReactNode, Suspense, useCallback, useEffect, useMemo, useState } from "react"
import { type PlaybackState, playbackStateAtom } from "@/atoms/audioPlayer"
import { activeIndexAtom, type SectionData } from "@/atoms/narration"
import { outlineModeAtom } from "@/atoms/outline"
import { responsiveSettingsAtom } from "@/atoms/responsiveSettings"
import type { AudioController } from "@/hooks/useAudioController"
import { useClickSound } from "@/hooks/useClickSound"
import { STANDALONE } from "@/lib/standalone"
import { cn } from "@/lib/utils"
import { LessonSubject } from "@/standalone/LessonSubject"
import { FooterLinks } from "../../FooterLinks"
import { CompletionRingPortal } from "../../narrated/CompletionRingPortal"
import { NAV_BAR_HEIGHT } from "../constants"
import { ChapterTitleBar } from "../header/ChapterTitleBar"
import { PhoneCaption } from "../phone/PhoneCaption"
import { ChapterProgress, formatTime, TapToStart, useSectionClock } from "../phone/PhoneChrome"
import { PhoneCode, PhoneDiagram } from "../phone/PhoneVisuals"
import { phoneCaptionsAtom } from "../phone/phoneAtoms"
import { sectionHasCode } from "../phone/usePhoneVisual"
import { lessonTime } from "../progress/lessonTime"
import { DesktopReviewGuide } from "../review/DesktopReviewGuide"
import { ReviewGuideButton } from "../review/ReviewGuideButton"
import { SectionFiles } from "../review/SectionFiles"
import { longestCodeLine } from "./codeWidth"
import { GroupOutline } from "./GroupOutline"

// Dev-only recording bar. Keep both the definition and the use below as ternaries on import.meta.env.DEV:
// that is the form the bundler removes from production builds (an early return without an else is not).
const AuthoringBar = import.meta.env.DEV
	? lazy(() => import("@/authoring/client").then((m) => ({ default: m.AuthoringBar })))
	: null

interface DesktopLayoutProps {
	chapter: string
	chapterTitle: string
	sections: readonly SectionData[]
	activeSection: SectionData | undefined
	restartTrigger?: number
	controller: AudioController
}

/** Caption text size per breakpoint: the narration is read here, so it is larger than the code */
const CAPTION_SIZES = { mobile: 16, narrow: 18, medium: 20, full: 22 } as const

/** Room around the code's longest line: the code block's padding and the scrollbar gutter */
const CODE_PADDING = "4.5rem"

/** Side panels (the outline, the review guide) take this much of the player */
const PANEL_WIDTH = "w-[min(640px,50%)]"

interface GroupBoundary {
	groupId: string
	groupTitle: string
	groupDraft?: boolean
	firstIndex: number
	lastIndex: number
}

/** The chapter's groups, with the first and last section of each, for the outline */
function groupBoundariesOf(sections: readonly SectionData[]): GroupBoundary[] {
	const boundaries: GroupBoundary[] = []
	for (const [index, section] of sections.entries()) {
		if (!section.isFirstInGroup || !section.groupId || !section.groupTitle) continue
		const previous = boundaries[boundaries.length - 1]
		if (previous) previous.lastIndex = index - 1
		boundaries.push({
			groupId: section.groupId,
			groupTitle: section.groupTitle,
			...(section.groupDraft && { groupDraft: section.groupDraft }),
			firstIndex: index,
			lastIndex: sections.length - 1,
		})
	}
	return boundaries
}

/**
 * The chapter player on desktops and tablets: a stage with the section's code on the left and its
 * diagram on the right, the narration as captions under it, and the controls at the bottom.
 *
 * The code takes the width its longest line needs (at most half the stage) and the diagram the
 * rest; a section without code gives the whole stage to its diagram, and one without a diagram to
 * its code.
 */
export function DesktopLayout({
	chapter,
	chapterTitle,
	sections,
	activeSection,
	restartTrigger = 0,
	controller,
}: DesktopLayoutProps) {
	const activeIndex = useAtomValue(activeIndexAtom)
	const [outlineMode, setOutlineMode] = useAtom(outlineModeAtom)
	const playbackState = useAtomValue(playbackStateAtom)
	const [captionsOn, setCaptionsOn] = useAtom(phoneCaptionsAtom)
	const { fontSize, lineHeightPx, lineHeightRatio, breakpoint } = useAtomValue(responsiveSettingsAtom)
	const groupBoundaries = useMemo(() => groupBoundariesOf(sections), [sections])

	const [feedbackOpen, setFeedbackOpen] = useState(false)

	// A frame gets no key presses until it has been clicked, so a single-file lesson asks for a click instead of Space
	const [started, setStarted] = useState(!STANDALONE)
	useEffect(() => {
		if (playbackState === "playing") setStarted(true)
	}, [playbackState])
	const handleStart = useCallback(() => {
		setStarted(true)
		controller.toggle()
	}, [controller])

	const handleSelectGroup = useCallback(
		(firstIndex: number) => {
			setOutlineMode(false)
			controller.goToSection(firstIndex)
		},
		[controller, setOutlineMode],
	)
	const toggleCaptions = useCallback(() => setCaptionsOn((on) => !on), [setCaptionsOn])

	const rootStyle = {
		"--code-text-size": `${fontSize}px`,
		"--code-line-height": lineHeightRatio,
		"--code-line-height-px": `${lineHeightPx}px`,
	} as CSSProperties

	return (
		<div className="h-[var(--app-height,100vh)] bg-black flex justify-center" style={rootStyle}>
			<div className="flex flex-col w-full max-w-screen-2xl border-x border-[var(--border-subtle)] relative overflow-hidden">
				<div className="relative flex-none" style={{ height: NAV_BAR_HEIGHT }}>
					<ChapterTitleBar
						title={chapterTitle}
						chapterId={chapter}
						activeSectionId={activeSection?.id}
						feedbackOpen={feedbackOpen}
						onFeedbackOpenChange={setFeedbackOpen}
						feedbackSectionId={activeSection?.id ?? null}
						actions={<ReviewGuideButton chapter={chapter} />}
					/>
				</div>

				{activeSection ? (
					<>
						<Stage section={activeSection} sectionIndex={activeIndex} />
						{captionsOn ? (
							<div className="flex-none px-8 pt-4 pb-2">
								<PhoneCaption
									section={activeSection}
									lines={2}
									fontSize={CAPTION_SIZES[breakpoint]}
									message={activeSection.audioFile ? undefined : "No narration for this section yet"}
									className="mx-auto w-full max-w-[1100px]"
								/>
							</div>
						) : null}
						<Controls
							chapter={chapter}
							section={activeSection}
							sections={sections}
							activeIndex={activeIndex}
							playbackState={playbackState}
							restartTrigger={restartTrigger}
							captionsOn={captionsOn}
							onToggleCaptions={toggleCaptions}
							controller={controller}
						/>
					</>
				) : (
					<div className="flex-1" />
				)}

				{outlineMode && (
					<div className={cn("absolute left-0 top-0 bottom-0 z-30", PANEL_WIDTH)}>
						<GroupOutline groupBoundaries={groupBoundaries} sections={sections} onSelectSection={handleSelectGroup} />
					</div>
				)}

				<div
					className={cn(
						"absolute left-0 top-0 bottom-0 z-30 pointer-events-none [&>*]:pointer-events-auto",
						PANEL_WIDTH,
					)}
				>
					<DesktopReviewGuide
						chapter={chapter}
						sections={sections}
						activeSectionId={activeSection?.id}
						onSelectSection={controller.goToSection}
					/>
				</div>

				<CompletionRingPortal />

				<AnimatePresence>
					{!started && (
						<TapToStart
							title={chapterTitle}
							sectionLabel={`Section ${activeIndex + 1} of ${sections.length}`}
							hint="Click to start · sound on"
							top="0px"
							onStart={handleStart}
						/>
					)}
				</AnimatePresence>
			</div>
		</div>
	)
}

// =============================================================================
// Stage: code on the left, diagram on the right
// =============================================================================

function Stage({ section, sectionIndex }: { section: SectionData; sectionIndex: number }) {
	const componentFlow = section.componentFlow
	const hasCode = sectionHasCode(section)
	const files = section.files && section.files.length > 0 ? section.files : null

	// Under the diagram, which rarely needs the stage's full height, so the code keeps all of it
	const filesList = files ? (
		<div className="flex-none px-8 pb-3" style={{ fontSize: "var(--code-text-size)" }}>
			<SectionFiles files={files} className="mt-0" />
		</div>
	) : null

	// The code is as wide as its longest line needs, between a third and half of the stage
	const codeWidth = `min(50%, max(32%, calc(${longestCodeLine(section)}ch + ${CODE_PADDING})))`

	return (
		<div className="relative flex-1 min-h-0 flex border-b border-[var(--border-subtle)]" data-stage>
			{hasCode ? (
				<div
					className={cn(
						"relative h-full flex flex-col min-w-0",
						componentFlow ? "flex-none border-r border-[var(--border-subtle)]" : "flex-1",
					)}
					style={{
						width: componentFlow ? codeWidth : undefined,
						fontSize: "var(--code-text-size)",
						lineHeight: "var(--code-line-height)",
					}}
					data-stage-code
				>
					<div className="relative flex-1 min-h-0">
						<div className={cn("absolute inset-0", !componentFlow && "mx-auto max-w-[110ch]")}>
							<PhoneCode section={section} sectionIndex={sectionIndex} padding="px-8" />
						</div>
					</div>
					{componentFlow ? null : filesList}
				</div>
			) : null}
			{componentFlow ? (
				<div className="relative flex-1 min-w-0 h-full flex flex-col" data-stage-diagram>
					<div className="relative flex-1 min-h-0 px-6 pt-4 pb-2">
						{/* A small diagram doesn't grow past a readable size on a large screen */}
						<div className="mx-auto h-full w-full max-w-[1200px] max-h-[760px]">
							<PhoneDiagram section={section} sectionIndex={sectionIndex} componentFlow={componentFlow} />
						</div>
					</div>
					{filesList}
				</div>
			) : null}
			{!hasCode && !componentFlow ? <div className="flex-1" /> : null}
		</div>
	)
}

// =============================================================================
// Controls
// =============================================================================

const barButton =
	"flex items-center justify-center shrink-0 h-10 w-10 text-white/60 hover:text-white hover:bg-white/8 disabled:text-white/20 disabled:hover:bg-transparent"

function Controls({
	chapter,
	section,
	sections,
	activeIndex,
	playbackState,
	restartTrigger,
	captionsOn,
	onToggleCaptions,
	controller,
}: {
	chapter: string
	section: SectionData
	sections: readonly SectionData[]
	activeIndex: number
	playbackState: PlaybackState
	restartTrigger: number
	captionsOn: boolean
	onToggleCaptions: () => void
	controller: AudioController
}) {
	const playClick = useClickSound()
	const hasAudio = !!section.audioFile
	const state: PlaybackState = hasAudio ? playbackState : "unavailable"
	const total = sections.length
	const hasPrev = activeIndex > 0
	const hasNext = activeIndex < total - 1
	const sectionClock = useSectionClock(section.id)
	const lesson = lessonTime(sections, activeIndex, hasAudio ? sectionClock : { currentTime: 0, duration: 0 })
	const playing = state === "playing"
	const finished = state === "finished"

	const click = (action: () => void) => () => {
		playClick()
		action()
	}

	const finishedLabel = hasNext
		? "Next section"
		: controller.canGoNextChapter
			? "Next chapter"
			: STANDALONE
				? "Watch again"
				: "Back to chapters"
	const finishedIcon: ReactNode = hasNext ? (
		<SkipForwardIcon size={20} weight="fill" />
	) : controller.canGoNextChapter ? (
		<ArrowRightIcon size={20} weight="bold" />
	) : STANDALONE ? (
		<ArrowCounterClockwiseIcon size={20} weight="bold" />
	) : (
		<CheckIcon size={20} weight="bold" />
	)

	return (
		<div className="flex-none px-4 pb-1">
			<ChapterProgress
				sectionId={section.id}
				hasAudio={hasAudio}
				activeIndex={activeIndex}
				total={total}
				sections={sections}
				onSelectSection={(index) => {
					playClick()
					controller.goToSection(index, { play: playing || finished })
				}}
				showLabels={false}
				className="px-2"
			/>
			<div className="flex items-center gap-1 text-xs uppercase tracking-wide text-white/50" style={{ height: 52 }}>
				<motion.button
					key={restartTrigger}
					type="button"
					onClick={click(() => controller.restart())}
					aria-label="Restart section"
					className={barButton}
					initial={restartTrigger > 0 ? { color: "rgb(255,255,255)" } : false}
					animate={{ color: "rgba(255,255,255,0.6)" }}
					transition={{ duration: 0.6 }}
				>
					<ArrowCounterClockwiseIcon size={18} weight="bold" />
				</motion.button>
				<button
					type="button"
					onClick={click(() => controller.prevSection())}
					disabled={!hasPrev}
					aria-label="Previous section"
					className={barButton}
				>
					<SkipBackIcon size={18} weight="fill" />
				</button>
				<button
					type="button"
					onClick={click(() => controller.spaceAction())}
					disabled={state === "unavailable"}
					aria-label={playing ? "Pause" : finished ? finishedLabel : "Play"}
					className="flex items-center justify-center shrink-0 h-10 w-10 mx-1 rounded-full bg-[var(--color-text)] text-black hover:bg-white disabled:bg-white/15"
					data-desktop-play={state}
				>
					{playing ? (
						<PauseIcon size={20} weight="fill" />
					) : finished ? (
						finishedIcon
					) : (
						<PlayIcon size={20} weight="fill" className="translate-x-[1px]" />
					)}
				</button>
				<button
					type="button"
					onClick={click(() => controller.nextSection())}
					disabled={!hasNext}
					aria-label="Next section"
					className={barButton}
				>
					<SkipForwardIcon size={18} weight="fill" />
				</button>

				<div className="ml-3 flex min-w-0 items-baseline gap-3">
					<span className="tabular-nums text-white/70">
						{activeIndex + 1} / {total}
					</span>
					{section.groupTitle ? <span className="truncate text-white/50">{section.groupTitle}</span> : null}
				</div>

				<div className="flex-1" />

				{import.meta.env.DEV && AuthoringBar ? (
					<Suspense fallback={null}>
						<AuthoringBar chapter={chapter} sectionId={section.id} />
					</Suspense>
				) : null}
				{lesson.total > 0 ? (
					<span className="tabular-nums text-white/40 px-2" data-desktop-time>
						{formatTime(lesson.elapsed)} / {formatTime(lesson.total)}
					</span>
				) : null}
				<button
					type="button"
					onClick={click(onToggleCaptions)}
					aria-label={captionsOn ? "Hide captions" : "Show captions"}
					aria-pressed={captionsOn}
					className={barButton}
				>
					<ClosedCaptioningIcon size={20} weight={captionsOn ? "fill" : "regular"} />
				</button>
				{STANDALONE ? <LessonSubject className="min-w-0 truncate px-2 text-white/50" /> : <FooterLinks uppercase />}
			</div>
		</div>
	)
}
