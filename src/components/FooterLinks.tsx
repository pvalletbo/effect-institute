import { GithubLogoIcon, GitMergeIcon } from "@phosphor-icons/react"
import { Link } from "@tanstack/react-router"
import React from "react"
import { useClickSound } from "@/hooks/useClickSound"
import { site } from "@/lib/site"

interface FooterLinksProps {
	uppercase?: boolean
}

export const FooterLinks = React.memo(function FooterLinks({ uppercase = false }: FooterLinksProps) {
	const playClick = useClickSound()
	const changelogLabel = uppercase ? "CHANGELOG" : "Changelog"
	const sourceLabel = uppercase ? "SOURCE" : "Source"

	return (
		<>
			<Link
				to="/changelog"
				onClick={playClick}
				className="flex items-center gap-1.5 px-3 sm:px-4 h-full text-xs text-white/50 hover:text-white hover:bg-white/6 uppercase tracking-wide cursor-default"
			>
				<GitMergeIcon size={14} weight="fill" className="text-white/30" />
				<span className="hidden sm:inline">{changelogLabel}</span>
			</Link>
			<a
				href={site.repoUrl}
				target="_blank"
				rel="noopener noreferrer"
				onClick={playClick}
				className="flex items-center gap-1.5 px-3 sm:px-4 h-full text-xs text-white/50 hover:text-white hover:bg-white/6 uppercase tracking-wide cursor-default"
			>
				<GithubLogoIcon size={14} weight="fill" className="text-white/30" />
				<span className="hidden sm:inline">{sourceLabel}</span>
			</a>
		</>
	)
})
