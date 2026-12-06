import { useAtom, useAtomSet } from "@effect/atom-react"
import { GitDiffIcon } from "@phosphor-icons/react"
import { outlineModeAtom } from "@/atoms/outline"
import { useClickSound } from "@/hooks/useClickSound"
import { cn } from "@/lib/utils"
import { NavIconButton } from "../NavIconButton"
import { reviewGuideOpenAtom, useReviewGuide } from "./reviewGuideState"

/** Title bar button that shows or hides the review guide. Renders nothing when the chapter has no guide. */
export function ReviewGuideButton({ chapter }: { chapter: string }) {
	const guide = useReviewGuide(chapter)
	const [open, setOpen] = useAtom(reviewGuideOpenAtom)
	const setOutlineMode = useAtomSet(outlineModeAtom)
	const playClick = useClickSound()

	if (!guide) return null

	return (
		<NavIconButton
			aria-label={open ? "Hide review guide" : "Show review guide"}
			aria-pressed={open}
			title="Review guide"
			className={cn(open ? "bg-white/6 text-white" : "text-white/60")}
			onClick={() => {
				playClick()
				if (!open) setOutlineMode(false)
				setOpen(!open)
			}}
		>
			<GitDiffIcon size={16} weight="bold" />
		</NavIconButton>
	)
}
