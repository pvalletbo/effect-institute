/**
 * `narrate steps` - preview animation steps (code + component) in trigger order.
 *
 * @module
 */
import { Console, Effect } from "effect"
import { Command } from "effect/cli"
import { CourseService, type StepPreview } from "@/backend/services"
import { ARCHITECTURE_COMPONENT } from "@/lib/architecture/types"
import { describeEarlyPrefixMatch, findEarlyPrefixMatch, findTrigger } from "@/lib/text"
import { Args, chapterOpt } from "./shared"
import {
	architectureStepSummary,
	componentStateSummary,
	formatCodeStepBody,
	STEPS_LEGEND,
	transcriptContext,
} from "./steps-format"

const stepsSectionArg = Args.text({ name: "section" }).pipe(Args.withDescription("Section ID (e.g., catching-errors)"))

interface UnifiedStep {
	type: "code" | "component"
	/** Transcript word the step fires on (-1 = start or not found) */
	wordIndex: number
	/** Last transcript word of the match (a phrase spans several) */
	lastWordIndex: number
	/** Why the step fires early, if it fires on a prefix match before its exact word */
	earlyNote?: string
	triggerWord: string
	nth?: number
	after?: string
	codePreview?: StepPreview
	componentStep?: { index: number; name: string; snapshot: Record<string, unknown> }
}

export const stepsCmd = Command.make("steps", { section: stepsSectionArg, chapter: chapterOpt }, (args) =>
	Effect.gen(function* () {
		const courseService = yield* CourseService

		// Load section data for transcript context
		const section = yield* courseService.readSection(args.chapter, args.section)
		const words = section.wordTimings.map((w) => w.word)

		// The lookup the build uses to time steps
		const locate = (
			word: string,
			opts: { nth?: number | undefined; after?: string | undefined },
		): Pick<UnifiedStep, "wordIndex" | "lastWordIndex" | "earlyNote"> => {
			const ref = { word, ...opts }
			const match = word === "start" ? undefined : findTrigger(ref, words)
			if (!match) return { wordIndex: -1, lastWordIndex: -1 }
			const early = findEarlyPrefixMatch(ref, words)
			return {
				wordIndex: match.word,
				lastWordIndex: match.lastWord,
				...(early && {
					earlyNote: describeEarlyPrefixMatch({
						word,
						firesOn: words[early.firesAt],
						firesAt: early.firesAt,
						exact: words[early.exactAt],
						exactAt: early.exactAt,
						fixes: early.fixes,
					}),
				}),
			}
		}

		// Check for stability issues first
		const warnings = yield* courseService
			.checkStability(args.chapter, args.section)
			.pipe(Effect.mapError((e) => new Error(e.message)))

		if (warnings.length > 0) {
			yield* Console.log("\n⚠️  STABILITY WARNINGS:")
			for (const warning of warnings) {
				yield* Console.log(`   Slot "${warning.slotName}" has common text across all values:`)
				yield* Console.log(`     "${warning.commonText}"`)
				yield* Console.log(`   → Extract this text outside the slot for better animation stability\n`)
			}
		}

		const previews = yield* courseService
			.previewSteps(args.chapter, args.section)
			.pipe(Effect.mapError((e) => new Error(e.message)))

		const ref = (step: { nth?: number | undefined; after?: string | undefined }) => ({
			...(step.nth !== undefined ? { nth: step.nth } : {}),
			...(step.after !== undefined ? { after: step.after } : {}),
		})

		const unifiedSteps: UnifiedStep[] = previews.map((preview) => ({
			type: "code",
			...locate(preview.triggerWord, preview),
			triggerWord: preview.triggerWord,
			codePreview: preview,
			...ref(preview),
		}))

		const cf = section.componentFlow
		if (cf) {
			cf.steps.forEach((step, i) => {
				unifiedSteps.push({
					type: "component",
					...locate(step.at, step),
					triggerWord: step.at,
					componentStep: { index: i, name: step.name ?? cf.name, snapshot: cf.snapshots[i]?.state ?? {} },
					...ref(step),
				})
			})
		}

		// Sort by word index (start steps at -1 come first); stable, so code precedes component on ties
		unifiedSteps.sort((a, b) => a.wordIndex - b.wordIndex)

		const componentName = cf?.name ?? ""

		yield* Console.log(`\nAnimation steps for ${args.chapter}/${args.section}:`)
		yield* Console.log(
			`  Code: ${previews.length} steps${cf ? ` | Component (${componentName}): ${cf.steps.length} steps` : ""}`,
		)
		yield* Console.log(`  (Showing interleaved by trigger order)`)
		yield* Console.log(`  Legend: ${STEPS_LEGEND}\n`)

		let prevSlots: Record<string, string> = {}
		let prevState: Record<string, unknown> = {}

		for (const step of unifiedSteps) {
			const contextStr = transcriptContext(words, step.wordIndex, step.triggerWord, step.lastWordIndex)
			const nthStr = step.nth ? ` nth=${step.nth}` : ""
			const afterStr = step.after ? ` after="${step.after}"` : ""

			if (step.type === "code" && step.codePreview) {
				const preview = step.codePreview
				yield* Console.log("─".repeat(60))
				yield* Console.log(
					`[CODE] Step ${preview.index}: "${preview.name}" (on: ${preview.triggerWord}${nthStr}${afterStr})`,
				)
				yield* Console.log(`Transcript: ${contextStr}`)
				if (step.earlyNote) yield* Console.log(`⚠ ${step.earlyNote}`)
				for (const line of formatCodeStepBody(preview, prevSlots)) {
					yield* Console.log(line)
				}
				prevSlots = preview.slots
			} else if (step.type === "component" && step.componentStep) {
				const { index, name, snapshot } = step.componentStep
				yield* Console.log("─".repeat(60))
				yield* Console.log(
					`[${componentName.toUpperCase()}] Step ${index}: "${name}" (on: ${step.triggerWord}${nthStr}${afterStr})`,
				)
				yield* Console.log(`Transcript: ${contextStr}`)
				if (step.earlyNote) yield* Console.log(`⚠ ${step.earlyNote}`)
				const state =
					componentName === ARCHITECTURE_COMPONENT
						? architectureStepSummary(index, snapshot, prevState)
						: componentStateSummary(index, snapshot, prevState)
				if (state) yield* Console.log(state)
				prevState = snapshot
			}

			yield* Console.log("")
		}
	}),
).pipe(Command.withDescription("Preview animation steps for debugging (interleaved code + component steps)"))
