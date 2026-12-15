/**
 * Builds the player of single-file lessons into one script and one stylesheet, for `bun narrate export` to inline.
 * The player is the same for every lesson; the lesson itself is data in the page.
 */
import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import viteReact from "@vitejs/plugin-react"
import { defineConfig } from "vite"

const standalone = (file: string) => path.join(import.meta.dirname, "src/standalone", file)

export default defineConfig({
	// Nothing is served: fonts are inlined by the exporter
	publicDir: false,
	define: {
		"import.meta.env.VITE_STANDALONE": JSON.stringify("true"),
	},
	resolve: {
		tsconfigPaths: true,
		alias: [
			{ find: /^@tanstack\/react-router$/, replacement: standalone("router.tsx") },
			{ find: /^(@\/sounds|\.)\/AppSounds$/, replacement: standalone("silentSounds.ts") },
			{ find: /^@\/lib\/visual-effect\/sounds\/TaskSounds$/, replacement: standalone("silentSounds.ts") },
		],
	},
	plugins: [tailwindcss(), viteReact()],
	build: {
		outDir: ".authoring/player",
		emptyOutDir: true,
		cssCodeSplit: false,
		modulePreload: false,
		rolldownOptions: {
			input: standalone("main.tsx"),
			output: {
				format: "iife",
				codeSplitting: false,
				entryFileNames: "player.js",
				assetFileNames: "player[extname]",
			},
			// import.meta.url is only read by code for loading chunks, and there are none
			checks: { emptyImportMeta: false },
		},
	},
})
