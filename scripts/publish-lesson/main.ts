/**
 * Publish an exported lesson from CI:
 *
 *   bun scripts/publish-lesson/main.ts <dir>
 *
 * LESSON_REPOSITORIES limits where it may go: `owner/repo` names separated by commas or spaces. The lesson names its
 * own pull request, and in CI its source may be the work of an agent that read untrusted code.
 */
import { publishLesson } from "./publish"

const [dir] = process.argv.slice(2)
if (!dir) {
	console.error("Usage: bun scripts/publish-lesson/main.ts <dir>")
	process.exit(2)
}

try {
	const allowedRepositories = process.env.LESSON_REPOSITORIES?.split(/[\s,]+/).filter(Boolean)
	console.log(`✓ Published to ${publishLesson({ dir, allowedRepositories })}`)
} catch (error) {
	console.error(`error: ${error instanceof Error ? error.message : error}`)
	process.exit(1)
}
