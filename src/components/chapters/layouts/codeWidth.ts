import type { SectionData } from "@/atoms/narration"
import { tokensText } from "@/lib/animated-code/slideshow"

const TAB = 4

const lineLength = (line: string) => line.replace(/\t/g, " ".repeat(TAB)).length

/**
 * The longest line the section's code ever shows, in characters: over every frame of its animation
 * (each part at its longest rendering) and its static code. The stage sizes the code to it, so the
 * diagram gets the rest of the width.
 */
export function longestCodeLine(section: Pick<SectionData, "code" | "slideshowData">): number {
	let longest = 0
	for (const line of section.code.split("\n")) longest = Math.max(longest, lineLength(line))

	const template = section.slideshowData?.template
	if (!template) return longest
	for (const line of Object.values(template.lines)) {
		let length = 0
		for (const partId of line.partOrder) {
			const part = line.parts[partId]
			if (!part) continue
			let partLength = lineLength(tokensText(part.tokens))
			for (const tokens of Object.values(part.versions ?? {})) {
				partLength = Math.max(partLength, lineLength(tokensText(tokens)))
			}
			length += partLength
		}
		longest = Math.max(longest, length)
	}
	return longest
}
