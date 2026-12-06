import { describe, expect, it } from "vitest"
import { describeLines, formatLines, splitPath } from "./review-format"

describe("splitPath", () => {
	it("splits the directory from the file name", () => {
		expect(splitPath("crates/cli/src/client_broker.rs")).toEqual({ dir: "crates/cli/src/", name: "client_broker.rs" })
		expect(splitPath("Cargo.lock")).toEqual({ dir: "", name: "Cargo.lock" })
	})

	it("keeps the last directories of deep paths", () => {
		expect(splitPath("crates/cli/src/ssh/export.rs", 2)).toEqual({ dir: "…/src/ssh/", name: "export.rs" })
		expect(splitPath("crates/cli/tests/ssh/export.rs", 2)).toEqual({ dir: "…/tests/ssh/", name: "export.rs" })
		expect(splitPath("src/lib/a.ts", 2)).toEqual({ dir: "src/lib/", name: "a.ts" })
	})
})

describe("line labels", () => {
	it("format one line or a range", () => {
		expect(formatLines([12, 12])).toBe("12")
		expect(formatLines([12, 40])).toBe("12–40")
	})

	it("describe the side", () => {
		expect(describeLines([3, 3])).toBe("line 3")
		expect(describeLines([3, 9], "old")).toBe("lines 3 to 9 of the old code")
	})
})
