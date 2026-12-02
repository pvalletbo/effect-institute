/**
 * Run a command-line tool (ffmpeg, uv) to completion.
 *
 * @module
 */
import { spawn } from "node:child_process"
import { Effect, Schema } from "effect"

export class ExecError extends Schema.TaggedError<ExecError>()("ExecError", {
	message: Schema.String,
}) {}

export interface Invocation {
	readonly command: string
	readonly args?: ReadonlyArray<string>
	/** Run command as a /bin/sh script instead of an executable. */
	readonly shell?: boolean
	/** Extra environment variables on top of the current environment. */
	readonly env?: Readonly<Record<string, string>>
	/** Text written to the process's stdin. */
	readonly stdin?: string
	/** Also copy the process's stderr to ours as it runs, e.g. to show download progress. */
	readonly echoStderr?: boolean
}

export interface Output {
	readonly stdout: string
	readonly stderr: string
}

export interface Tool {
	/** Name used in error messages */
	readonly label: string
	/** What to do when the executable is not on PATH */
	readonly installHint: string
}

/** The end of a failed process's stderr, from its last "error:" line when it printed one. */
export const failureDetail = (stderr: string): string => {
	const at = `\n${stderr}`.lastIndexOf("\nerror: ")
	return (at === -1 ? stderr : stderr.slice(at)).slice(-1500).trim()
}

/** Run a process to completion, collecting its output. Interrupting the effect kills the process. */
export const run = (invocation: Invocation, tool: Tool) =>
	Effect.callback<Output, ExecError>((resume, signal) => {
		let settled = false
		const settle = (effect: Effect.Effect<Output, ExecError>) => {
			if (settled || signal.aborted) return
			settled = true
			resume(effect)
		}
		const child = spawn(invocation.command, [...(invocation.args ?? [])], {
			shell: invocation.shell ? "/bin/sh" : false,
			env: invocation.env ? { ...globalThis.process.env, ...invocation.env } : globalThis.process.env,
			stdio: [invocation.stdin === undefined ? "ignore" : "pipe", "pipe", "pipe"],
			signal,
		})
		let stdout = ""
		let stderr = ""
		child.stdout?.setEncoding("utf8").on("data", (chunk: string) => {
			stdout += chunk
		})
		child.stderr?.setEncoding("utf8").on("data", (chunk: string) => {
			stderr += chunk
			if (invocation.echoStderr) globalThis.process.stderr.write(chunk)
		})
		// A process that exits before reading its input is reported through its exit code.
		child.stdin?.on("error", () => {})
		child.stdin?.end(invocation.stdin)
		child.on("error", (error: NodeJS.ErrnoException) =>
			settle(
				Effect.fail(
					new ExecError({
						message:
							error.code === "ENOENT"
								? `${tool.label} not found. ${tool.installHint}`
								: `${tool.label} failed: ${error.message}`,
					}),
				),
			),
		)
		child.on("close", (code) =>
			settle(
				code === 0
					? Effect.succeed({ stdout, stderr })
					: Effect.fail(new ExecError({ message: `${tool.label} exited with ${code}:\n${failureDetail(stderr)}` })),
			),
		)
	})
