import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'

import { getPreferences, patchPreferences } from '@/lib/me-api'

/**
 * État ouvert/replié des groupes de navigation (sidebar principale et
 * nav Réglages), partagé par tous les shells.
 *
 * - Défaut : tout est ouvert (un id absent vaut « ouvert »).
 * - Persistance locale immédiate (`erp-nav-groups-v1`), puis profil
 *   utilisateur (`UserPreference.navState`) : le profil écrase le local
 *   au chargement, chaque bascule est repoussée en différé (400 ms).
 * - Le groupe contenant la page active s’affiche ouvert à l’arrivée
 *   dans la section, mais le clic sur l’en-tête fait toujours foi :
 *   `useNavGroupState` mémorise un repli « pendant la visite » et le
 *   réarme dès qu’on quitte la section. Ne jamais écrire
 *   `isOpen(id) || groupeActif` chez le consommateur : le `|| actif`
 *   rend le bouton inopérant précisément dans la section consultée.
 */

export type NavGroupId =
  | 'orders'
  | 'shipping'
  | 'products'
  | 'procurement'
  | 'warehouse'
  | 'analytics'
  | 'finance'
  | 'settings.channels'
  | 'settings.integrations'
  | 'settings.workflow'
  | 'settings.confirmation'
  | 'settings.inventory'
  | 'settings.teams'
  | NavMoreId

/** « Plus » list at the end of a sidebar section — closed unless opened. Device-local (the profile keeps only section ids). */
export type NavMoreId =
  | 'more.orders'
  | 'more.shipping'
  | 'more.warehouse'
  | 'more.products'
  | 'more.finance'
  | 'more.analytics'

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
    /** Explicitly opened (absent = closed) — for lists closed by default. */
    isOpened: (id: NavGroupId) => snapshot[id] === true,
    toggle: (id: NavGroupId) => setNavGroup(id, state[id] === false),
    set: setNavGroup,
  }
}

function setNavGroup(id: NavGroupId, open: boolean) {
  state = { ...state, [id]: open }
  writeLocal()
  emit()
  scheduleProfileSave()
}

/**
 * État d’affichage d’un groupe de navigation pour un consommateur.
 *
 * Sémantique (le clic fait toujours foi) :
 * - hors de la section : la préférence persistée décide ;
 * - à l’arrivée dans la section (groupe actif) : ouvert, pour montrer
 *   l’enfant courant ;
 * - pendant la visite : l’en-tête replie/déplie librement — le repli
 *   est mémorisé en session (`closedWhileActive`), sans écraser la
 *   préférence persistée ;
 * - dès qu’on quitte la section, le repli de visite est réarmé : un
 *   retour ultérieur rouvrira le groupe.
 */
/** Résolution pure de l’ouverture affichée (testée unitairement). */
export function resolveNavGroupOpen(
  storedOpen: boolean,
  containsActive: boolean,
  closedWhileActive: boolean,
): boolean {
  return containsActive ? !closedWhileActive : storedOpen
}

export function useNavGroupState(
  token: string | null,
  id: NavGroupId,
  containsActive: boolean,
  { defaultOpen = true }: { defaultOpen?: boolean } = {},
) {
  const { isOpen, isOpened, set } = useNavGroups(token)
  const storedOpen = defaultOpen ? isOpen(id) : isOpened(id)
  const [closedWhileActive, setClosedWhileActive] = useState(false)
  // Réarmement à la sortie de la section (patron React « ajuster l’état
  // quand une prop change », pas d’effet).
  const [prevActive, setPrevActive] = useState(containsActive)
  if (prevActive !== containsActive) {
    setPrevActive(containsActive)
    if (!containsActive) setClosedWhileActive(false)
  }
  const open = resolveNavGroupOpen(storedOpen, containsActive, closedWhileActive)
  const onToggle = useCallback(() => {
    if (containsActive) setClosedWhileActive((value) => !value)
    else set(id, !storedOpen)
  }, [containsActive, set, id, storedOpen])
  return { open, onToggle }
}
