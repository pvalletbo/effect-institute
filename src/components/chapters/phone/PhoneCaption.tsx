import { useAtomValue } from "@effect/atom-react"
import { Atom } from "effect/reactivity"
import { AnimatePresence, motion } from "motion/react"
import { useLayoutEffect, useMemo, useRef, useState } from "react"
import { sectionPlaybackAtom } from "@/atoms/audioPlayer"
import type { SectionData } from "@/atoms/narration"
import { useMeasure } from "@/hooks/useMeasure"
import { buildCaptionCues, cueIndexFor, splitTrailingPunctuation, wordIndexAt } from "./captions"

interface PhoneCaptionProps {
	section: SectionData
	/** Lines the caption may wrap to */
	lines: 1 | 2
	fontSize: number
	/** Shown instead of the caption, e.g. when the section has no narration */
	message?: string | undefined
	className?: string
}

const LINE_HEIGHT = 1.45

/** Audio time (seconds) before which no word counts as spoken */
const NOT_STARTED = 0.1

interface SpokenWord {
	/** Last word started (-1 before the first) */
	index: number
	/** The word is still being said */
	speaking: boolean
}

const NOTHING_SPOKEN: SpokenWord = { index: -1, speaking: false }

/** Average glyph width of the caption font, so cues fit the box */
function useCharWidth(fontSize: number) {
	const probeRef = useRef<HTMLSpanElement>(null)
	const [width, setWidth] = useState(fontSize * 0.62)
	useLayoutEffect(() => {
		const probe = probeRef.current
		if (!probe) return
		const measure = () => {
			const w = probe.getBoundingClientRect().width / 20
			if (w > 0) setWidth(w)
		}
		measure()
		// The web font may land after the first measurement
		document.fonts?.ready.then(measure).catch(() => {})
	}, [fontSize])
	const probe = (
		<span
			ref={probeRef}
			aria-hidden
			className="absolute invisible whitespace-pre pointer-events-none"
			style={{ fontSize, left: -9999, top: 0 }}
		>
			{"abcdefghij klmnopqrs"}
		</span>
	)
	return [width, probe] as const
}

/**
 * The sentence being spoken, a cue of one or two lines, with the current word
 * lit. Re-renders only when the spoken word changes.
 */
export function PhoneCaption({ section, lines, fontSize, message, className }: PhoneCaptionProps) {
	const [boxRef, { width }] = useMeasure<HTMLDivElement>()
	const [charWidth, probe] = useCharWidth(fontSize)
	const words = section.wordTimings

	// Leave room for word wrap: a line breaks before a word that doesn't fit
	const maxChars = width > 0 ? Math.floor((width / charWidth) * lines * (lines === 1 ? 0.95 : 0.85)) : 60
	const cues = useMemo(() => buildCaptionCues(words, maxChars), [words, maxChars])

	const spokenAtom = useMemo(() => {
		const playback = sectionPlaybackAtom(section.id)
		return Atom.readable((get): SpokenWord => {
			const { currentTime } = get(playback)
			// Nothing is lit before playback starts, as in the desktop transcript
			if (currentTime < NOT_STARTED) return NOTHING_SPOKEN
			const index = wordIndexAt(words, currentTime)
			return { index, speaking: index >= 0 && currentTime <= words[index].end }
		}).pipe(Atom.withEquality<SpokenWord>((a, b) => a.index === b.index && a.speaking === b.speaking))
	}, [section.id, words])
	const spoken = useAtomValue(spokenAtom)

	const cueIndex = cueIndexFor(cues, spoken.index)
	const cue = cues[cueIndex]
	const height = Math.ceil(fontSize * LINE_HEIGHT * lines)

	return (
		<div
			ref={boxRef}
			className={`relative overflow-hidden ${className ?? ""}`}
			style={{ height, fontSize, lineHeight: LINE_HEIGHT }}
			aria-live="off"
			data-phone-caption
		>
			{probe}
			<AnimatePresence initial={false} mode="popLayout">
				{message ? (
					<motion.p
						key="message"
						className="absolute inset-0 flex items-center justify-center text-center text-white/45"
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
					>
						{message}
					</motion.p>
				) : cue ? (
					<motion.p
						key={`${section.id}:${cue.first}`}
						className="absolute inset-0 flex items-center justify-center text-center"
						initial={{ opacity: 0, y: 6 }}
						animate={{ opacity: 1, y: 0 }}
						exit={{ opacity: 0, y: -6 }}
						transition={{ duration: 0.2, ease: "easeOut" }}
						data-caption-cue={cueIndex}
					>
						<span className="block w-full" style={{ textWrap: "balance" }}>
							{words.slice(cue.first, cue.last + 1).map((word, i) => {
								const index = cue.first + i
								const state =
									index === spoken.index && spoken.speaking ? "active" : index <= spoken.index ? "past" : "upcoming"
								return <CaptionWordView key={index} word={word} state={state} />
							})}
						</span>
					</motion.p>
				) : null}
			</AnimatePresence>
		</div>
	)
}

function CaptionWordView({
	word,
	state,
}: {
	word: SectionData["wordTimings"][number]
	state: "active" | "past" | "upcoming"
}) {
	const suffix = word.suffix ?? " "
	const color =
		state === "active"
			? "rgb(255, 244, 170)"
			: state === "past"
				? "rgba(241, 239, 232, 0.92)"
				: "rgba(241, 239, 232, 0.42)"
	const style = {
		color,
		textShadow: state === "active" ? "0 0 10px rgba(255, 255, 100, 0.45)" : "none",
		fontWeight: word.style?.bold ? 700 : undefined,
		fontStyle: word.style?.italic ? "italic" : undefined,
		transition: "color 180ms ease-out, text-shadow 180ms ease-out",
	}

	if (word.style?.code) {
		const { text, punctuation } = splitTrailingPunctuation(word.word)
		return (
			<span style={style} data-word-state={state}>
				<span className="px-[0.25em] bg-white/8 border border-white/12">{text}</span>
				{punctuation}
				{suffix}
			</span>
		)
	}

	return (
		<span style={style} data-word-state={state}>
			{word.word}
			{suffix}
		</span>
	)
}
