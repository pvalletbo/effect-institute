import { useAtomValue } from "@effect/atom-react"
import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router"
import { type CSSProperties, useEffect, useMemo, useState } from "react"
import { responsiveSettingsAtom } from "@/atoms/responsiveSettings"
import { StepDrivenComponent } from "@/components/narrated/StepDrivenComponent"
import { fetchChapterManifest, fetchChapterSections, fetchCourseManifest } from "@/lib/content/delivery"
import { findStepWordIndex } from "@/lib/content/resolve-steps"
import { NeoCodeBlock } from "@/lib/neo-code-block/view/NeoCodeBlock"
import type { ChapterManifest, ChapterMetadata, SectionData, StepRef } from "@/lib/tooling/types"

/**
 * Dev-only storyboard: step through a section's code and component without narration.
 *
 *   /debug/storyboard                                  pick a chapter
 *   /debug/storyboard?chapter=c&section=s              ← → step, ↑ ↓ change section
 *   /debug/storyboard?chapter=c&section=s&all=true     every step at once
 */
export const Route = createFileRoute("/debug/storyboard")({
	beforeLoad: () => {
		if (!import.meta.env.DEV) {
			throw notFound()
		}
	},
	validateSearch: (search: Record<string, unknown>): StoryboardSearch => ({
		...(typeof search.chapter === "string" && { chapter: search.chapter }),
		...(typeof search.section === "string" && { section: search.section }),
		...(typeof search.step === "number" && { step: search.step }),
		...((search.all === true || search.all === "true") && { all: true }),
	}),
	component: StoryboardPage,
	ssr: false,
})

interface StoryboardSearch {
	readonly chapter?: string
	readonly section?: string
	readonly step?: number
	readonly all?: boolean
}

/** A point in the narration where the code, the component, or both change */
interface Beat {
	readonly wordIndex: number
	readonly words: readonly string[]
	readonly code: number
	readonly component: number
	readonly changes: readonly string[]
}

/** Code and component steps merged in narration order */
function beatsOf(section: SectionData): Beat[] {
	const words = section.wordTimings
	const events: { wordIndex: number; kind: "code" | "component"; index: number; step: StepRef }[] = []
	const collect = (steps: readonly StepRef[] | undefined, kind: "code" | "component") => {
		steps?.forEach((step, index) => {
			if (index === 0 || step.at === "start") return
			const wordIndex = findStepWordIndex({ word: step.at, nth: step.nth, after: step.after }, words) ?? words.length
			events.push({ wordIndex, kind, index, step })
		})
	}
	collect(section.steps, "code")
	collect(section.componentFlow?.steps, "component")
	events.sort((a, b) => a.wordIndex - b.wordIndex || (a.kind === "code" ? -1 : 1))

	const beats: Beat[] = [{ wordIndex: -1, words: ["start"], code: 0, component: 0, changes: [] }]
	for (const event of events) {
		const last = beats[beats.length - 1]
		const code = event.kind === "code" ? event.index : last.code
		const component = event.kind === "component" ? event.index : last.component
		const change = `${event.kind}: ${event.step.name ?? event.step.at}`
		if (last.wordIndex === event.wordIndex) {
			beats[beats.length - 1] = { ...last, code, component, changes: [...last.changes, change] }
		} else {
			beats.push({ wordIndex: event.wordIndex, words: [event.step.at], code, component, changes: [change] })
		}
	}
	return beats
}

function StoryboardPage() {
	const search = Route.useSearch()
	const navigate = useNavigate({ from: Route.fullPath })
	const { fontSize, lineHeightPx, lineHeightRatio } = useAtomValue(responsiveSettingsAtom)
	const [chapters, setChapters] = useState<readonly ChapterMetadata[]>([])
	const [manifest, setManifest] = useState<ChapterManifest | null>(null)
	const [sections, setSections] = useState<readonly SectionData[]>([])
	const [error, setError] = useState<string | null>(null)

	useEffect(() => {
		fetchCourseManifest({ cache: "no-store" })
			.then((course) => setChapters(course.chapters))
			.catch((e) => setError(String(e)))
	}, [])

	useEffect(() => {
		if (!search.chapter) return
		let cancelled = false
		fetchChapterManifest(search.chapter, { cache: "no-store" })
			.then(async (m) => {
				const loaded = await fetchChapterSections(search.chapter as string, m, { cache: "no-store" })
				if (!cancelled) {
					setManifest(m)
					setSections(loaded)
				}
			})
			.catch((e) => setError(String(e)))
		return () => {
			cancelled = true
		}
	}, [search.chapter])

	const sectionIndex = Math.max(
		0,
		sections.findIndex((s) => s.id === search.section),
	)
	const section = sections[sectionIndex] as SectionData | undefined
	const beats = useMemo(() => (section ? beatsOf(section) : []), [section])
	const beatIndex = Math.min(Math.max(0, search.step ?? 0), Math.max(0, beats.length - 1))

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (!section) return
			const go = (step: number, sectionId = section.id) =>
				navigate({ search: (prev) => ({ ...prev, section: sectionId, step }), replace: true })
			if (event.key === "ArrowRight") go(Math.min(beatIndex + 1, beats.length - 1))
			else if (event.key === "ArrowLeft") go(Math.max(beatIndex - 1, 0))
			else if (event.key === "ArrowDown" && sections[sectionIndex + 1]) go(0, sections[sectionIndex + 1].id)
			else if (event.key === "ArrowUp" && sections[sectionIndex - 1]) go(0, sections[sectionIndex - 1].id)
			else return
			event.preventDefault()
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [navigate, section, sections, sectionIndex, beatIndex, beats.length])

	const cssVars = {
		"--code-text-size": `${fontSize}px`,
		"--code-line-height": lineHeightRatio,
		"--code-line-height-px": `${lineHeightPx}px`,
	} as CSSProperties

	if (error) return <div className="p-8 text-red-400 font-mono">{error}</div>

	if (!search.chapter) {
		return (
			<div className="min-h-screen bg-black text-white/80 font-mono p-8 space-y-3">
				<h1 className="text-xs uppercase tracking-[0.3em] text-white/40">Storyboard</h1>
				{chapters.map((chapter) => (
					<Link
						key={chapter.id}
						to="/debug/storyboard"
						search={{ chapter: chapter.id }}
						className="block text-white/80 hover:text-white"
					>
						{chapter.title} <span className="text-white/30">({chapter.id})</span>
					</Link>
				))}
			</div>
		)
	}

	return (
		<div className="min-h-screen bg-black text-white/80 font-mono" style={cssVars}>
			<header className="sticky top-0 z-30 bg-black border-b border-[var(--border-subtle)] px-6 py-3 space-y-2">
				<div className="flex items-baseline gap-4 text-xs uppercase tracking-[0.2em] text-white/40">
					<Link to="/debug/storyboard" search={{}} className="hover:text-white">
						Storyboard
					</Link>
					<span>{manifest?.title ?? search.chapter}</span>
					<span className="ml-auto normal-case tracking-normal">← → step · ↑ ↓ section</span>
				</div>
				<nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
					{sections.map((s, i) => (
						<Link
							key={s.id}
							to="/debug/storyboard"
							search={{ chapter: search.chapter as string, section: s.id, ...(search.all && { all: true }) }}
							className={i === sectionIndex ? "text-white" : "text-white/40 hover:text-white/70"}
						>
							{s.id}
						</Link>
					))}
				</nav>
			</header>

			{section &&
				(search.all ? (
					<div className="divide-y divide-[var(--border-subtle)]">
						{beats.map((beat, i) => (
							<BeatView key={i} section={section} beat={beat} index={i} total={beats.length} />
						))}
					</div>
				) : (
					beats[beatIndex] && (
						<BeatView section={section} beat={beats[beatIndex]} index={beatIndex} total={beats.length} />
					)
				))}
		</div>
	)
}

function BeatView({ section, beat, index, total }: { section: SectionData; beat: Beat; index: number; total: number }) {
	const words = section.wordTimings
	return (
		<section className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-8 px-6 py-6" data-beat={index}>
			<div className="space-y-3 text-sm leading-relaxed">
				<div className="text-xs uppercase tracking-[0.2em] text-white/40">
					Step {index} / {total - 1} · {beat.changes.length > 0 ? beat.changes.join(" · ") : "start"}
				</div>
				<p>
					{words.map((w, i) => (
						<span
							key={i}
							className={
								i === beat.wordIndex
									? "text-black bg-white px-0.5"
									: i < beat.wordIndex
										? "text-white/85"
										: "text-white/30"
							}
						>
							{w.word}{" "}
						</span>
					))}
				</p>
			</div>
			<div
				className="flex flex-col items-center justify-center gap-6 min-w-0"
				style={{ fontSize: "var(--code-text-size)", lineHeight: "var(--code-line-height)" }}
			>
				{section.componentFlow && (
					<div className="w-full">
						<StepDrivenComponent componentFlow={section.componentFlow} step={beat.component} />
					</div>
				)}
				{section.slideshowData && (
					<NeoCodeBlock data={section.slideshowData} snapshot={beat.code} className="w-full text-[10px] sm:text-sm" />
				)}
			</div>
		</section>
	)
}
