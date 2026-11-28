import { createFileRoute } from "@tanstack/react-router"
import { site } from "@/lib/site"
import { OGFrame } from "./-frame"

export const Route = createFileRoute("/og/home")({
	component: HomeOGTemplate,
})

function HomeOGTemplate() {
	const [firstWord, secondWord] = site.badgeWords
	return (
		<OGFrame>
			<div>
				<div className="flex items-center justify-between">
					<span className="text-[80px] font-bold leading-[1] tracking-[0.02em] text-white uppercase">{firstWord}</span>
					<span className="text-[80px] font-bold leading-[1] tracking-[0.02em] text-white uppercase">{secondWord}</span>
				</div>
				<p className="mt-8 text-[26px] leading-[1.5] tracking-[0.15em] text-white/50 uppercase">{site.description}</p>
			</div>
			<div className="flex items-center gap-6 text-[18px] tracking-[0.2em] text-white/40">
				<span className="flex-1 border-t border-white/20" />
				<span>LISTEN · WATCH · UNDERSTAND</span>
				<span className="flex-1 border-t border-white/20" />
			</div>
		</OGFrame>
	)
}
