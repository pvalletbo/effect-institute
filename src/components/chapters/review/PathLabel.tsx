import { Fragment } from "react"
import { splitPath } from "@/lib/content/review-format"
import { cn } from "@/lib/utils"

interface PathLabelProps {
	path: string
	/** Directories kept before the file name; deeper ones collapse to `…/` */
	keepDirs?: number
	/** Brighter file name, e.g. in the review guide */
	strong?: boolean
	className?: string
}

/** A path with a dim directory and a bright file name, wrapping after slashes rather than inside names. */
export function PathLabel({ path, keepDirs, strong = false, className }: PathLabelProps) {
	const { dir, name } = splitPath(path, keepDirs)
	const segments = dir.split("/").slice(0, -1)

	return (
		<span className={cn("min-w-0 [overflow-wrap:anywhere]", className)}>
			<span className="text-white/40">
				{segments.map((segment, index) => (
					<Fragment key={index}>
						{segment}/<wbr />
					</Fragment>
				))}
			</span>
			<span className={strong ? "text-white/90" : "text-white/80"}>{name}</span>
		</span>
	)
}
