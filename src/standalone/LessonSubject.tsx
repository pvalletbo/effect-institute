import { embeddedLesson } from "./lesson"

/** What the lesson is about, in place of the site's footer links. A lesson about a pull request names it and its commit. */
export function LessonSubject({ className }: { className?: string }) {
	const { subject } = embeddedLesson()
	return subject ? <span className={className}>{subject}</span> : null
}
