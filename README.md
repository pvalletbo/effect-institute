# Code Walkthroughs

Voice-narrated, semi-interactive walkthroughs of code. Code on the right changes in step with the narration on the left, word by word. Use it to explain a change you made, a service you built, or how the parts of a system fit together.

Code can be highlighted as TypeScript, Kotlin, Rust, Java, Swift, Go, Python, SQL, Bash, Dockerfile, YAML, TOML or JSON (see [Code language](#code-language)), and sections can show animated architecture diagrams next to the code (see [Architecture diagrams](#architecture-diagrams)).

On phones the same chapters play in a phone player: one visual at a time in portrait (the diagram or the code, whichever the narration is animating), both side by side in landscape, and a caption with the sentence being spoken (see [On phones](#on-phones)).

No accounts, no database, and no API keys are needed to run, study, test or build it. The site deploys as a Cloudflare Worker that serves static files. Narration can be generated on your own machine with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), which needs no key. An ElevenLabs key is optional and only used by the local authoring tools, if you want automatic word timings for your recordings or ElevenLabs voices.

Built with TanStack Start, React, Cloudflare Workers, Shiki and Tone.js. The app's own code is written with the Effect v4 TypeScript library and `@effect/atom-react`.

## 1. Quickstart

Requires [Bun](https://bun.sh).

```bash
bun install
bun dev            # http://localhost:3210
```

On startup, Vite compiles the lesson DSL in `content/` into `.authoring/content/` and watches `content/**/*.ts`. Saving a lesson file rebuilds its chapter and updates the open page without a full reload. Progress and custom hotkeys are stored in the browser's `localStorage`.

The checks CI runs, none of which need a key:

```bash
bun run typecheck
bun run lint
bun run test
bun run build
```

To record, generate or process narration you also need [ffmpeg](https://ffmpeg.org) on your `PATH` (macOS: `brew install ffmpeg`, Debian/Ubuntu: `apt install ffmpeg`). Generating it with Kokoro also needs [uv](https://docs.astral.sh/uv/getting-started/installation/).

## 2. Repository map

```text
content/                    Lesson DSL: one folder per chapter, index.ts lists its sections
  example/                  Sample Kotlin and Rust chapter (a draft; delete it once you have your own)
  threads-to-tokio/         Rust lesson with architecture diagrams: threads to Tokio tasks (a draft)
  changelog.ts              The /changelog page
assets/audio/<chapter>/     Narration audio, one <section>.webm per section
public/content/             Published build output, served by the Worker
  <chapter>/<section>.timings.json   Word timings for each section's audio
recordings/                 Raw takes from the recording bar (gitignored)
backups/                    Audio replaced by a new take (gitignored)
docs/animation-*.md         DSL reference: primitives, flow steps, patterns
docs/architecture-diagrams.md   Architecture diagram DSL reference
docs/review-guides.md       Linking a lesson to the files of a pull request
docs/pr-lessons.md          Putting a lesson on a pull request, from your machine or CI
.claude/skills/pr-lesson/   Teaches a coding agent to write one
src/
  authoring/                Dev-only authoring tools (never in the production build)
    core/                   Timing alignment and estimation, speech planning (pure, unit tested)
    server/                 ElevenLabs and Kokoro clients, ffmpeg pipeline, narration service, dev endpoints
    client/                 Recording bar and context menu actions, lazy-loaded in dev
  backend/services/         Course compiler (CourseService) used by the CLI and dev server
  components/chapters/      Chapter page: layouts, cursor, code panel, progress
  components/narrated/      Step-driven interactive demos and their registry
  lib/animated-code/        Code animation ADT, flow compiler, stability checks
  lib/architecture/         Architecture diagram DSL and layout engine
  lib/content/              section/group/chapter DSL and compiler
  lib/neo-code-block/       Morphing, Shiki-highlighted code renderer
  lib/tooling/              The bun narrate CLI
  lib/site.ts               Site name, description, URL and repository link
  standalone/               Lessons as one HTML file: page, embedded player, pitch-preserving speed
  routes/                   TanStack Start routes
  worker.ts                 Cloudflare Worker entry (serves /content/* with byte ranges)
scripts/kokoro/             Runs the Kokoro-82M model (Python, run by uv from a lock file)
scripts/deploy/             Guarded Cloudflare deploy
scripts/check-dist/         Fails the build if authoring code reaches dist/
scripts/publish-lesson/     Puts an exported lesson on its pull request (no dependencies; run by CI)
```

Which files you edit and which the tools write:

| Kind | Paths | Committed | Written by |
| --- | --- | --- | --- |
| Hand-written | `content/**/*.ts`, `src/**`, `docs/**` | yes | you |
| Narration audio | `assets/audio/<chapter>/<section>.webm` | yes | recording bar, `narrate record`, `narrate generate`, or you |
| Word timings | `public/content/<chapter>/<section>.timings.json` | yes | `narrate record`, `align`, `generate` |
| Published build | `public/content/**` (manifests, hashed `.json` and `.webm`) | yes | `bun narrate build --published` (part of `bun run build`) |
| Dev build | `.authoring/content/**` | no | `bun dev`, `bun narrate build` |
| Local scratch | `recordings/`, `backups/`, `.env` | no | the authoring tools, you |

## 3. Create your own lesson

### Step 1: Scaffold a section

```bash
bun narrate new my-chapter/my-section
```

This writes `content/my-chapter/my-section.ts` with a working example and, because the chapter is new, `content/my-chapter/index.ts` marked `draft: true`, then builds the chapter. Draft chapters show up in `bun dev` but are left out of the published site. Use `--title "..."` for the chapter title and `--group <id>` for the group the section goes in. If the chapter already exists, `new` writes only the section file and prints the import to add to that chapter's `index.ts`.

### Step 2: Write the code animation and the flow

A section is a transcript plus the code it narrates. The scaffold looks like this:

```ts
import { line, on, section, slot, stack } from "@/lib/content"

export const mySection = section("my-section", {
	// The code is highlighted as TypeScript unless you set language: "kotlin", "rust", "go", "python", ...
	// (or set it once for the whole chapter in its index.ts).
	transcript: `
		Every section starts with a transcript, written in Markdown.
		When the narration reaches the word **greet**, the code on the right changes.
		Steps fire on spoken words, so edit the transcript and the flow together.
	`,

	code: {
		animation: stack(
			line("import", 'import { greet } from "./greet"'),
			line("blank", ""),
			line("program", [
				"const message = greet(",
				slot("message", { short: '"hi"', long: '"hello, world"' }),
				")",
			]),
			slot.optional("run", line("run", "console.log(message)")),
		),
		flow: [
			on("greet").slots({ message: "long" }).focus("program"),
			on("flow").slots({ run: "shown" }).at("console.log", (t) => t.cursor()),
		],
	},
})
```

- `stack(...)` stacks lines vertically. `line(id, content)` is one line with a stable ID; the renderer tracks lines by ID, so keep IDs stable across edits.
- `slot(name, { value: content, ... })` is a choice point inside a line. The first value is the default. `slot.optional(name, content)` starts hidden and appears when set to `"shown"`.
- `on("word")` starts a step when the narration reaches that word. `.slots({...})` changes slot values (they persist to later steps), `.focus(...lineIds)` dims the other lines, and `.at(pattern, (t) => t.cursor())` annotates matching code.
- Keep text that every slot value shares outside the slot, as `"const message = greet("` is above. The renderer then morphs only the part that changes.

Sections can also drive an interactive component instead of, or next to, code: `component: { name, base, flow }`, where `flow` uses `on("word").state({...})`. Components live in `src/components/narrated/` and must be added to `componentRegistry.ts` and to the list in `src/lib/content/narrated-components.ts`. The ones that ship are `ArchitectureDiagram` (below), `KeyboardDiagram`, `WelcomeControls` and `WelcomeFeedback`.

#### Architecture diagrams

To explain a system rather than a line of code, give the section an architecture diagram. Build it from nodes, groups and edges, then drive it from the narration like code: spotlight parts, mark them blocked or active, send a packet along a path, move a task from one group to another, or switch to an "after" view where shared elements morph into place.

```ts
import { arch, section } from "@/lib/content"

const service = arch.diagram(
	arch.view(
		arch.row(
			arch.node("client", "Client", { kind: "client" }),
			arch.node("api", "API"),
			arch.node("db", "Postgres", { kind: "database" }),
		),
		[arch.edge("client", "api"), arch.edge("api", "db")],
	),
)

export const overview = section("overview", {
	transcript: `Requests reach the **API**, which writes to **Postgres**.`,
	component: service.flow([
		service.on("API").focus("api").send("client", "api"),
		service.on("Postgres").status("db", "active").send("api", "db"),
	]),
})
```

Element IDs are type-checked, and the build fails on steps that reference something not in view. The full reference is [`docs/architecture-diagrams.md`](docs/architecture-diagrams.md); `content/threads-to-tokio/` is a complete five-section lesson that uses it.

#### How it plays

A chapter plays as one: when a section ends, the next one starts by itself, and the progress bar is the chapter's timeline, each section as long as its narration. Nothing changes in how you write a lesson, but it helps to know what the viewer sees.

On desktops and tablets the narration isn't shown as text. The section's code is on the left, as wide as its longest line needs (at most half the stage), and its diagram fills the rest; a section without code gives its diagram the whole stage. Under them, a caption shows the sentence being spoken with the current word lit (the CC button hides it), and the section's files are listed under the diagram. The layout is `src/components/chapters/layouts/DesktopLayout.tsx`.

#### On phones

Phones get their own player: any viewport narrower than 768 px, or a touch screen whose shorter side is under 768 px (so a phone in landscape too; iPads keep the desktop layout). Nothing changes in how you write a lesson, but it helps to know how it plays:

- **Portrait shows one visual at a time.** A section with a diagram and code shows whichever one stepped last. When both step on the same word, the player switches to the one that wasn't showing, so a section that always steps both on the same words alternates between them; give each visual its own trigger words where you want the viewer to see a particular change. A visual stays at least about a second before the next switch. Viewers can tap the visual or the Diagram/Code switch to pick one; their choice holds until the narration next switches on its own, or the section changes.
- **Landscape shows both side by side.**
- **A caption, as on desktop**: the sentence being spoken, cut into one or two lines, with the current word lit. The CC button hides it.
- **Playback starts from a tap** (iOS needs a user gesture). Previous and next keep playing.
- **The review guide is a bottom sheet**, behind the top bar's diff button when the chapter has one ([`docs/review-guides.md`](docs/review-guides.md)).

The logic is in `src/components/chapters/phone/` (`visualSchedule.ts` decides the visual, `captions.ts` cuts the cues) and the layout in `src/components/chapters/layouts/PhoneLayout.tsx`. To preview it, open a chapter with your browser's device toolbar set to a phone.

#### Code language

Code is highlighted as TypeScript unless you say otherwise. Set `language` on a section, or once on a chapter (a section's own setting wins):

```ts
export const timeoutFix = section("timeout-fix", {
	language: "kotlin",
	transcript: `...`,
	code: { animation: stack(/* ... */), flow: [/* ... */] },
})

export default chapter("couriers", "Courier service", [/* sections or groups */], { language: "rust" })
```

Supported values are `"typescript"`, `"kotlin"`, `"rust"`, `"java"`, `"swift"`, `"go"`, `"python"`, `"sql"`, `"bash"`, `"dockerfile"`, `"yaml"`, `"toml"` and `"json"`. Each language has one name: write `"bash"` for shell scripts and `"yaml"` for `.yml` files (there are no aliases such as `"sh"` or `"yml"`). `content/example/` has one Kotlin and one Rust section to copy from. To add another language, add its name to `codeLanguages` and its Shiki grammar to `grammars` in `src/lib/animated-code/animation/compile/highlight.ts`, and a sample to `highlight.test.ts` (it checks the grammar works with Shiki's JavaScript regex engine). Highlighting runs only in `bun narrate build`: grammars are not part of the site's bundle.

The full reference is in [`docs/animation-dsl.md`](docs/animation-dsl.md), [`docs/animation-flow.md`](docs/animation-flow.md) and [`docs/animation-patterns.md`](docs/animation-patterns.md).

### Step 3: Verify from the CLI

```bash
bun narrate words -c my-chapter my-section    # transcript words with indices and #nth counts
bun narrate steps -c my-chapter my-section    # every step's code, what changed, and annotation targets
bun narrate build my-chapter                  # compile the chapter; fails on unknown words, slots or lines
```

`steps` prints each frame of the animation in trigger order, with `Δ` marking slot changes and a stability warning when a slot's values share text that should move outside the slot. For architecture diagrams it prints a `Diagram:` line saying what each step changes. If a word appears more than once, trigger on a phrase (`on("then we check")`), or `words` shows which occurrence (`#2`, `#3`) a step should target and `words --find "<word or phrase>"` marks every match; see `docs/animation-flow.md` for phrases, `nth` and `after`.

To see a section before it has narration, run `bun dev` and open `http://localhost:3210/debug/storyboard`. Pick a chapter and section, then step through the code and component together with ← and →. Add `&all=true` to the URL to see every step at once.

### Step 4: Add narration

Every published section needs an audio file and word timings. Pick one of three ways. All of them write `assets/audio/<chapter>/<section>.webm` and `public/content/<chapter>/<section>.timings.json`, then rebuild the chapter. If the rebuild fails, the previous audio and timings are restored.

**A. Record your own voice in the browser.** Needs ffmpeg. An ElevenLabs key is optional.

```bash
bun narrate record -c my-chapter my-section   # prints the URL and shortcuts below
bun dev
```

Open `http://localhost:3210/chapters/my-chapter?section=my-section`. The bottom bar of the code panel shows the recorder (development only).

| Key | Action |
| --- | --- |
| Ctrl+R | Start recording, or restart the take |
| Enter | Stop, process and save |
| Esc | Discard the take |
| Ctrl+D | Debug mode: list earlier takes for the section and reuse one |

The raw take is kept in `recordings/<chapter>/<section>/`. It is processed with ffmpeg and, if `ELEVENLABS_API_KEY` is set, aligned to the transcript. Without a key the timings are estimated from the take's length so you can hear it and watch the steps fire right away; the bar says so, and you can align later with `bun narrate align`. The browser asks for the microphone only when you press Ctrl+R.

**B. Generate narration with text-to-speech.** Needs ffmpeg. Both engines return word timings with the audio, so nothing has to be aligned. Generating replaces existing audio (the old file is copied to `backups/`). `--all` generates every section in the chapter that has no audio yet. In `bun dev` you can also right-click a section and choose "Generate audio".

With **Kokoro-82M**, on your own machine. No key and no cost; needs [uv](https://docs.astral.sh/uv/getting-started/installation/).

```bash
bun narrate generate -c my-chapter my-section --provider kokoro
```

The first run downloads the model and its Python environment (about 650 MB, kept in the Hugging Face and uv caches); after that it needs no network. It runs on the CPU and takes about as long as the narration lasts. The default voice is `af_heart`; set `KOKORO_VOICE` or pass `--voice` for another [English voice](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) (`af_*` and `am_*` are American, `bf_*` and `bm_*` British). Code is spoken as words: `thread::spawn` is read "thread spawn". Transcripts are sent to the model in groups of sentences, with a pause between paragraphs. After editing a transcript, generate the section again.

With **ElevenLabs**, using your own key. Costs ElevenLabs credits.

```bash
cp .env.example .env    # then set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID
bun narrate generate -c my-chapter my-section --provider elevenlabs
```

`--voice <id>` and `--model <id>` override the settings; the default model is `eleven_v4`.

Without `--provider`, `generate` uses `AUTHORING_TTS_PROVIDER` from `.env`, else ElevenLabs if its key is set, else Kokoro.

**C. Bring your own audio.**

```bash
bun narrate record -c my-chapter my-section --file path/to/take.wav
```

This runs any file ffmpeg can read through the same processing as a browser take, and aligns it if a key is set. If you already have a finished Opus `.webm`, put it at `assets/audio/<chapter>/<section>.webm` and align it as is:

```bash
bun narrate align -c my-chapter my-section
```

`align` needs `ELEVENLABS_API_KEY`. Run it again whenever you edit a transcript without re-recording: changed words make the old timings stale, and until they are fixed the section's highlighting and steps no longer follow the audio.

**Audio processing.** Recorded and imported takes are converted to mono 48 kHz, high-passed at 80 Hz, trimmed of silence at both ends, gently compressed, normalized with two-pass EBU R128 `loudnorm` to -16 LUFS and -1 dBTP, lightly de-essed, and encoded as Opus at 64 kbps in WebM with cues at the front so byte-range seeking works, the same format and loudness as the committed lesson audio. Generated speech only gets the loudness normalization and encoding. To use your own clean-up chain, set `AUTHORING_AUDIO_CHAIN_CMD` in `.env` to a shell command that reads `$AUTHORING_AUDIO_IN` and writes `$AUTHORING_AUDIO_OUT` (both WAV); it runs on every take before compression and loudness normalization.

**Check everything:**

```bash
bun narrate doctor
```

`doctor` reports whether ffmpeg, uv and each setting are available (presence only, never values) and lists sections with no audio, no timings, estimated timings, or timings made for an older transcript. It exits with an error only for problems in published sections that would break `bun run build` or the live site.

### Step 5: Publish and deploy your fork

1. Remove `draft: true` from the chapter (or from a group) once every section in it has audio.
2. Build. `bun run build` runs `bun narrate build --published` (writes `public/content/` and fails if a published section has no audio), then `vite build`, then the check that no authoring code reached `dist/`.

   ```bash
   bun narrate doctor
   bun run build
   ```

3. Commit the lesson source, its `assets/audio/` files and the regenerated `public/content/`.

The site deploys to a Cloudflare Worker named `code-walkthroughs` (`code-walkthroughs-dev` for the dev target), served on workers.dev only.

> **Internal code:** a workers.dev URL is public. If your lessons show code that isn't public, put the Worker behind [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/policies/access/), or don't deploy and run `bun dev` locally.

To change the names or serve your own domain:

- `wrangler.jsonc`: the top-level `name` (dev) and `env.production.name` and `routes`.
- `scripts/deploy/targets.ts`: `PRODUCTION_WORKER`, `PRODUCTION_CONFIRMATION`, and the worker names and route patterns in `TARGETS`, so the deploy guard accepts your config.
- `.github/workflows/deploy.yml`: the `CONFIRM_PRODUCTION_DEPLOY` value, to match your `PRODUCTION_CONFIRMATION`.

Check the build and config without uploading anything:

```bash
bun scripts/deploy/cf-deploy.ts production --dry-run
```

The Deploy workflow is off until you opt in: set the repository variable `CLOUDFLARE_DEPLOY` to `true`, and add two secrets to the repository's `production` environment: `CLOUDFLARE_API_TOKEN` (an API token with permission to edit Workers) and `CLOUDFLARE_ACCOUNT_ID`. It then runs on every push to `main` and on manual runs; it typechecks, tests, builds and deploys. To deploy from your machine, run `bunx wrangler login`, then `bun run cf:deploy` with `CONFIRM_PRODUCTION_DEPLOY=code-walkthroughs`. The site needs no runtime secrets: ElevenLabs settings are only read by the local tools and are never deployed.

### Put a lesson on a pull request

A lesson can also go straight to the pull request it explains, as one HTML file in GitHub's Artifacts tab, with no site to deploy:

```bash
bun narrate export my-chapter
bun narrate publish my-chapter
```

Pushing a `lesson/<chapter>` branch does the same in CI, narration included, and `/pr-lesson <url>` has Claude Code write the lesson. See [`docs/pr-lessons.md`](docs/pr-lessons.md).

### Rename the site

The name, badge words, description, canonical URL and repository link all come from `src/lib/site.ts`. After changing them, also update `public/site.webmanifest` and the sitemap URL in `public/robots.txt`, then regenerate the share image with `bun run og` (it needs Playwright's Chromium: `bunx playwright install chromium`).

## 4. Guide for coding agents

Read [`docs/animation-dsl.md`](docs/animation-dsl.md), [`docs/animation-flow.md`](docs/animation-flow.md) and [`docs/animation-patterns.md`](docs/animation-patterns.md) before editing `content/**`, and [`docs/architecture-diagrams.md`](docs/architecture-diagrams.md) before adding a diagram. To write a lesson about a pull request, follow [`.claude/skills/pr-lesson/SKILL.md`](.claude/skills/pr-lesson/SKILL.md).

Hard invariants:

1. Lessons are `content/**/*.ts`. Never hand-edit `public/content/**`, `.authoring/**` or `*.timings.json`; they are generated by `bun narrate build` and the narration commands.
2. Give every line that changes a stable `line("id", ...)`, and keep text shared by all of a slot's values outside the slot, so code morphs instead of crossfading.
3. Every `on("word")` or `on("a phrase")` must match the transcript and every annotation pattern must match the code. Run `bun narrate steps -c <chapter> <section>` and fix every warning; the build rejects unknown words, slots and line IDs.
4. Editing a transcript invalidates its timings. Say so when you change narrated text: the author must re-record, generate the section again, or run `bun narrate align -c <chapter> <section>` with their key. `bun narrate doctor` lists stale sections.
5. Keep new chapters and groups `draft: true` until every section has audio; the published build fails on a published section without audio.
6. Authoring code lives in `src/authoring/` and must never reach production. `src/worker.ts`, routes and app components may only reach it through a dev-only lazy import written as a ternary on `import.meta.env.DEV`, both where it is defined and where it is rendered:

   ```tsx
   const AuthoringBar = import.meta.env.DEV ? lazy(() => import("@/authoring/client").then((m) => ({ default: m.AuthoringBar }))) : null
   // ...
   {import.meta.env.DEV && AuthoringBar ? <Suspense fallback={null}><AuthoringBar ... /></Suspense> : null}
   ```

   An `if (import.meta.env.PROD) return` without an `else` is not removed by the bundler. `bun run build` fails if `dist/` contains `__authoring`, `api.elevenlabs.io`, `ELEVENLABS` or `KOKORO`. The dev endpoints refuse cross-site requests: keep sending the `X-Authoring: 1` header from `src/authoring/client/api.ts` for every POST.
7. Nothing may need a key at startup, in tests, or in the build. Settings are read only when an ElevenLabs or Kokoro call runs. Tests use a mocked HTTP client and a mocked Kokoro runner; they never call ElevenLabs, start uv or download the model. After editing the dependencies in `scripts/kokoro/speak.py`, run `uv lock --script scripts/kokoro/speak.py`.

Fast verification loop after editing a lesson:

```bash
bun narrate steps -c <chapter> <section>
bun narrate build <chapter>
bun run typecheck
bun run test
bun run lint
```

Before finishing, also run `bun narrate doctor` and `bun run build`. `bun run fix` applies the formatter (tabs, no semicolons).

## 5. CLI reference

Commands that work on a section take the chapter as `-c <chapter>` (default `example`) and the section as the argument. `bun narrate <command> --help` lists every flag.

| Command | What it does | Needs |
| --- | --- | --- |
| `bun narrate new <chapter>/<section> [--title ...] [--group <id>]` | Scaffold a section, and a draft chapter if the chapter is new | nothing |
| `bun narrate words -c <chapter> <section> [--find "<ref>"]` | Transcript words with indices, `#nth` counts and timings; `--find` marks where a word or phrase matches | nothing |
| `bun narrate steps -c <chapter> <section>` | Every animation step: code, slot changes, annotation targets, stability warnings | nothing |
| `bun narrate read <chapter> [--include-code]` | A chapter's transcripts and IDs (and starting code) for review | nothing |
| `bun narrate stats -c <chapter> [--all]` | Word counts and durations per section | nothing |
| `bun narrate build [chapter] [--published]` | Compile lessons to `.authoring/content/`, or with `--published` the non-draft course to `public/content/` | nothing |
| `bun narrate record -c <chapter> <section>` | Print how to record in the browser | nothing |
| `bun narrate record -c <chapter> <section> --file <audio>` | Process an audio file as the section's narration; align it if a key is set, otherwise estimate timings | ffmpeg (key optional) |
| `bun narrate align -c <chapter> <section>`, `--all` | Align existing audio to the current transcript | `ELEVENLABS_API_KEY` |
| `bun narrate generate -c <chapter> <section> [--provider kokoro\|elevenlabs] [--voice <id>] [--model <id>]`, `--all` | Generate narration and timings; `--all` covers sections without audio | ffmpeg, plus uv (Kokoro) or `ELEVENLABS_API_KEY` and a voice (ElevenLabs) |
| `bun narrate doctor` | Check ffmpeg, settings, and every section's audio and timings | nothing |
| `bun narrate export <chapter> [--bitrate 32k\|original]` | Write a chapter as one HTML file, voice included, to `.authoring/lessons/<chapter>/` | ffmpeg |
| `bun narrate publish <chapter> [--pr <url>]` | Put an exported lesson in its pull request's Artifacts tab | `gh`, signed in |

`record`, `align` and `generate` accept `--json`, which prints the result as one JSON line; the dev server uses it.

Other scripts:

| Command | What it does |
| --- | --- |
| `bun dev` | Dev server on port 3210 with live lesson rebuilds and the recording tools |
| `bun run build` | Published content, Worker bundle, and the dist check |
| `bun run test` / `typecheck` / `lint` / `fix` | Vitest; TypeScript 7 through `effect-tsgo`, which adds Effect diagnostics; Biome check; Biome format and fix |
| `bun scripts/deploy/cf-deploy.ts production --dry-run` | Build and check the production deploy without uploading |

## License

[MIT](./LICENSE). Keep the `LICENSE` file, with its copyright notice, in the repository and in any copy you distribute.
