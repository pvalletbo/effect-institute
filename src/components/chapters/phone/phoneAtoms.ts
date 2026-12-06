import { Schema } from "effect"
import { Atom } from "effect/reactivity"
import { frontendKeyValueRuntime } from "@/atoms/runtime"

/** Whether the phone player shows captions (persisted in localStorage) */
export const phoneCaptionsAtom = Atom.kvs({
	runtime: frontendKeyValueRuntime,
	key: "walkthroughs:phone-captions",
	schema: Schema.Boolean,
	defaultValue: () => true,
})

/**
 * True once a tap has started playback in this page. iOS only lets audio play
 * from a user gesture; after the first one the shared audio element may play
 * on its own (next section, autoplay after navigation).
 */
export const phoneAudioUnlockedAtom = Atom.make(false).pipe(Atom.keepAlive)
