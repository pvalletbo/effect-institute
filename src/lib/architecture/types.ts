/**
 * Serializable description of an architecture diagram and of one frame of its animation.
 *
 * A diagram has one or more views. A view is a layout tree (groups that arrange nodes in rows
 * or columns) plus edges. Elements keep their identity across views by ID, so switching views
 * morphs shared elements into their new place and fades the rest in or out.
 *
 * @module
 */

/** How a node is drawn */
export type ArchNodeKind = "service" | "client" | "database" | "queue" | "thread" | "task"

/** Highlight state of a node or group. Omitted means normal. */
export type ArchStatus = "active" | "waiting" | "blocked" | "error" | "success" | "added" | "removed"

export const archStatuses: readonly ArchStatus[] = [
	"active",
	"waiting",
	"blocked",
	"error",
	"success",
	"added",
	"removed",
]

export type ArchDirection = "row" | "column"

export interface ArchNodeSpec<Id extends string = string> {
	readonly type: "node"
	readonly id: Id
	readonly label: string
	readonly sublabel?: string
	readonly kind?: ArchNodeKind
	/** Draw stacked copies behind the node, to show there are many of it */
	readonly stack?: boolean
	/** Fixed width; by default the width fits the label */
	readonly width?: number
}

export interface ArchGroupSpec<Ids extends string = string, Groups extends string = string> {
	readonly type: "group"
	/** Framed groups need a unique ID; layout-only rows and columns get an internal one */
	readonly id: string
	readonly label?: string
	readonly direction: ArchDirection
	readonly children: readonly ArchItemSpec[]
	/** Framed groups draw a border and their label; unframed ones only arrange their children */
	readonly framed: boolean
	readonly gap?: number
	/** Type-level record of the IDs inside, for autocomplete; never set at runtime */
	readonly __ids?: Ids
	/** Type-level record of the framed group IDs among them (what things can move into); never set at runtime */
	readonly __groups?: Groups
}

export type ArchItemSpec = ArchNodeSpec | ArchGroupSpec

export interface ArchEdgeSpec<Id extends string = string> {
	readonly id: Id
	readonly from: string
	readonly to: string
	readonly label?: string
	readonly dashed?: boolean
}

export interface ArchViewSpec<Ids extends string = string, Groups extends string = string> {
	readonly root: ArchGroupSpec
	readonly edges: readonly ArchEdgeSpec[]
	readonly __ids?: Ids
	readonly __groups?: Groups
}

export interface ArchDiagramSpec {
	readonly views: Readonly<Record<string, ArchViewSpec>>
}

/** A dot traveling through a sequence of elements */
export interface ArchPacket {
	readonly path: readonly string[]
}

/** A node or group moved into another framed group */
export interface ArchMove {
	readonly id: string
	readonly into: string
}

/** One line of the legend */
export interface ArchLegendItem {
	readonly status: ArchStatus
	readonly label: string
}

/** Everything that can change from one step to the next */
export interface ArchFrame {
	readonly view: string
	/** Hidden nodes, groups and edges (they keep their space) */
	readonly hidden: readonly string[]
	/** Spotlit elements; everything else dims. Empty means no spotlight. */
	readonly focus: readonly string[]
	readonly status: Readonly<Record<string, ArchStatus>>
	/** Small tags pinned to elements */
	readonly notes: Readonly<Record<string, string>>
	/** Label overrides */
	readonly labels: Readonly<Record<string, string>>
	/** Moved elements, in the order they were last moved: each is appended to its group */
	readonly moves: readonly ArchMove[]
	readonly packets: readonly ArchPacket[]
}

/** Component state the ArchitectureDiagram receives at every step */
export interface ArchitectureState {
	readonly diagram: ArchDiagramSpec
	readonly frame: ArchFrame
	/** Fits every frame in the flow, centered on the origin, so the diagram never rescales mid-section: [x, y, width, height] */
	readonly viewBox: readonly [number, number, number, number]
	/** Every status the flow uses and what it means, in a fixed order */
	readonly legend: readonly ArchLegendItem[]
}

/** Name the diagram is registered under in the narrated component registry */
export const ARCHITECTURE_COMPONENT = "ArchitectureDiagram"
