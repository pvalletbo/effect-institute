/**
 * Diagram sizes in viewBox units. Text is monospace.
 *
 * The smallest text is 11.5, so a diagram drawn at its natural size is readable on a shared screen.
 *
 * @module
 */
export const METRICS = {
	charWidth: 0.6,
	labelSize: 14,
	sublabelSize: 12,
	taskLabelSize: 13,
	groupLabelSize: 11.5,
	groupLabelTracking: 0.08,
	noteSize: 12,
	edgeLabelSize: 12,
	nodePadX: 13,
	nodeHeight: 38,
	nodeHeightWithSublabel: 52,
	nodeMinWidth: 72,
	taskHeight: 28,
	taskPadX: 11,
	taskMinWidth: 56,
	databaseCap: 6,
	stackOffset: 4,
	/** Right end of a queue, where its slots are drawn; the label is centered in the rest */
	queueSlots: 22,
	groupPad: 10,
	groupLabelBand: 20,
	emptyGroupWidth: 64,
	emptyGroupHeight: 28,
	rowGap: 34,
	columnGap: 12,
	margin: 14,
	noteHeight: 19,
	badgeRadius: 7,
	edgeLabelPad: 4,
	edgeLabelHeight: 17,
	/** Line and arrowhead left visible at each end of an edge's label */
	edgeLabelClearance: 10,
	/** Room an edge needs between two stacked elements */
	verticalEdgeGap: 26,
} as const

export const textWidth = (text: string, size: number, tracking = 0): number =>
	text.length * size * (METRICS.charWidth + tracking)

export const edgeLabelWidth = (text: string): number =>
	textWidth(text, METRICS.edgeLabelSize) + 2 * METRICS.edgeLabelPad
