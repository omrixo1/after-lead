import { useSyncExternalStore } from 'react'
import type { Location } from 'react-router-dom'

/**
 * Router navigations are React transitions: while the next page (lazy chunk) is not ready the
 * previous page stays committed. This store holds the router's target location so the shell can
 * switch the sidebar immediately and show the top progress bar when a navigation stays pending.
 */
type State = { target: Location | null; committedKey: string | null }

let state: State = { target: null, committedKey: null }
const listeners = new Set<() => void>()

function emit(next: State) {
  state = next
  listeners.forEach((l) => l())
}

export function setNavTarget(location: Location) {
  if (state.target?.key === location.key) return
  emit({ ...state, target: location })
}

/** Called by the shell once a location is on screen. */
export function markNavCommitted(key: string) {
  if (state.committedKey === key) return
  emit({ ...state, committedKey: key })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Target location while a navigation is still pending, else null. */
export function getPendingLocation(): Location | null {
  const { target, committedKey } = state
  return target && committedKey != null && target.key !== committedKey ? target : null
}

export function usePendingLocation(): Location | null {
  return useSyncExternalStore(subscribe, getPendingLocation, getPendingLocation)
}
