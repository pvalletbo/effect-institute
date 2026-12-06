import { memo } from "react"
import { describeLines, formatLines } from "@/lib/content/review-format"
import type { ReviewFile } from "@/lib/tooling/types"
import { cn } from "@/lib/utils"
import { FileLink } from "./FileLink"
import { PathLabel } from "./PathLabel"

interface SectionFilesProps {
	/** The section's files (`SectionData.files`) */
	files: readonly ReviewFile[]
	/** Dim the list, as for a section that isn't the active one */
	inactive?: boolean
	/** Directories kept before each file name; deeper ones collapse to `…/` (default 3) */
	keepDirs?: number
	className?: string
}

/**
 * The files a section talks about: one compact line each with the path, the lines and a note,
 * linking to the file on GitHub when the chapter has a source. Sized in `em`, so it follows the
 * surrounding text size.
 */
export const SectionFiles = memo(function SectionFiles({
	files,
	inactive = false,
	keepDirs = 3,
	className,
}: SectionFilesProps) {
	if (files.length === 0) return null

	return (
		<div
			className={cn(
				"mt-[1.5em] border-t border-[var(--border-subtle)] pt-[0.6em] text-[0.75em] leading-[1.9] transition-opacity duration-300",
				inactive ? "opacity-40" : "opacity-100",
				className,
			)}
		>
			<div className="text-[0.8em] uppercase tracking-[0.18em] text-white/30">Files</div>
			<ul>
				{files.map((file, index) => (
					<li key={`${file.path}:${index}`}>
						<SectionFileRow file={file} keepDirs={keepDirs} />
					</li>
				))}
			</ul>
		</div>
	)
})

function SectionFileRow({ file, keepDirs }: { file: ReviewFile; keepDirs: number }) {
	const lines = file.lines && formatLines(file.lines)
	const tooltip = file.lines ? `${file.path}, ${describeLines(file.lines, file.side)}` : file.path

	return (
		<FileLink
			href={file.url}
			tooltip={tooltip}
			className="-mx-[0.5em] flex-wrap items-baseline gap-x-[0.75em] pl-[0.5em] leading-[1.6] py-[0.15em]"
		>
			<PathLabel path={file.path} keepDirs={keepDirs} />
			{lines && (
				<span className="shrink-0 tabular-nums text-white/50">
					{lines}
					{file.side === "old" && <span className="ml-[0.4em] text-[0.85em] text-red-300/60">old</span>}
				</span>
			)}
			{file.note && <span className="min-w-0 text-white/40">{file.note}</span>}
		</FileLink>
	)
}
