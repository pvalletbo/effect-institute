import path from "node:path"
import { describe, expect, it } from "vitest"
import { unstable_readConfig } from "wrangler"
import { checkDeployConfig, PRODUCTION_CONFIRMATION, PRODUCTION_WORKER, productionRefusal, TARGETS } from "./targets"

const configPath = path.resolve(__dirname, "../../wrangler.jsonc")
const resolve = (env: string | undefined) =>
	unstable_readConfig({ config: configPath, ...(env ? { env } : {}) }, { hideWarnings: true })

/** A production-shaped build that carries routes the dev target must never have */
const incidentBuild = {
	name: PRODUCTION_WORKER,
	targetEnvironment: null,
	routes: [{ pattern: "lessons.example.com/*", zone_name: "example.com" }],
}

describe("wrangler.jsonc as Wrangler resolves it", () => {
	it("defaults to dev with no routes", () => {
		const config = resolve(undefined)
		expect(checkDeployConfig("dev", { ...config, targetEnvironment: null })).toEqual([])
		expect(config.routes ?? []).toEqual([])
		expect(config.route).toBeUndefined()
	})

	it("keeps production behind env.production", () => {
		const config = resolve("production")
		expect(checkDeployConfig("production", { ...config, targetEnvironment: "production" })).toEqual([])
	})
})

describe("checkDeployConfig", () => {
	it("refuses a production-shaped build as dev", () => {
		const problems = checkDeployConfig("dev", incidentBuild)
		expect(problems.join("\n")).toMatch(/replace the production Worker/)
		expect(problems.join("\n")).toMatch(/^routes are/m)
	})

	it("refuses a dev build that inherited routes", () => {
		const problems = checkDeployConfig("dev", {
			...incidentBuild,
			name: TARGETS.dev.workerName,
		})
		expect(problems).toEqual([expect.stringMatching(/^routes are/)])
	})

	it("refuses a production deploy of a top-level build", () => {
		expect(checkDeployConfig("production", { ...incidentBuild, routes: [] })).toEqual([
			'build targets environment null, expected "production"',
		])
	})

	it("refuses custom domains", () => {
		const problems = checkDeployConfig("dev", {
			name: TARGETS.dev.workerName,
			targetEnvironment: null,
			routes: [{ pattern: "dev.example.com", custom_domain: true }],
		})
		expect(problems).toContain("custom domains are not allowed in this config")
	})
})

describe("productionRefusal", () => {
	it("requires the confirmation for a real production deploy", () => {
		expect(productionRefusal("production", {}, false)).toMatch(/Refusing/)
		expect(productionRefusal("production", { CONFIRM_PRODUCTION_DEPLOY: "yes" }, false)).toMatch(/Refusing/)
		expect(productionRefusal("production", { CONFIRM_PRODUCTION_DEPLOY: PRODUCTION_CONFIRMATION }, false)).toBeNull()
	})

	it("allows dry runs and dev", () => {
		expect(productionRefusal("production", {}, true)).toBeNull()
		expect(productionRefusal("dev", {}, false)).toBeNull()
	})
})
