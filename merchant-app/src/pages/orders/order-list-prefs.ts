import { useCallback, useState } from 'react'

import type { QueryScope } from '@/lib/query-keys'
import { storageGet, storageSet } from '@/lib/storage'

/** Préférences de la liste commandes, mémorisées par utilisateur (et par boutique). */
export function userPrefKey(base: string, scope: QueryScope | null): string | null {
  return scope ? `${base}:${scope.tenantId}:${scope.userId}` : null
}

function readOrdersTabs(scope: QueryScope | null, fallback: TabPrefs): TabPrefs {
  if (!scope) return fallback
  return (
    storageGet<TabPrefs>('ordersTabs', {
      identity: { tenantId: scope.tenantId, userId: scope.userId },
    }) ?? fallback
  )
}

function writeOrdersTabs(scope: QueryScope | null, value: TabPrefs) {
  if (!scope) return
  try {
    storageSet('ordersTabs', value, {
      identity: { tenantId: scope.tenantId, userId: scope.userId },
    })
  } catch {
    /* quota / private mode */
  }
}

/**
 * État persistant dans localStorage sous une clé utilisateur. `legacyKey` sert de
 * valeur initiale tant que l’utilisateur n’a rien enregistré sous la nouvelle clé.
 */
export function useUserPref<T>(
  base: string,
  scope: QueryScope | null,
  fallback: T,
  legacyKey?: string,
): [T, (next: T | ((prev: T) => T)) => void] {
  const key = userPrefKey(base, scope)
  const load = useCallback(() => {
    if (base === 'orders.tabs') {
      return readOrdersTabs(scope, fallback as TabPrefs) as T
    }
    void legacyKey
    return fallback
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, key, legacyKey, scope, fallback])
  const [state, setState] = useState<{ key: string | null; value: T }>(() => ({ key, value: load() }))
  // Changement d’utilisateur / boutique : relecture pendant le rendu (pas d’effet en cascade).
  if (state.key !== key) setState({ key, value: load() })
  const value = state.key === key ? state.value : load()

  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setState((prev) => {
        const baseVal = prev.key === key ? prev.value : load()
        const resolved = typeof next === 'function' ? (next as (p: T) => T)(baseVal) : next
        if (base === 'orders.tabs') {
          writeOrdersTabs(scope, resolved as TabPrefs)
        }
        return { key, value: resolved }
      })
    },
    [base, key, load, scope],
  )

  return [value, set]
}

export type TabPrefs = { pinned: string[]; order: string[] }

export const EMPTY_TAB_PREFS: TabPrefs = { pinned: [], order: [] }

/** Onglet toujours en tête, jamais déplacé. */
export const FIXED_TAB_ID = 'all'

/** Ordre effectif : « Toutes », puis épinglés (ordre d’épinglage), puis les autres. */
export function applyTabPrefs(ids: readonly string[], prefs: TabPrefs): string[] {
  const known = new Set(ids)
  const head = known.has(FIXED_TAB_ID) ? [FIXED_TAB_ID] : []
  const pinned = prefs.pinned.filter((id) => known.has(id) && id !== FIXED_TAB_ID)
  const pinnedSet = new Set(pinned)
  const rank = (id: string) => {
    const saved = prefs.order.indexOf(id)
    return saved >= 0 ? saved : prefs.order.length + ids.indexOf(id)
  }
  const rest = ids
    .filter((id) => id !== FIXED_TAB_ID && !pinnedSet.has(id))
    .sort((a, b) => rank(a) - rank(b))
  return [...head, ...pinned, ...rest]
}

export function isPinned(prefs: TabPrefs, id: string) {
  return prefs.pinned.includes(id)
}

export function togglePin(prefs: TabPrefs, id: string): TabPrefs {
  if (id === FIXED_TAB_ID) return prefs
  return isPinned(prefs, id)
    ? { ...prefs, pinned: prefs.pinned.filter((p) => p !== id) }
    : { ...prefs, pinned: [...prefs.pinned, id] }
}

function fromOrder(effective: string[], pinned: Set<string>): TabPrefs {
  const movable = effective.filter((id) => id !== FIXED_TAB_ID)
  return { pinned: movable.filter((id) => pinned.has(id)), order: movable.filter((id) => !pinned.has(id)) }
}

/** Glisser-déposer : `fromId` prend la place de `toId` (et son état épinglé). */
export function reorderTab(ids: readonly string[], prefs: TabPrefs, fromId: string, toId: string): TabPrefs {
  if (fromId === toId || fromId === FIXED_TAB_ID || toId === FIXED_TAB_ID) return prefs
  const effective = applyTabPrefs(ids, prefs)
  const from = effective.indexOf(fromId)
  const to = effective.indexOf(toId)
  if (from < 0 || to < 0) return prefs
  const next = [...effective]
  next.splice(from, 1)
  next.splice(to, 0, fromId)
  const pinned = new Set(prefs.pinned)
  if (pinned.has(toId)) pinned.add(fromId)
  else pinned.delete(fromId)
  return fromOrder(next, pinned)
}

/** Déplace d’un cran dans son groupe (épinglés / autres). */
export function moveTab(ids: readonly string[], prefs: TabPrefs, id: string, delta: -1 | 1): TabPrefs {
  const effective = applyTabPrefs(ids, prefs)
  const index = effective.indexOf(id)
  const neighbour = effective[index + delta]
  if (index < 0 || !neighbour || neighbour === FIXED_TAB_ID) return prefs
  if (isPinned(prefs, id) !== isPinned(prefs, neighbour)) return prefs
  return reorderTab(ids, prefs, id, neighbour)
}

export function canMoveTab(ids: readonly string[], prefs: TabPrefs, id: string, delta: -1 | 1) {
  return moveTab(ids, prefs, id, delta) !== prefs
}