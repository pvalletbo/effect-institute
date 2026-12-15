import { createFileRoute } from "@tanstack/react-router"
import { ChapterPage } from "@/components/chapters/ChapterPage"
import { fetchChapterManifest } from "@/lib/content/delivery"
import { site } from "@/lib/site"
import type { ChapterManifest } from "@/lib/tooling/types"

/** Chapters with their own share image in `public/og/<chapter>.png` (see `bun run og`) */
const CHAPTER_OG_IMAGES = new Set<string>([])

export const Route = createFileRoute("/chapters/$chapter")({
	ssr: false,
	loader: async ({ params }): Promise<ChapterManifest | null> => {
		try {
			return await fetchChapterManifest(params.chapter)
		} catch {
			return null
		}
	},
	head: ({ params }) => {
		const chapterId = params.chapter
		const imageUrl = CHAPTER_OG_IMAGES.has(chapterId) ? `${site.url}/og/${chapterId}.png` : `${site.url}/og/home.png`

		return {
			meta: [
				{
					property: "og:image",
					content: imageUrl,
				},
				{
					property: "og:image:width",
					content: "1200",
				},
				{
					property: "og:image:height",
					content: "630",
				},
				{
					property: "og:image:alt",
					content: `${site.name}: ${chapterId}`,
				},
				{
					name: "twitter:image",
					content: imageUrl,
				},
			],
		}
	},
	component: ChapterRoute,
})

function ChapterRoute() {
	const { chapter } = Route.useParams()
	return <ChapterPage chapter={chapter} manifest={Route.useLoaderData()} />
}
