/**
 * Unified frontend runtime for all atoms and non-React Effect entry points.
 *
 * Consolidates all service layers onto a single shared MemoMap so every service
 * is strictly a singleton across React atoms, kvs atoms, and standalone Promise helpers:
 * - KeyValueStore (localStorage persistence, or memory where the page has no localStorage)
 * - AudioPlayer (audio playback)
 * - ProgressService (local progress tracking, depends on KeyValueStore)
 * - WakeLockService (prevents screen dimming during playback)
 */

import { BrowserKeyValueStore } from "@effect/platform-browser"
import { Layer, ManagedRuntime } from "effect"
import { KeyValueStore } from "effect/persistence"
import { Atom } from "effect/reactivity"
import { browserStorage } from "@/lib/browser-storage"
import { STANDALONE } from "@/lib/standalone"
import { embeddedAudioPlayerLayer } from "@/standalone/EmbeddedAudioPlayer"
import { AudioPlayer, ProgressService, WakeLockService } from "./services"

// Without localStorage (a sandboxed frame, blocked site data), settings and progress last as long as the page
const StorageLive = browserStorage() ? BrowserKeyValueStore.layerLocalStorage : KeyValueStore.layerMemory
const PlayerLive = STANDALONE ? embeddedAudioPlayerLayer : AudioPlayer.layer

const FrontendBase = Layer.mergeAll(StorageLive, PlayerLive)

const FrontendLive = Layer.mergeAll(ProgressService.layer, WakeLockService.layer).pipe(Layer.provideMerge(FrontendBase))

const frontendMemoMap = Layer.makeMemoMapUnsafe()
const frontendRuntimeFactory = Atom.context({ memoMap: frontendMemoMap })

const sharedManagedRuntime = ManagedRuntime.make(FrontendLive, { memoMap: frontendMemoMap })

/** KeyValueStore AtomRuntime sharing the unified MemoMap for sync localStorage reads. */
export const frontendKeyValueRuntime = frontendRuntimeFactory(StorageLive)

/** Unified frontend AtomRuntime for all services. */
export const frontendRuntime = frontendRuntimeFactory(FrontendLive)

/** Run an Effect against the unified frontend services outside React. */
export const runFrontendPromise: typeof sharedManagedRuntime.runPromise = (effect, options) =>
	sharedManagedRuntime.runPromise(effect, options)
