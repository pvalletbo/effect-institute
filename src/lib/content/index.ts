// Barrel export for content authoring
// Import everything needed to define sections from "@/lib/content"

// Animation primitives used in content files
export {
	code,
	concat,
	empty,
	inline,
	line,
	output,
	slot,
	stack,
	text,
} from "@/lib/animated-code/animation"
// Architecture diagrams
export { arch } from "@/lib/architecture/dsl"
export type { ArchNodeKind, ArchStatus } from "@/lib/architecture/types"
// Compilation (for build script)
export * from "./compile"
// DSL primitives
export * from "./dsl"
