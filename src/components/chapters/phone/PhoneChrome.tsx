import { useAtomValue } from "@effect/atom-react"
import {
	ArrowCounterClockwiseIcon,
	ArrowRightIcon,
	CheckIcon,
	ClosedCaptioningIcon,
	CodeIcon,
	GitDiffIcon,
	HouseIcon,
	PauseIcon,
	PlayIcon,
	SkipBackIcon,
	SkipForwardIcon,
	TreeStructureIcon,
} from "@phosphor-icons/react"
import { Link } from "@tanstack/react-router"
import { Atom, AsyncResult as Result } from "effect/reactivity"
import { motion } from "motion/react"
import { type ReactNode, useMemo } from "react"
import { audioStateAtom, type PlaybackState } from "@/atoms/audioPlayer"
import { completedSectionsAtom } from "@/atoms/narration"
import { useClickSound } from "@/hooks/useClickSound"
import { STANDALONE } from "@/lib/standalone"
import { cn } from "@/lib/utils"
import { LessonSubject } from "@/standalone/LessonSubject"
import { lessonTime } from "../progress/lessonTime"
import type { PhoneVisual } from "./visualSchedule"

interface TimedSection {
	readonly audioFile?: string | undefined
	readonly wordTimings: readonly { readonly end: number }[]
}

/** Square touch target: at least 44 px, Apple's minimum */
const TOUCH = 48

const touchButton =
	"flex items-center justify-center shrink-0 text-white/70 active:text-white active:bg-white/10 disabled:text-white/20 disabled:active:bg-transparent select-none [touch-action:manipulation] [-webkit-tap-highlight-color:transparent]"

// =============================================================================
// Top bar
// =============================================================================

export function PhoneTopBar({
	title,
	subtitle,
	captionsOn,
	onToggleCaptions,
	guideOpen,
	onToggleGuide,
	onGoHome,
	height = TOUCH,
}: {
	title: string
	subtitle?: string | undefined
	captionsOn: boolean
	onToggleCaptions: () => void
	guideOpen: boolean
	/** Shows the review guide button; leave out when the chapter has no guide */
	onToggleGuide?: (() => void) | undefined
	onGoHome: () => void
	height?: number
}) {
	const playClick = useClickSound()
	return (
		<header className="flex-none flex items-center border-b border-[var(--border-subtle)] bg-black" style={{ height }}>
			<Link
				to="/"
				onClick={() => {
					playClick()
					onGoHome()
				}}
				aria-label="All chapters"
				className={touchButton}
				style={{ width: TOUCH, height }}
			>
				<HouseIcon size={18} weight="fill" />
			</Link>
			<div className={cn("flex-1 min-w-0 leading-tight", STANDALONE ? "px-4" : "px-1")}>
				<h1 className="truncate text-[11px] font-bold uppercase tracking-wider text-white/80">{title}</h1>
				{subtitle ? (
					<p className="truncate text-[10px] uppercase tracking-wider text-white/40" data-phone-group>
						{subtitle}
					</p>
				) : null}
			</div>
			{onToggleGuide ? (
				<button
					type="button"
					onClick={() => {
						playClick()
						onToggleGuide()
					}}
					aria-label={guideOpen ? "Hide review guide" : "Show review guide"}
					aria-pressed={guideOpen}
					className={cn(touchButton, guideOpen ? "text-white" : "text-white/70")}
					style={{ width: TOUCH, height }}
					data-phone-guide-toggle
				>
					<GitDiffIcon size={20} weight="bold" />
				</button>
			) : null}
			<button
				type="button"
				onClick={() => {
					playClick()
					onToggleCaptions()
				}}
				aria-label={captionsOn ? "Hide captions" : "Show captions"}
				aria-pressed={captionsOn}
				className={cn(touchButton, captionsOn ? "text-white/85" : "text-white/30")}
				style={{ width: TOUCH, height }}
				data-phone-captions-toggle
			>
				<ClosedCaptioningIcon size={22} weight={captionsOn ? "fill" : "regular"} />
			</button>
		</header>
	)
}

// =============================================================================
// Diagram / code switch
// =============================================================================

export function VisualSwitch({
	visual,
	auto,
	diagramLabel,
	onChoose,
}: {
	visual: PhoneVisual
	auto: PhoneVisual | null
	diagramLabel: string
	onChoose: (visual: PhoneVisual) => void
}) {
	const playClick = useClickSound()
	const options: { id: PhoneVisual; label: string; icon: ReactNode }[] = [
		{ id: "diagram", label: diagramLabel, icon: <TreeStructureIcon size={14} weight="bold" /> },
		{ id: "code", label: "Code", icon: <CodeIcon size={14} weight="bold" /> },
	]
	return (
		<div className="flex border border-[var(--border-active)] bg-black" role="tablist" aria-label="Visual">
			{options.map((option) => {
				const selected = option.id === visual
				// The narration is animating the visual that isn't showing
				const pending = !selected && option.id === auto
				return (
					<button
						key={option.id}
						type="button"
						role="tab"
						aria-selected={selected}
						onClick={(event) => {
							event.stopPropagation()
							playClick()
							onChoose(option.id)
						}}
						className={cn(
							touchButton,
							"relative gap-1.5 px-3 h-9 text-[10px] font-bold uppercase tracking-wider",
							selected ? "bg-white/12 text-white" : "text-white/45",
						)}
						data-phone-switch={option.id}
					>
						{option.icon}
						<span>{option.label}</span>
						{pending ? (
							<motion.span
								className="absolute top-1 right-1 size-1.5 rounded-full bg-yellow-200"
								animate={{ opacity: [1, 0.3, 1] }}
								transition={{ duration: 1.2, repeat: Number.POSITIVE_INFINITY }}
							/>
						) : null}
					</button>
				)
			})}
		</div>
	)
}

// =============================================================================
// Progress
// =============================================================================

interface SectionClock {
	currentTime: number
	duration: number
}

const NO_CLOCK: SectionClock = { currentTime: 0, duration: 0 }

/** The active section's audio clock, rounded to tenths of a second */
export function useSectionClock(sectionId: string): SectionClock {
	const clockAtom = useMemo(
		() =>
			Atom.readable((get): SectionClock => {
				const result = get(audioStateAtom)
				if (!Result.isSuccess(result) || result.value.loadedSectionId !== sectionId) return NO_CLOCK
				const { currentTime, duration } = result.value
				return { currentTime: Math.round(currentTime * 10) / 10, duration: Math.round(duration * 10) / 10 }
			}).pipe(Atom.withEquality<SectionClock>((a, b) => a.currentTime === b.currentTime && a.duration === b.duration)),
		[sectionId],
	)
	return useAtomValue(clockAtom)
}

export const formatTime = (seconds: number) => {
	const s = Math.max(0, Math.floor(seconds))
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

/**
 * One segment per section: completed ones lit, the current one filling as it plays. Given the
 * sections, it is the lesson's timeline: each segment as long as its section, and the time is the
 * whole lesson's. Given `onSelectSection`, a segment is a button to that section.
 */
export function ChapterProgress({
	sectionId,
	hasAudio,
	activeIndex,
	total,
	sections,
	onSelectSection,
	showLabels = true,
	className,
}: {
	sectionId: string
	hasAudio: boolean
	activeIndex: number
	total: number
	sections?: readonly TimedSection[] | undefined
	onSelectSection?: ((index: number) => void) | undefined
	showLabels?: boolean
	className?: string
}) {
	const completed = useAtomValue(completedSectionsAtom)
	const sectionClock = useSectionClock(sectionId)
	const clock = hasAudio ? sectionClock : NO_CLOCK
	const fraction = clock.duration > 0 ? Math.min(1, clock.currentTime / clock.duration) : 0
	const lesson = sections ? lessonTime(sections, activeIndex, clock) : null
	// Sections without narration (or a lesson with none yet) still get a sliver, or equal shares
	const weights = lesson && lesson.total > 0 ? lesson.lengths.map((length) => Math.max(length, 1)) : null

	return (
		<div className={className} data-phone-progress>
			<div
				className={cn("flex gap-[3px] items-center", onSelectSection ? "h-[15px]" : "h-[3px]")}
				role="progressbar"
				aria-label="Chapter progress"
				aria-valuemin={0}
				aria-valuemax={total}
				aria-valuenow={activeIndex + fraction}
			>
				{Array.from({ length: total }, (_, index) => {
					const current = index === activeIndex
					// On the lesson's timeline everything before the playhead is played; otherwise finished sections are lit
					const filled = lesson ? (index < activeIndex ? "played" : null) : completed.has(index) ? "done" : null
					return (
						<ProgressSegment
							key={index}
							label={`Section ${index + 1} of ${total}`}
							weight={weights?.[index]}
							onSelect={onSelectSection && (() => onSelectSection(index))}
						>
							<div
								className={cn(
									"relative h-[3px] w-full overflow-hidden",
									current ? "bg-white/25" : "bg-white/12",
									onSelectSection && "group-hover:bg-white/35",
								)}
							>
								{filled ? (
									<div
										className={cn(
											"absolute inset-0",
											filled === "played" ? "bg-white/70" : "bg-[var(--color-success-mid)]",
										)}
									/>
								) : null}
								{current ? (
									<div
										className="absolute inset-0 bg-white origin-left"
										style={{ transform: `scaleX(${fraction})` }}
										data-phone-progress-fill={fraction.toFixed(3)}
									/>
								) : null}
							</div>
						</ProgressSegment>
					)
				})}
			</div>
			{showLabels ? (
				<div className="flex items-center justify-between mt-1.5 text-[10px] uppercase tracking-wider text-white/45 tabular-nums">
					<span data-phone-section-label>
						Section {activeIndex + 1} of {total}
					</span>
					<span data-phone-time>
						{lesson
							? `${formatTime(lesson.elapsed)} / ${formatTime(lesson.total)}`
							: `${formatTime(clock.currentTime)} / ${formatTime(clock.duration)}`}
					</span>
				</div>
			) : null}
		</div>
	)
}

/** One section's share of the progress bar: a button to the section when it can be selected */
function ProgressSegment({
	label,
	weight,
	onSelect,
	children,
}: {
	label: string
	/** Its length relative to the others (default: equal shares) */
	weight: number | undefined
	onSelect: (() => void) | undefined
	children: ReactNode
}) {
	const style = weight === undefined ? undefined : { flexGrow: weight, flexBasis: 0 }
	return onSelect ? (
		<button
			type="button"
			className="group flex-1 min-w-0 h-full flex items-center"
			style={style}
			onClick={onSelect}
			aria-label={label}
		>
			{children}
		</button>
	) : (
		<div className="flex-1 min-w-0" style={style}>
			{children}
		</div>
	)
}

// =============================================================================
// Transport
// =============================================================================

export type FinishedAction = "nextSection" | "nextChapter" | "done"

export function Transport({
	playbackState,
	hasPrev,
	hasNext,
	finishedAction,
	onPlay,
	onPrev,
	onNext,
	compact = false,
}: {
	playbackState: PlaybackState
	hasPrev: boolean
	hasNext: boolean
	finishedAction: FinishedAction
	onPlay: () => void
	onPrev: () => void
	onNext: () => void
	compact?: boolean
}) {
	const playClick = useClickSound()
	const playing = playbackState === "playing"
	const finished = playbackState === "finished"
	const unavailable = playbackState === "unavailable"

	const mainIcon = playing ? (
		<PauseIcon size={compact ? 22 : 30} weight="fill" />
	) : finished ? (
		finishedAction === "nextSection" ? (
			<SkipForwardIcon size={compact ? 22 : 28} weight="fill" />
		) : finishedAction === "nextChapter" ? (
			<ArrowRightIcon size={compact ? 22 : 28} weight="bold" />
		) : STANDALONE ? (
			<ArrowCounterClockwiseIcon size={compact ? 22 : 28} weight="bold" />
		) : (
			<CheckIcon size={compact ? 22 : 28} weight="bold" />
		)
	) : (
		<PlayIcon size={compact ? 22 : 30} weight="fill" className="translate-x-[2px]" />
	)

	const mainLabel = playing
		? "Pause"
		: finished
			? finishedAction === "nextSection"
				? "Next section"
				: finishedAction === "nextChapter"
					? "Next chapter"
					: STANDALONE
						? "Watch again"
						: "Back to chapters"
			: "Play"

	const main = compact ? 52 : 68
	const side = compact ? TOUCH : 56

	return (
		<div className={cn("flex items-center justify-center", compact ? "gap-1" : "gap-8")}>
			<button
				type="button"
				onClick={() => {
					playClick()
					onPrev()
				}}
				disabled={!hasPrev}
				aria-label="Previous section"
				className={touchButton}
				style={{ width: side, height: side }}
				data-phone-prev
			>
				<SkipBackIcon size={compact ? 20 : 24} weight="fill" />
			</button>
			<button
				type="button"
				onClick={onPlay}
				disabled={unavailable}
				aria-label={mainLabel}
				className={cn(
					touchButton,
					"rounded-full bg-[var(--color-text)] text-black active:bg-white active:text-black disabled:bg-white/15",
				)}
				style={{ width: main, height: main }}
				data-phone-play={playbackState}
			>
				{mainIcon}
			</button>
			<button
				type="button"
				onClick={() => {
					playClick()
					onNext()
				}}
				disabled={!hasNext}
				aria-label="Next section"
				className={touchButton}
				style={{ width: side, height: side }}
				data-phone-next
			>
				<SkipForwardIcon size={compact ? 20 : 24} weight="fill" />
			</button>
		</div>
	)
}

// =============================================================================
// Tap to start
// =============================================================================

/**
 * iOS plays audio only from a user gesture, so the first play comes from this
 * tap. Afterwards the player may start audio on its own (next section).
 */
export function TapToStart({
	title,
	sectionLabel,
	hint = "Tap to start · sound on",
	top,
	onStart,
}: {
	title: string
	sectionLabel: string
	hint?: string
	/** Where the overlay starts, so the top bar (home, captions) stays usable */
	top: string
	onStart: () => void
}) {
	return (
		<motion.button
			type="button"
			onClick={onStart}
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			exit={{ opacity: 0, transition: { duration: 0.2 } }}
			style={{ top }}
			className={cn(
				"absolute inset-x-0 bottom-0 z-50 flex flex-col items-center justify-center gap-6 px-8 text-center backdrop-blur-sm [touch-action:manipulation] [-webkit-tap-highlight-color:transparent]",
				// A frame is short, so the player's own text would sit right behind this one
				STANDALONE ? "bg-black/95" : "bg-black/80",
			)}
			aria-label={`Start ${title}`}
			data-phone-tap-to-start
		>
			<div className="space-y-2">
				<p className="text-[10px] uppercase tracking-[0.2em] text-white/45">{sectionLabel}</p>
				<p className="text-base font-bold uppercase tracking-wider text-white/90 text-balance">{title}</p>
				{STANDALONE ? <LessonSubject className="block text-xs text-white/60" /> : null}
			</div>
			<span className="flex items-center justify-center size-20 rounded-full bg-[var(--color-text)] text-black">
				<PlayIcon size={34} weight="fill" className="translate-x-[2px]" />
			</span>
			<p className="text-xs text-white/50">{hint}</p>
		</motion.button>
	)
}
