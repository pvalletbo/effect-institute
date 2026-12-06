/**
 * Word normalization for DSL transcripts, glossary lookups and timing alignment.
 * Step triggers build on it in `./triggers`.
 *
 * @module
 */

/**
 * Normalize a word for comparison/matching.
 * Lowercases and strips common punctuation and brackets.
 */
export function normalizeWord(word: string): string {
	return word
		.toLowerCase()
		.replace(/[.,!?;:'"()[\]{}<>]/g, "")
		.trim()
}
