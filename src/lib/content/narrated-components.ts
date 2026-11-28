/** Narrated visualizations that authored content may publish. */
const narratedComponentNames = ["ArchitectureDiagram", "KeyboardDiagram", "WelcomeControls", "WelcomeFeedback"] as const

export type NarratedComponentName = (typeof narratedComponentNames)[number]

const knownNames = new Set<string>(narratedComponentNames)

export function isNarratedComponentName(name: string): name is NarratedComponentName {
	return knownNames.has(name)
}
