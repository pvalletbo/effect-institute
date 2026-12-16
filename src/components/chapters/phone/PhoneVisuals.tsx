import { useAtomValue } from "@effect/atom-react"
import { motion } from "motion/react"
import { type ReactNode, useMemo } from "react"
import { createStepAtom, type SectionData } from "@/atoms/narration"
import { AnimatedCodeBlock } from "@/components/narrated/AnimatedCodeBlock"
import { StepDrivenComponent } from "@/components/narrated/StepDrivenComponent"
import { useAnimationSound } from "@/hooks/useAnimationSound"
import type { ComponentFlowData } from "@/lib/tooling/types"
import { componentStepTimes } from "./usePhoneVisual"

/**
 * The section's step-driven component (usually an architecture diagram) in a
 * sized box: the inner box has a definite width and height (the stage's, less
 * padding) for the component to fill or measure, and centers it vertically.
 */
export function PhoneDiagram({
	section,
	sectionIndex,
	componentFlow,
}: {
	section: SectionData
	sectionIndex: number
	componentFlow: ComponentFlowData
}) {
	const stepTimes = componentStepTimes(section)
	const stepAtom = useMemo(
		() => createStepAtom(section.id, sectionIndex, stepTimes),
		[section.id, sectionIndex, stepTimes],
	)
	const step = useAtomValue(stepAtom)
	useAnimationSound(step, componentFlow.snapshots[step]?.sound)

	return (
		<div className="w-full h-full flex items-center justify-center overflow-hidden px-2" data-phone-visual="diagram">
			<div className="w-full h-full flex flex-col justify-center">
				<StepDrivenComponent componentFlow={componentFlow} step={step} />
			</div>
		</div>
	)
}

/**
 * The section's animated code in a sized box: centered when it fits, scrollable
 * when it doesn't. The code block takes the box's width.
 */
export function PhoneCode({
	section,
	sectionIndex,
	padding = "px-3",
}: {
	section: SectionData
	sectionIndex: number
	/** Horizontal padding around the code (a class) */
	padding?: string
}) {
	return (
		<div className="w-full h-full overflow-auto hide-scrollbar overscroll-contain" data-phone-visual="code">
			<div className="min-h-full flex flex-col justify-center py-3">
				<motion.div
					key={section.id}
					initial={{ opacity: 0, filter: "blur(4px)" }}
					animate={{ opacity: 1, filter: "blur(0px)" }}
					transition={{ duration: 0.3 }}
					className={`w-full max-w-full ${padding}`}
				>
					<AnimatedCodeBlock section={section} sectionIndex={sectionIndex} />
				</motion.div>
			</div>
		</div>
	)
}

/**
 * One of the stacked visuals in portrait. The hidden one stays mounted (and
 * laid out, so its measurements hold) and keeps following the narration, so it
 * is already in step, mid-animation, when the player switches to it.
 */
export function VisualLayer({ visible, children }: { visible: boolean; children: ReactNode }) {
	return (
		<motion.div
			className="absolute inset-0"
			initial={false}
			animate={
				visible
					? { opacity: 1, visibility: "visible" as const }
					: { opacity: 0, transitionEnd: { visibility: "hidden" as const } }
			}
			transition={{ duration: 0.25, ease: "easeOut" }}
			style={{ pointerEvents: visible ? "auto" : "none" }}
			aria-hidden={!visible}
		>
			{children}
		</motion.div>
	)
}
