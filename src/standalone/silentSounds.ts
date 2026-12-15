/**
 * Stands in for the interface and animation sounds in the single-file build (aliased in
 * `vite.standalone.config.ts`). Their synthesizer library would add a fifth to every lesson's size, and it starts
 * a worker, which GitHub's preview doesn't allow. The narration isn't affected.
 */
import type { taskSounds as TaskSounds } from "@/lib/visual-effect/sounds/TaskSounds"
import type { appSounds as AppSounds } from "@/sounds/AppSounds"

const silent = new Proxy({}, { get: () => async () => {} })

export const appSounds = silent as typeof AppSounds
export const taskSounds = silent as typeof TaskSounds
