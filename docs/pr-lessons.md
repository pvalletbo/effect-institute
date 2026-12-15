# PR Lessons

A lesson about a pull request can live on the pull request itself: as an HTML artifact in its **Artifacts** tab, one file with the player, the lesson and the voice inside. Reviewers select Preview and watch it before they read the diff. There is nothing to host.

Pull request artifacts are in public preview on github.com. Everyone who wants to see the tab turns it on for their own account: profile picture → Feature preview → Pull Request Artifacts.

## Example

```ts
// content/orders-42/index.ts
export default chapter("orders-42", "Deadlines for order lookups", [lookup, retries], {
	draft: true, // stays off the published site
	generated: true, // an agent wrote it, and the player says so
	source: {
		pullRequest: "https://github.com/acme/orders/pull/42",
		commit: "1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d", // the pull request's head when you wrote the lesson
	},
	reviewOrder: [{ path: "src/orders/handler.ts", note: "Where the deadline applies" }],
})
```

```bash
bun narrate generate -c orders-42 --all --provider kokoro
bun narrate export orders-42     # .authoring/lessons/orders-42/lesson.html: open it in a browser to check it
bun narrate publish orders-42    # needs the GitHub CLI, signed in
```

`export` takes any chapter, with or without a pull request, and fails if a section has no narration or its transcript changed since. `publish --pr <url>` overrides the chapter's `source`. Publishing again replaces the lesson.

Sections' `files` and the `reviewOrder` become links into the diff; see [review guides](review-guides.md).

## From an agent

`.claude/skills/pr-lesson/` teaches a coding agent the whole job. In Claude Code, from this repository:

```text
/pr-lesson https://github.com/acme/orders/pull/42
```

It reads the pull request, writes the chapter, checks it, and pushes it as a branch for CI to finish.

## In CI

Pushing a branch named `lesson/<chapter>` runs two workflows:

1. **Build lesson** generates the narration with Kokoro for sections that have no audio, and exports the page. Lesson code runs here, and an agent may have written it after reading an untrusted diff, so this job has no secrets and a read-only token.
2. **Publish lesson** takes the page and puts it on the pull request. It always runs the default branch's version, so a lesson branch can't change it, and it never runs lesson code.

Both files have to be on the default branch first. Lesson branches don't need to be merged; delete them when you like.

| To publish to | Set in this repository |
| --- | --- |
| Its own pull requests | Nothing |
| Other repositories' pull requests | The secret `LESSON_PR_TOKEN`, a fine-grained token with read and write access to pull requests in those repositories, and the variable `LESSON_REPOSITORIES`, their `owner/repo` names separated by commas. Lessons can't publish anywhere else, whatever their `source` says. |

> **Private code:** a lesson quotes the code it explains. If this repository is public, so are its lesson branches and their build results. Make it private before pushing a lesson about private code, or run the three commands above on your machine instead.

## What GitHub's preview allows

GitHub shows HTML artifacts in a sandboxed frame and doesn't document its rules. These come from [someone's test of issue artifacts](https://github.com/wk-j/krypton/issues/31) in December 2026. Pull request artifacts appear to use the same viewer: [GitHub's own recipe](https://github.com/github/pr-artifacts-getting-started) for them has no `<script>` either, only inline handlers.

| The preview | The lesson |
| --- | --- |
| Opens as source, until you select Preview | Starts with a comment that says so, then its transcript |
| Doesn't run `<script>` elements, but runs inline event handlers | An image's `onload` starts the player (`src/standalone/page.ts`) |
| Blocks audio and video elements, even with embedded data | Decodes the voice with Web Audio, and changes its speed without changing its pitch (`EmbeddedAudioPlayer.ts`, `timeStretch.ts`) |
| Has no `localStorage` | Keeps speed, volume and progress until the page closes |
| Can't open links | Copies the link and says so |
| Has no network and no workers | Embeds everything, and leaves out the interface sounds |
| Loads every version of an artifact, and was [reported](https://github.com/orgs/community/discussions/210917) to fail at 34 versions of 200 KB | `publish` deletes the earlier artifact instead of adding a version |
| Lists, by default, only artifacts tied to the pull request's latest commit or to none | The artifact isn't tied to a commit. The player names the one it describes. |

If the player can't start, the transcript stays readable. When a lesson misbehaves on GitHub but works in a browser, look for a blocked request in the console first: the rules may have changed.

## Size

The player is about 1.2 MB, and each minute of narration adds about 330 KB at the default 32 kbps, so a five-minute lesson is close to 3 MB. GitHub documents no limit. Its own recipe refuses to embed more than 4 MB, so `export` warns beyond that. `--bitrate 24k` makes the narration about 20% smaller.
