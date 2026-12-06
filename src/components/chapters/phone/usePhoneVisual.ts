import { useAtomValue } from "@effect/atom-react"
import { Atom } from "effect/reactivity"
import { useCallback, useMemo, useState } from "react"
import { sectionPlaybackAtom } from "@/atoms/audioPlayer"
import type { SectionData } from "@/atoms/narration"
import {
	chooseVisual,
	type ManualChoice,
	type PhoneVisual,
	planVisualSchedule,
	resolveVisual,
	segmentIndexAt,
} from "./visualSchedule"

export function sectionHasCode(section: SectionData): boolean {
	return (!!section.code && section.code.trim().length > 0) || !!section.slideshowData
}

const NO_TIMES: readonly number[] = []

/** Step times of the section's component, as the code panel reads them */
export function componentStepTimes(section: SectionData): readonly number[] {
	return section.componentStepTimes ?? section.stepTimes ?? NO_TIMES
}

/** Step times of the section's code */
export function codeStepTimes(section: SectionData): readonly number[] {
	return section.stepTimes ?? NO_TIMES
}

export interface PhoneVisualState {
	hasDiagram: boolean
	hasCode: boolean
	/** The visual on screen, or null when the section has neither */
	visual: PhoneVisual | null
	/** The visual the narration is animating */
	auto: PhoneVisual | null
	/** Show `visual` until the narration next switches on its own */
	choose: (visual: PhoneVisual) => void
	/** Switch to the other visual */
	toggle: () => void
}

/**
 * Which visual a portrait phone shows. It follows the narration through the
 * section's step times (see visualSchedule.ts), on the same audio clock that
 * drives the visuals, and re-renders only when the visual changes.
 */
export function usePhoneVisual(section: SectionData): PhoneVisualState {
	const hasDiagram = !!section.componentFlow
	const hasCode = sectionHasCode(section)
	const diagramTimes = hasDiagram ? componentStepTimes(section) : null
	const codeTimes = hasCode ? codeStepTimes(section) : null

	const schedule = useMemo(
		() => planVisualSchedule({ diagram: diagramTimes, code: codeTimes }),
		[diagramTimes, codeTimes],
	)

	const segmentAtom = useMemo(() => {
		const playback = sectionPlaybackAtom(section.id)
		return Atom.readable((get) => segmentIndexAt(schedule, get(playback).currentTime))
	}, [schedule, section.id])
	const segment = useAtomValue(segmentAtom)

	const [choice, setChoice] = useState<ManualChoice | null>(null)
	const visual = resolveVisual(schedule, segment, section.id, choice)
	const auto = schedule.segments[segment]?.visual ?? null

	const choose = useCallback(
		(next: PhoneVisual) => setChoice(chooseVisual(schedule, segment, section.id, next)),
		[schedule, segment, section.id],
	)
	const toggle = useCallback(() => {
		if (!hasDiagram || !hasCode || visual === null) return
		choose(visual === "diagram" ? "code" : "diagram")
	}, [hasDiagram, hasCode, visual, choose])

	return { hasDiagram, hasCode, visual, auto, choose, toggle }
}
