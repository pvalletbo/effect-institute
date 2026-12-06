import { useAtomSet } from "@effect/atom-react"
import { ArrowRightIcon, GitDiffIcon } from "@phosphor-icons/react"
import { useMemo } from "react"
import { overrideTooltipAtom } from "@/atoms/cursor"
import type { ReviewGuide, ReviewGuideFile, SectionData } from "@/lib/tooling/types"
import { cn } from "@/lib/utils"
import { FileLink } from "./FileLink"
import { PathLabel } from "./PathLabel"

/** What the list needs from each section: its ID and group title */
export type ReviewGuideSection = Pick<SectionData, "id" | "groupTitle">

export interface ReviewGuideListProps {
	guide: ReviewGuide
	/** The chapter's sections in order, to number the sections that cover each file */
	sections: readonly ReviewGuideSection[]
	/** Mark the files the active section talks about */
	activeSectionId?: string | undefined
	/** Called with a section's index when its number is pressed; without it the numbers are plain labels */
	onSelectSection?: ((index: number) => void) | undefined
	/** Narrower side padding, for small screens */
	compact?: boolean
	className?: string
}

/**
 * The chapter's review guide: the files in suggested reading order, each with its note, a link to its
 * diff, and the numbers of the sections that cover it. Fills its container's width; the container scrolls.
 */
export function ReviewGuideList({
	guide,
	sections,
	activeSectionId,
	onSelectSection,
	compact = false,
	className,
}: ReviewGuideListProps) {
	const indexById = useMemo(() => new Map(sections.map((section, index) => [section.id as string, index])), [sections])
	const inset = compact ? "px-4" : "px-8"
	const count = guide.files.length

	return (
		<div className={cn("text-sm leading-relaxed", className)}>
			<div className={cn("py-4 border-b border-[var(--border-subtle)] text-xs text-white/45", inset)}>
				<p>
					Suggested order for reading the diff, {count} {count === 1 ? "file" : "files"}. § marks the sections that
					narrate each one.
				</p>
				{guide.source && (
					<FileLink
						href={guide.source.url}
						tooltip={guide.source.kind === "pullRequest" ? "Open the pull request's changes" : "Open the repository"}
						className="-mx-1 mt-1 w-fit items-center gap-1.5 pl-1 text-white/70"
					>
						<GitDiffIcon size={13} weight="bold" aria-hidden className="text-white/45" />
						<span>{guide.source.label}</span>
					</FileLink>
				)}
			</div>
			<ol>
				{guide.files.map((file, index) => (
					<ReviewGuideRow
						key={file.path}
						file={file}
						position={index + 1}
						indexById={indexById}
						sections={sections}
						isActive={file.sectionIds.some((id) => id === activeSectionId)}
						onSelectSection={onSelectSection}
						inset={inset}
					/>
				))}
			</ol>
		</div>
	)
}

interface ReviewGuideRowProps {
	file: ReviewGuideFile
	position: number
	indexById: ReadonlyMap<string, number>
	sections: readonly ReviewGuideSection[]
	isActive: boolean
	onSelectSection: ((index: number) => void) | undefined
	inset: string
}

function ReviewGuideRow({
	file,
	position,
	indexById,
	sections,
	isActive,
	onSelectSection,
	inset,
}: ReviewGuideRowProps) {
	const covering = file.sectionIds.flatMap((id) => {
		const index = indexById.get(id)
		return index === undefined ? [] : [index]
	})

	return (
		<li
			className={cn(
				"relative grid grid-cols-[2em_minmax(0,1fr)_auto] gap-x-3 py-2.5 border-b border-[var(--border-subtle)]",
				inset,
				isActive && "bg-[var(--bg-active)]",
			)}
		>
			{isActive && <span aria-hidden className="absolute left-0 top-0 bottom-0 w-0.5 bg-[var(--color-success-mid)]" />}
			<span
				className={cn(
					"tabular-nums text-xs leading-6",
					isActive ? "text-[var(--color-success-bright)]" : "text-white/25",
				)}
			>
				{String(position).padStart(2, "0")}
			</span>
			<FileLink href={file.url} tooltip={file.path} className="-mx-1 min-w-0 items-baseline gap-2 pl-1">
				<PathLabel path={file.path} strong />
			</FileLink>
			<div className="flex h-6 items-center gap-1 text-[11px] text-white/30">
				{covering.length === 0 ? (
					<span>not narrated</span>
				) : (
					covering.map((index) => (
						<SectionNumber key={index} index={index} section={sections[index]} onSelect={onSelectSection} />
					))
				)}
			</div>
			{file.note && <p className="col-span-2 col-start-2 mt-0.5 text-xs text-white/55">{file.note}</p>}
		</li>
	)
}

function SectionNumber({
	index,
	section,
	onSelect,
}: {
	index: number
	section: ReviewGuideSection | undefined
	onSelect: ((index: number) => void) | undefined
}) {
	const setOverride = useAtomSet(overrideTooltipAtom)
	const label = `Go to section ${index + 1}`
	const className = "px-1.5 border border-[var(--border-subtle)] text-center tabular-nums text-white/60"
	const text = `§${index + 1}`

	if (!onSelect) return <span className={className}>{text}</span>

	return (
		<button
			type="button"
			aria-label={label}
			className={cn(className, "cursor-default hover:text-white hover:bg-white/6")}
			onClick={(event) => {
				event.stopPropagation()
				setOverride(null)
				onSelect(index)
			}}
			onMouseEnter={() =>
				setOverride({
					label,
					...(section?.groupTitle && { title: section.groupTitle }),
					icon: <ArrowRightIcon size={14} weight="bold" />,
				})
			}
			onMouseLeave={() => setOverride(null)}
		>
			{text}
		</button>
	)
}
