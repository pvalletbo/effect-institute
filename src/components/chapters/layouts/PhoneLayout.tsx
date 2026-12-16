import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react"
import { AnimatePresence } from "motion/react"
import { type CSSProperties, useCallback, useEffect, useRef } from "react"
import { loadedSectionIdAtom, type PlaybackState, pauseAtom, playAtom, playbackStateAtom } from "@/atoms/audioPlayer"
import { activeIndexAtom, lastChapterAtom, type SectionData } from "@/atoms/narration"
import { responsiveSettingsAtom } from "@/atoms/responsiveSettings"
import type { AudioController } from "@/hooks/useAudioController"
import { PhoneCaption } from "../phone/PhoneCaption"
import {
	ChapterProgress,
	type FinishedAction,
	PhoneTopBar,
	TapToStart,
	Transport,
	VisualSwitch,
} from "../phone/PhoneChrome"
import { PhoneReviewSheet } from "../phone/PhoneReviewSheet"
import { PhoneCode, PhoneDiagram, VisualLayer } from "../phone/PhoneVisuals"
import { phoneAudioUnlockedAtom, phoneCaptionsAtom } from "../phone/phoneAtoms"
import { usePhoneVisual } from "../phone/usePhoneVisual"
import { useIsLandscape, usePhoneViewport } from "../phone/useViewport"
import { reviewGuideOpenAtom, useOpenReviewGuideAtChapterEnd, useReviewGuide } from "../review/reviewGuideState"

interface PhoneLayoutProps {
	chapter: string
	chapterTitle: string
	sections: readonly SectionData[]
	activeSection: SectionData
	controller: AudioController
}

const SAFE_AREA: CSSProperties = {
	paddingTop: "env(safe-area-inset-top)",
	paddingRight: "env(safe-area-inset-right)",
	paddingBottom: "env(safe-area-inset-bottom)",
	paddingLeft: "env(safe-area-inset-left)",
}

/**
 * The chapter player on phones (see isPhoneViewport).
 *
 * Portrait shows one visual at a time, the diagram or the code, following the
 * narration (usePhoneVisual); a tap on the visual or the switch picks one by
 * hand until the narration next switches. Landscape shows both side by side.
 * A caption under the visual shows the sentence being spoken.
 */
export function PhoneLayout({ chapter, chapterTitle, sections, activeSection, controller }: PhoneLayoutProps) {
	const activeIndex = useAtomValue(activeIndexAtom)
	// A section without an audio file has nothing to play, whatever the player last reported
	const hasAudio = !!activeSection.audioFile
	const reportedState = useAtomValue(playbackStateAtom)
	const playbackState: PlaybackState = hasAudio ? reportedState : "unavailable"
	const loadedSectionId = useAtomValue(loadedSectionIdAtom)
	const play = useAtomSet(playAtom)
	const [captionsOn, setCaptionsOn] = useAtom(phoneCaptionsAtom)
	const [unlocked, setUnlocked] = useAtom(phoneAudioUnlockedAtom)
	const setLastChapter = useAtomSet(lastChapterAtom)
	const { fontSize, lineHeightPx, lineHeightRatio } = useAtomValue(responsiveSettingsAtom)
	const landscape = useIsLandscape()
	const topBarHeight = landscape ? 40 : 48
	usePhoneViewport()

	const total = sections.length
	const hasPrev = activeIndex > 0
	const hasNext = activeIndex < total - 1
	const finishedAction: FinishedAction = hasNext ? "nextSection" : controller.canGoNextChapter ? "nextChapter" : "done"

	// Playback started some other way (a keyboard's Space): no tap needed any more
	useEffect(() => {
		if (playbackState === "playing") setUnlocked(true)
	}, [playbackState, setUnlocked])

	// Previous/next keep playing: play the new section once its audio is loaded
	const playOnLoadRef = useRef<string | null>(null)
	useEffect(() => {
		if (playOnLoadRef.current !== null && playOnLoadRef.current === loadedSectionId) {
			playOnLoadRef.current = null
			play()
		}
	}, [loadedSectionId, play])

	const goTo = useCallback(
		(index: number) => {
			const target = sections[index]
			if (!target) return
			const keepPlaying = playbackState === "playing" || playbackState === "finished"
			playOnLoadRef.current = keepPlaying ? target.id : null
			controller.goToSection(index)
		},
		[sections, playbackState, controller],
	)

	const handlePlay = useCallback(() => {
		setUnlocked(true)
		controller.spaceAction()
	}, [controller, setUnlocked])

	// The first play must come straight from this tap (iOS)
	const handleStart = useCallback(() => {
		setUnlocked(true)
		if (playbackState === "finished") controller.restart()
		else if (playbackState !== "playing") controller.toggle()
	}, [controller, playbackState, setUnlocked])

	const goHome = useCallback(() => setLastChapter(chapter), [setLastChapter, chapter])

	// Review guide: a bottom sheet from the top bar, and by itself when the chapter's last section ends
	// (the last section has no "Next section" button to compete with)
	const guide = useReviewGuide(chapter)
	const [guideOpen, setGuideOpen] = useAtom(reviewGuideOpenAtom)
	useOpenReviewGuideAtChapterEnd(chapter, guide !== null)
	const pause = useAtomSet(pauseAtom)
	// Opening the guide pauses the narration, and cancels playing a section that is still loading;
	// closing it doesn't resume
	const guideWasOpenRef = useRef(guideOpen)
	useEffect(() => {
		const opened = guideOpen && !guideWasOpenRef.current
		guideWasOpenRef.current = guideOpen
		if (!opened) return
		playOnLoadRef.current = null
		if (reportedState === "playing") pause()
	}, [guideOpen, reportedState, pause])
	const toggleGuide = useCallback(() => setGuideOpen((open) => !open), [setGuideOpen])
	const closeGuide = useCallback(() => setGuideOpen(false), [setGuideOpen])
	const selectGuideSection = useCallback(
		(index: number) => {
			setGuideOpen(false)
			controller.goToSection(index)
		},
		[setGuideOpen, controller],
	)
	const toggleCaptions = useCallback(() => setCaptionsOn((on) => !on), [setCaptionsOn])

	const visualState = usePhoneVisual(activeSection)
	const { hasDiagram, hasCode, visual, auto } = visualState
	const componentFlow = activeSection.componentFlow
	const diagramLabel = componentFlow?.name === "ArchitectureDiagram" ? "Diagram" : "Demo"

	const captionMessage = playbackState === "unavailable" ? "No narration for this section yet" : undefined
	const sectionLabel = `Section ${activeIndex + 1} of ${total}`

	const diagram =
		hasDiagram && componentFlow ? (
			<PhoneDiagram section={activeSection} sectionIndex={activeIndex} componentFlow={componentFlow} />
		) : null
	const code = hasCode ? <PhoneCode section={activeSection} sectionIndex={activeIndex} /> : null

	const rootStyle = {
		...SAFE_AREA,
		height: "var(--app-height, 100dvh)",
		"--code-text-size": `${fontSize}px`,
		"--code-line-height": lineHeightRatio,
		"--code-line-height-px": `${lineHeightPx}px`,
	} as CSSProperties

	return (
		<div
			className="relative bg-black text-[var(--color-text)] flex flex-col overflow-hidden select-none [touch-action:manipulation]"
			style={rootStyle}
			data-phone-layout={landscape ? "landscape" : "portrait"}
		>
			<PhoneTopBar
				title={chapterTitle || chapter}
				subtitle={activeSection.groupTitle}
				captionsOn={captionsOn}
				onToggleCaptions={toggleCaptions}
				guideOpen={guideOpen}
				onToggleGuide={guide ? toggleGuide : undefined}
				onGoHome={goHome}
				height={topBarHeight}
			/>

			{landscape ? (
				<>
					<div className="flex-1 min-h-0 flex justify-center">
						{diagram ? <div className="relative flex-1 min-w-0 max-w-[720px]">{diagram}</div> : null}
						{diagram && code ? <div className="w-px flex-none bg-[var(--border-subtle)]" /> : null}
						{code ? <div className="relative flex-1 min-w-0 max-w-[720px]">{code}</div> : null}
					</div>
					<ChapterProgress
						sectionId={activeSection.id}
						sections={sections}
						hasAudio={hasAudio}
						activeIndex={activeIndex}
						total={total}
						showLabels={false}
						className="flex-none px-3"
					/>
					<div className="flex-none flex items-center gap-3 pl-1 pr-3" style={{ height: 60 }}>
						<Transport
							compact
							playbackState={playbackState}
							hasPrev={hasPrev}
							hasNext={hasNext}
							finishedAction={finishedAction}
							onPlay={handlePlay}
							onPrev={() => goTo(activeIndex - 1)}
							onNext={() => goTo(activeIndex + 1)}
						/>
						<div className="flex-1 min-w-0">
							{captionsOn ? (
								<PhoneCaption section={activeSection} lines={2} fontSize={13} message={captionMessage} />
							) : null}
						</div>
						<span className="flex-none text-[10px] uppercase tracking-wider text-white/45 tabular-nums">
							{activeIndex + 1} / {total}
						</span>
					</div>
				</>
			) : (
				<>
					<div className="flex-1 min-h-0 flex flex-col">
						{hasDiagram && hasCode && visual ? (
							<div className="flex-none flex justify-center pt-3 pb-1">
								<VisualSwitch visual={visual} auto={auto} diagramLabel={diagramLabel} onChoose={visualState.choose} />
							</div>
						) : null}
						{/* Tapping the visual is a touch shortcut for the switch above */}
						<div className="relative flex-1 min-h-0" onClick={visualState.toggle} data-phone-stage={visual ?? "none"}>
							{diagram ? <VisualLayer visible={visual === "diagram"}>{diagram}</VisualLayer> : null}
							{code ? <VisualLayer visible={visual === "code"}>{code}</VisualLayer> : null}
						</div>
					</div>
					{captionsOn ? (
						<PhoneCaption
							section={activeSection}
							lines={2}
							fontSize={15}
							message={captionMessage}
							className="flex-none mx-5 mt-2"
						/>
					) : null}
					<div className="flex-none px-5 pt-3 pb-4 space-y-3">
						<ChapterProgress
							sectionId={activeSection.id}
							sections={sections}
							hasAudio={hasAudio}
							activeIndex={activeIndex}
							total={total}
						/>
						<Transport
							playbackState={playbackState}
							hasPrev={hasPrev}
							hasNext={hasNext}
							finishedAction={finishedAction}
							onPlay={handlePlay}
							onPrev={() => goTo(activeIndex - 1)}
							onNext={() => goTo(activeIndex + 1)}
						/>
					</div>
				</>
			)}

			<AnimatePresence>
				{guide && guideOpen ? (
					<PhoneReviewSheet
						key="review-guide"
						guide={guide}
						sections={sections}
						activeSection={activeSection}
						onSelectSection={selectGuideSection}
						onClose={closeGuide}
					/>
				) : null}
			</AnimatePresence>

			<AnimatePresence>
				{!unlocked && playbackState !== "playing" ? (
					<TapToStart
						title={chapterTitle || chapter}
						sectionLabel={sectionLabel}
						top={`calc(env(safe-area-inset-top) + ${topBarHeight}px)`}
						onStart={handleStart}
					/>
				) : null}
			</AnimatePresence>
		</div>
	)
}
