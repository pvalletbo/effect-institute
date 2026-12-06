/**
 * Flow validation utilities.
 *
 * @module
 */

import type { Animation, Snapshot } from "@/lib/animated-code/animation/animation"
import { evaluateLines } from "@/lib/animated-code/animation/compile/evaluate"
import { type AnnotationMiss, resolveAnnotations, type TargetKind } from "@/lib/animated-code/animation/compile/resolve"
import { findEarlyPrefixMatch, findTriggerMatches, suggestTriggers } from "@/lib/text"
import { extractLineIds } from "./compile"
import type { FocusSpec, StepBuilder } from "./types"

// ============================================================================
// Warning Types
// ============================================================================

export type FlowWarning =
	| {
			/** The step's word or phrase, or its `after` anchor, matches nothing in the transcript */
			type: "word-not-found"
			word: string
			stepName: string
			suggestions?: string[]
	  }
	| {
			/** The step fires on a longer word (`checks`) although its exact word (`check`) comes later. Not an error. */
			type: "early-prefix-match"
			word: string
			stepName: string
			/** The transcript word the step fires on, and its index */
			firesOn: string
			firesAt: number
			/** The first later transcript word the ref matches exactly, and its index */
			exact: string
			exactAt: number
			/** `on()` arguments that fire on the exact word instead */
			fixes: string[]
	  }
	| {
			type: "pattern-not-found"
			pattern: string
			stepName: string
			annotation: string
	  }
	| { type: "line-id-not-found"; lineId: string; stepName: string }
	| {
			type: "slot-not-found"
			slotName: string
			stepName: string
			availableSlots: string[]
	  }

// ============================================================================
// Validation Functions
// ============================================================================

/**
 * Validate step triggers against the transcript, with the matching the build uses to time them:
 * every step's word or phrase, and its `after` anchor, must match somewhere ("word-not-found",
 * with suggestions), and a step that fires on a prefix match before an exact one is flagged
 * ("early-prefix-match").
 */
export function validateFlowWords(flow: readonly StepBuilder[], transcriptWords: readonly string[]): FlowWarning[] {
	const warnings: FlowWarning[] = []

	for (const builder of flow) {
		const step = builder._build()
		const stepName = step.name ?? step.word
		const missing = [step.word, ...(step.after !== undefined ? [step.after] : [])].filter(
			(ref) => findTriggerMatches(ref, transcriptWords).length === 0,
		)
		for (const word of missing) {
			const suggestions = suggestTriggers(word, transcriptWords)
			warnings.push({
				type: "word-not-found",
				word,
				stepName,
				...(suggestions.length > 0 && { suggestions }),
			})
		}
		if (missing.length > 0) continue

		const early = findEarlyPrefixMatch({ word: step.word, nth: step.nth, after: step.after }, transcriptWords)
		if (early) {
			warnings.push({
				type: "early-prefix-match",
				word: step.word,
				stepName,
				firesOn: transcriptWords[early.firesAt],
				firesAt: early.firesAt,
				exact: transcriptWords[early.exactAt],
				exactAt: early.exactAt,
				fixes: [...early.fixes],
			})
		}
	}

	return warnings
}

/** Line IDs a line focus names */
function focusLineIds(focus: FocusSpec | undefined): readonly string[] {
	switch (focus?._tag) {
		case "FocusLines":
		case "FocusExcept":
			return focus.ids
		case "FocusRange":
			return [focus.from, focus.to]
		default:
			return []
	}
}

const ANNOTATION_LABEL: Record<TargetKind, string> = {
	cursor: "cursor",
	burst: "burst",
	bright: "bright",
	glow: "glow",
	squiggle: "squiggle",
	mark: "mark",
	status: "status",
	spotlight: "focus (token)",
	burn: "burn",
}

const patternOf = (target: AnnotationMiss["target"]): string => {
	if (typeof target === "string") return target
	if (!("line" in target)) return target.text
	return target.text === undefined ? `line ${target.line}` : `${target.text} (line ${target.line})`
}

/**
 * Check every annotation against the code its step shows, exactly as the compiler resolves it,
 * and every line ID a line focus names. `snapshots` is compileFlow's output: the base state,
 * then one per flow step. An annotation that persists while missing is reported at the first
 * step it misses.
 */
export function validateFlowPatterns(
	animation: Animation,
	flow: readonly StepBuilder[],
	snapshots: readonly Snapshot[],
): FlowWarning[] {
	if (snapshots.length !== flow.length + 1) {
		throw new Error(`validateFlowPatterns: expected ${flow.length + 1} snapshots, got ${snapshots.length}`)
	}
	const lineIds = new Set(extractLineIds(animation))
	const warnings: FlowWarning[] = []
	let missedBefore = new Set<string>()

	for (const [i, builder] of flow.entries()) {
		const step = builder._build()
		const stepName = step.name ?? step.word
		const snapshot = snapshots[i + 1]
		const { missing } = resolveAnnotations(
			evaluateLines(animation, snapshot.slots),
			snapshot.annotations,
			evaluateLines(animation, snapshots[i].slots),
		)

		const missed = new Set<string>()
		for (const miss of missing) {
			const key = JSON.stringify([miss.kind, miss.target])
			missed.add(key)
			if (missedBefore.has(key)) continue
			warnings.push({
				type: "pattern-not-found",
				pattern: miss.kind === "burn" ? `${patternOf(miss.target)}, hidden by this step` : patternOf(miss.target),
				stepName,
				annotation: ANNOTATION_LABEL[miss.kind],
			})
		}
		missedBefore = missed

		for (const lineId of focusLineIds(step.annotations.focus?.lines)) {
			if (!lineIds.has(lineId)) warnings.push({ type: "line-id-not-found", lineId, stepName })
		}
	}

	return warnings
}
