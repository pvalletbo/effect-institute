import { useAtomSet, useAtomValue } from "@effect/atom-react"
import { ArrowSquareOutIcon, ArrowUpRightIcon } from "@phosphor-icons/react"
import { type MouseEvent, type ReactNode, useCallback } from "react"
import { optionHeldAtom, overrideTooltipAtom } from "@/atoms/cursor"
import { cn } from "@/lib/utils"

interface FileLinkProps {
	/** Where the link goes; without one the content renders as plain text */
	href: string | undefined
	/** Cursor tooltip while hovering */
	tooltip: string
	className?: string
	children: ReactNode
}

/**
 * A link to a file on GitHub, opened in a new tab. Clicks don't reach the section around it
 * (which would play or pause), and hovering shows the cursor tooltip like word links do.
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
	const stop = useCallback((event: MouseEvent) => event.stopPropagation(), [])

	if (!href) return <div className={cn("flex min-w-0", className)}>{children}</div>

	return (
		<a
			href={href}
			target="_blank"
			rel="noopener noreferrer"
			className={cn("group/file relative flex min-w-0 cursor-pointer pr-[1.5em] hover:bg-white/[0.04]", className)}
			onClick={stop}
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
		</a>
	)
}
