# Review Guides

A lesson about a pull request can lead into the review itself: each section lists the files it talks about, with links to those lines in the diff, and the chapter suggests an order for reading the diff, with a note per file. Engineers watch the lesson to get oriented, then follow the guide through the change.

## Example

```ts
// content/orders-42/lookup.ts
export const lookup = section("lookup", {
	transcript: `The handler now gives the lookup a **deadline** ...`,
	code: lookupCode,
	files: [
		{ path: "src/orders/handler.ts", lines: [40, 58], note: "The deadline" },
		{ path: "src/orders/handler.ts", lines: [31, 44], side: "old", note: "The old unbounded call" },
		"src/orders/config.ts",
	],
})

// content/orders-42/index.ts
export default chapter("orders-42", "Deadlines for order lookups", [lookup, retries], {
	source: { pullRequest: "https://github.com/acme/orders/pull/42" },
	reviewOrder: [
		{ path: "src/orders/config.ts", note: "Start with the new setting and its default" },
		{ path: "src/orders/handler.ts", note: "Where the deadline applies" },
		{ path: "src/orders/handler.test.ts", note: "The timeout cases" },
	],
})
```

## Options

### `files` (section)

The files the section talks about, in the order the section brings them up. Each entry is a path, or an object:

| Field | Meaning |
| --- | --- |
| `path` | Relative to the repository root: `src/orders/handler.ts`. No leading `/`, `./`, `..` or `\`. For a renamed file, use its new path. |
| `lines` | One line (`12`) or an inclusive range (`[12, 40]`). Lines count from 1. |
| `side` | `"new"` (default): `lines` count in the code after the change. `"old"`: in the code before it, for removed or rewritten code. |
| `note` | A few words shown next to the file. |

The same file can appear more than once with different lines.

### `source` (chapter)

Where the files live, so they can be linked:

- `{ pullRequest: "https://github.com/<owner>/<repo>/pull/<n>" }`: links go to the pull request's diff. Add `commit`, the full SHA of its head when you wrote the lesson, to say which version the lesson describes; [exported lessons](pr-lessons.md) show it.
- `{ repository: "https://github.com/<owner>/<repo>", ref: "<sha or branch>" }`: links go to the files at that commit or branch. Prefer a commit SHA, so lines don't drift.

Without a source the player shows plain paths. Other hosts that use GitHub's URL scheme (GitHub Enterprise) work too.

### `reviewOrder` (chapter)

`[{ path, note }]`: the suggested order for reading the diff. It may include files no section narrates, like tests or config. Files that sections list but the order leaves out are added at the end, in chapter order. Without a `reviewOrder` the guide lists the sections' files in the order they first appear.

## Links

| Source | File | Lines |
| --- | --- | --- |
| Pull request | `<pr>/files#diff-<sha256 of path>` | `…R12`, `…R12-R40`; `L` instead of `R` for `side: "old"` |
| Repository | `<repo>/blob/<ref>/<path>` | `#L12`, `#L12-L40` |

GitHub names each file in a pull request diff `diff-` followed by the SHA-256 hex digest of its path, and each line `diff-<digest>R<n>` (new code) or `diff-<digest>L<n>` (old code). These are element IDs in the pull request's "Files changed" page, so a link scrolls to the line. A range uses the form GitHub itself writes when you shift-click line numbers, and selects from the first line to the last. Only lines the diff shows have IDs: a range in unchanged code the diff collapses may open the file instead of the lines (see [Checking against the pull request](#checking-against-the-pull-request)). Repository links don't have that limit, and `side` doesn't apply to them.

Links are computed when the course builds, so the player doesn't hash anything.

## Validation

`bun narrate build` checks review guides without using the network:

- **Errors** (the build fails): a malformed `source`; a path that can't name a file (empty, absolute, `.`/`..` segments, backslashes, a trailing `/`); `lines` that aren't whole numbers from 1, or a range that ends before it starts; a path listed twice in `reviewOrder`.
- **Warnings**: a path a section lists that `reviewOrder` leaves out (when there is a `reviewOrder`); `side: "old"` with a repository source.
- **Fine**: a path in `reviewOrder` that no section lists.

### Checking against the pull request

The build can't know which files a pull request changed. To check, run:

```bash
bun src/lib/content/review-check-cli.ts <chapter>
```

It fetches the pull request's changed files with the GitHub CLI (`gh`, signed in for private repositories) and reports paths the pull request doesn't change, paths it renamed, and line ranges outside the lines its diff shows. It also lists changed files that `reviewOrder` leaves out. It exits 1 when it finds problems, 2 when it can't check (no `gh`, no access), and does nothing for chapters without a pull request source.

## In the player

On desktop, each section lists its files under its diagram (under its code when it has no diagram); a file opens its link in a new tab. The title bar's diff button shows the **review guide** in a panel over the left of the stage: the files in suggested order with their notes and links, and the sections that cover each one (`§2`), which jump to that section. Files the active section talks about are marked. The guide also opens by itself when the last section finishes, and Escape closes it.

On phones there's no transcript, so the top bar's diff button opens a bottom sheet instead: the current section's files under "This section", then the guide. Opening it pauses the narration, and closing it (the X, a tap above it, or a swipe down on its header) doesn't resume. It also opens by itself when the last section finishes. The sheet is `src/components/chapters/phone/PhoneReviewSheet.tsx`.

The pieces live in `src/components/chapters/review/` and work in any layout:

| Piece | Use |
| --- | --- |
| `SectionFiles` | `files={section.files}`; `inactive` dims it. Sized in `em`, so it follows the text around it. |
| `ReviewGuideList` | `guide`, `sections`, and optionally `activeSectionId`, `onSelectSection(index)` and `compact`. Fills its container's width; the container scrolls. |
| `useReviewGuide(chapterId)` | The chapter's guide from its manifest, or `null`. |
| `reviewGuideOpenAtom`, `useOpenReviewGuideAtChapterEnd(chapterId, enabled)` | Whether the guide shows, and opening it at the chapter's end. |

## Compiled data

- `SectionData.files`: `{ path, lines?: [start, end], side?: "old", note?, url? }[]`
- `ChapterManifest.reviewGuide`: `{ source?: { kind, url, label }, files: { path, note?, url?, sectionIds }[] }`, present when the chapter lists files or has a `reviewOrder`. `sectionIds` only names sections the build publishes.

Schemas: `ReviewFile`, `ReviewGuide` in `src/lib/tooling/types.ts`. Logic: `src/lib/content/review.ts`.
