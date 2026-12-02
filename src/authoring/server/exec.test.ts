import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { failureDetail, run } from "./exec"

const node = { label: "node", installHint: "Install node." }
const script = (code: string, stdin?: string) =>
	run({ command: process.execPath, args: ["-e", code], ...(stdin !== undefined && { stdin }) }, node)

describe("run", () => {
	it.effect("passes stdin and collects both outputs", () =>
		Effect.gen(function* () {
			const output = yield* script("process.stdin.pipe(process.stdout); console.error('note')", "hello ✓")
			expect(output).toEqual({ stdout: "hello ✓", stderr: "note\n" })
		}),
	)

	it.effect("reports the exit code and the error the process printed", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(script("console.error('noise\\nerror: no network'); process.exit(3)"))
			expect(error.message).toBe("node exited with 3:\nerror: no network")
		}),
	)

	it.effect("survives a process that exits without reading its input", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(script("process.exit(1)", "x".repeat(1_000_000)))
			expect(error.message).toContain("node exited with 1")
		}),
	)

	it.effect("says how to install a missing tool", () =>
		Effect.gen(function* () {
			const error = yield* Effect.flip(run({ command: "no-such-tool-here" }, { label: "tool", installHint: "Get it." }))
			expect(error.message).toBe("tool not found. Get it.")
		}),
	)
})

describe("failureDetail", () => {
	it("starts at the last error line, or keeps the end of the output", () => {
		expect(failureDetail("error: first\nprogress\nerror: last\n  caused by x\n")).toBe("error: last\n  caused by x")
		expect(failureDetail("error: only")).toBe("error: only")
		expect(failureDetail("a\nb\n")).toBe("a\nb")
	})
})
