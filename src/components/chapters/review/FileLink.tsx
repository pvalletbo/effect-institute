import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { ArrowSquareOutIcon, ArrowUpRightIcon } from "@phosphor-icons/react"
import { type MouseEvent, type ReactNode, useCallback, useEffect, useState } from "react"
import { optionHeldAtom, overrideTooltipAtom } from "@/atoms/cursor"
import { openLink } from "@/lib/open-link"
import { STANDALONE } from "@/lib/standalone"
import { cn } from "@/lib/utils"

interface FileLinkProps {
	/** Where the link goes; without one the content renders as plain text */
	href: string | undefined
	/** Cursor tooltip while hovering */
	tooltip: string
	className?: string
	children: ReactNode
}

/** How long a link says it was copied */
const COPIED_MS = 2000

/**
 * A link to a file on GitHub, opened in a new tab (or copied, where a single-file lesson can't open one).
 * Clicks don't reach the section around it (which would play or pause), and hovering shows the cursor tooltip
 * like word links do.
 */
export function FileLink({ href, tooltip, className, children }: FileLinkProps) {
	const setOverride = useAtomSet(overrideTooltipAtom)
	const optionHeld = useAtomValue(optionHeldAtom)

	const handleEnter = useCallback(() => {
		if (!optionHeld) setOverride({ label: tooltip, icon: <ArrowSquareOutIcon size={14} /> })
	}, [optionHeld, setOverride, tooltip])
	const handleLeave = useCallback(() => {
		if (!optionHeld) setOverride(null)
	}, [optionHeld, setOverride])
	const [copied, setCopied] = useState(false)
	useEffect(() => {
		if (!copied) return
		const timeout = setTimeout(() => setCopied(false), COPIED_MS)
		return () => clearTimeout(timeout)
	}, [copied])

	const handleClick = useCallback(
		(event: MouseEvent) => {
			event.stopPropagation()
			if (!STANDALONE || !href) return
			event.preventDefault()
			setCopied(openLink(href) === "copied")
		},
		[href],
	)

	if (!href) return <div className={cn("flex min-w-0", className)}>{children}</div>

	return (
		<a
			href={href}
			target="_blank"
			rel="noopener noreferrer"
			className={cn("group/file relative flex min-w-0 cursor-pointer pr-[1.5em] hover:bg-white/[0.04]", className)}
			onClick={handleClick}
			onMouseEnter={handleEnter}
			onMouseLeave={handleLeave}
		>
			{children}
			<ArrowUpRightIcon
				size={12}
				weight="bold"
				aria-hidden
				className="absolute right-[0.4em] top-[0.55em] text-white/0 group-hover/file:text-white/60 group-focus-visible/file:text-white/60"
			/>
			{copied && (
				<span role="status" className="absolute right-0 top-0 bottom-0 flex items-center bg-black px-2 text-white/80">
					Link copied
				</span>
			)}
		</a>
	)
}
