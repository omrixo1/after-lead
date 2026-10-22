import { useEffect, useSyncExternalStore } from 'react'

import { getPreferences, patchPreferences } from '@/lib/me-api'

/**
 * État ouvert/replié des groupes de navigation (sidebar principale et
 * nav Réglages), partagé par tous les shells.
 *
 * - Défaut : tout est ouvert (un id absent vaut « ouvert »).
 * - Persistance locale immédiate (`erp-nav-groups-v1`), puis profil
 *   utilisateur (`UserPreference.navState`) : le profil écrase le local
 *   au chargement, chaque bascule est repoussée en différé (400 ms).
 * - Le groupe contenant la page active reste affiché ouvert côté
 *   consommateur (`isOpen(id) || groupeActif`) — la préférence n’est
 *   pas modifiée pour autant.
 */

export type NavGroupId =
  | 'orders'
  | 'products'
  | 'settings.channels'
  | 'settings.workflow'
  | 'settings.teams'

export type NavGroupState = Partial<Record<NavGroupId, boolean>>

const LS_KEY = 'erp-nav-groups-v1'
/** Anciennes clés de la sidebar (valeur '1'/'0'), migrées puis supprimées. */
const LEGACY_KEYS: Array<[string, NavGroupId]> = [
  ['erp-nav-orders-open', 'orders'],
  ['erp-nav-products-open', 'products'],
]

function readLocal(): NavGroupState {
  try {
    const raw = localStorage.getItem(LS_KEY)
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
    const out: NavGroupState = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'boolean') out[key as NavGroupId] = value
    }
    for (const [legacyKey, id] of LEGACY_KEYS) {
      const legacy = localStorage.getItem(legacyKey)
      if (legacy != null && out[id] === undefined) {
        out[id] = legacy !== '0'
      }
      if (legacy != null) localStorage.removeItem(legacyKey)
    }
    return out
  } catch {
    return {}
  }
}

let state: NavGroupState = readLocal()
const listeners = new Set<() => void>()
let profileLoaded = false
let profileToken: string | null = null
let saveTimer: number | null = null

function emit() {
  for (const listener of listeners) listener()
}

function writeLocal() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state))
  } catch {
    /* stockage indisponible : l’état reste en mémoire */
  }
}

function scheduleProfileSave() {
  if (!profileToken) return
  if (saveTimer) window.clearTimeout(saveTimer)
  const token = profileToken
  saveTimer = window.setTimeout(() => {
    saveTimer = null
    void patchPreferences(token, { navState: { ...state } }).catch(() => undefined)
  }, 400)
}

function ensureProfileLoaded(token: string | null) {
  if (!token) return
  profileToken = token
  if (profileLoaded) return
  profileLoaded = true
  void getPreferences(token)
    .then((prefs) => {
      const remote = prefs.navState ?? {}
      const clean: NavGroupState = {}
      for (const [key, value] of Object.entries(remote)) {
        if (typeof value === 'boolean') clean[key as NavGroupId] = value
      }
      if (Object.keys(clean).length > 0) {
        state = { ...state, ...clean }
        writeLocal()
        emit()
      }
    })
    .catch(() => undefined)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useNavGroups(token: string | null) {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  )
  useEffect(() => {
    ensureProfileLoaded(token)
  }, [token])

  return {
    /** Ouvert sauf repli explicite (absent = ouvert). */
    isOpen: (id: NavGroupId) => snapshot[id] !== false,
    toggle: (id: NavGroupId) => {
      state = { ...state, [id]: state[id] === false }
      writeLocal()
      emit()
      scheduleProfileSave()
    },
  }
}
