import {
  applyAppearance,
  mergeAppearance,
  persistAppearanceCache,
  sanitizeAppearance,
} from '@/lib/appearance'
import { getPreferences, getWorkspaceAppearance } from '@/lib/me-api'

const inflight = new Map<string, Promise<void>>()

/**
 * Après connexion : récupère les préférences personnelles et les valeurs
 * par défaut de l’espace de travail, fusionne (personnel > espace >
 * application), cache en local et applique immédiatement.
 */
export function ensureAppearanceLoaded(token: string): Promise<void> {
  const existing = inflight.get(token)
  if (existing) return existing
  const pending = (async () => {
    try {
      const [prefs, workspace] = await Promise.all([
        getPreferences(token),
        getWorkspaceAppearance(token).catch(() => ({ appearance: {} })),
      ])
      const user = sanitizeAppearance(prefs.appearance)
      // La langue vit dans les préférences classiques : elle prime.
      if (prefs.locale) user.locale = prefs.locale as typeof user.locale
      const ws = sanitizeAppearance(workspace.appearance)
      persistAppearanceCache({ workspace: ws, user })
      applyAppearance(mergeAppearance(ws, user))
    } catch {
      // Hors-ligne / session expirée : le cache local reste appliqué.
    } finally {
      inflight.delete(token)
    }
  })()
  inflight.set(token, pending)
  return pending
}
