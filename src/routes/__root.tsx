import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router"
import { useAudioUnlock } from "@/hooks/useAudioUnlock"
import { DefaultNotFoundComponent } from "../router"

import "../styles.css"
import { site } from "@/lib/site"

const criticalCss = `html,body{background:#000;margin:0;color:#f1efe8}`

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{
				charSet: "utf-8",
			},
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1",
			},
			{
				name: "theme-color",
				content: "#000000",
			},
			{
				title: site.name,
			},
			{
				name: "description",
				content: site.description,
			},
			{
				property: "og:title",
				content: site.name,
			},
			{
				property: "og:description",
				content: site.description,
			},
			{
				property: "og:url",
				content: site.url,
			},
			{
				property: "og:site_name",
				content: site.name,
			},
			{
				property: "og:locale",
				content: "en_US",
			},
			{
				property: "og:image",
				content: `${site.url}/og/home.png`,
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
				content: site.name,
			},
			{
				property: "og:image:type",
				content: "image/png",
			},
			{
				property: "og:type",
				content: "website",
			},
			{
				name: "twitter:card",
				content: "summary_large_image",
			},
			{
				name: "twitter:title",
				content: site.name,
			},
			{
				name: "twitter:description",
				content: site.description,
			},
			{
				name: "twitter:image",
				content: `${site.url}/og/home.png`,
			},
			{
				name: "twitter:url",
				content: site.url,
			},
		],
		links: [
			{
				rel: "icon",
				href: "/favicon.ico",
				sizes: "any",
			},
			{
				rel: "icon",
				type: "image/png",
				sizes: "32x32",
				href: "/favicon-32x32.png",
			},
			{
				rel: "icon",
				type: "image/png",
				sizes: "16x16",
				href: "/favicon-16x16.png",
			},
			{
				rel: "apple-touch-icon",
				sizes: "180x180",
				href: "/apple-touch-icon.png",
			},
			{
				rel: "manifest",
				href: "/site.webmanifest",
			},
			{
				rel: "preload",
				as: "font",
				type: "font/woff2",
				href: "/fonts/CommitMono-Variable.woff2",
				crossOrigin: "anonymous",
			},
		],
	}),

	shellComponent: RootDocument,
	notFoundComponent: DefaultNotFoundComponent,
})

function RootDocument({ children }: { children: React.ReactNode }) {
	useAudioUnlock()

	return (
		<html lang="en" style={{ backgroundColor: "#000000" }} suppressHydrationWarning>
			<head>
				<style dangerouslySetInnerHTML={{ __html: criticalCss }} suppressHydrationWarning />
				<HeadContent />
			</head>
			<body style={{ backgroundColor: "#000000", color: "#f1efe8" }} suppressHydrationWarning>
				{children}
				<Scripts />
			</body>
		</html>
	)
}
