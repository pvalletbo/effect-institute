import { Link } from "@tanstack/react-router"
import { useClickSound } from "@/hooks/useClickSound"
import { site } from "@/lib/site"
import { cn } from "@/lib/utils"

interface FooterSiteNameProps {
	className?: string
}

/** The site name on the left of every footer, linking home */
export function FooterSiteName({ className }: FooterSiteNameProps) {
	const playClick = useClickSound()

	return (
		<Link
			to="/"
			onClick={playClick}
			className={cn(
				"flex items-center px-3 sm:px-4 h-full text-xs text-white/50 hover:text-white hover:bg-white/6 uppercase tracking-wide cursor-default",
				className,
			)}
		>
			{site.name}
		</Link>
	)
}
