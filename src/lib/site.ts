/**
 * Site identity. Change these to rebrand the site; everything user-facing reads from here.
 *
 * Also update, when you deploy under your own name or domain:
 * - `wrangler.jsonc` and `scripts/deploy/targets.ts` (worker names and routes)
 * - `public/site.webmanifest` and `public/robots.txt`
 * - the favicons in `public/` and the share images in `public/og/` (`bun run og`)
 *
 * @module
 */

export const site = {
	/** Shown in the nav bar, page titles and share cards */
	name: "Code Walkthroughs",
	/** The two words around the rotating badge (kept short so they fit the ring) */
	badgeWords: ["CODE", "WALKTHROUGHS"] as const,
	/** One-line description for search results and share cards */
	description: "Narrated, interactive walkthroughs of the code we build.",
	/** Canonical origin once deployed, without a trailing slash (used for share-card and sitemap URLs) */
	url: "https://walkthroughs.example.com",
	/** Source repository, linked from the header and the feedback widget */
	repoUrl: "https://github.com/pvalletbo/effect-institute",
} as const
