/**
 * True in the single-file lesson build (`bun narrate export`): one chapter in one HTML page, with no server and
 * no other pages to go to, usually inside a sandboxed frame. See `docs/pr-lessons.md`.
 */
export const STANDALONE: boolean = import.meta.env.VITE_STANDALONE === "true"
