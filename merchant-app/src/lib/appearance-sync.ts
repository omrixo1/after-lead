import {
  applyAppearance,
  mergeAppearance,
  persistAppearanceCache,
  readAppearanceCache,
  sanitizeAppearance,
} from '@/lib/appearance'
import { setAppLocale } from '@/lib/i18n'
import { normalizeAppLocale } from '@/lib/locale-preferences'
import { getPreferences, getWorkspaceAppearance } from '@/lib/me-api'

const inflight = new Map<string, Promise<void>>()

/**
 * Après connexion : récupère les préférences personnelles et les valeurs
 * par défaut de l’espace de travail, fusionne (personnel > espace >
 * application), cache en local et applique immédiatement.
 * La langue appliquée (= i18n) prime toujours sur appearance.locale.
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
      const locale = normalizeAppLocale(prefs.locale)
      user.locale = locale
      setAppLocale(locale)
      const ws = sanitizeAppearance(workspace.appearance)
      // La langue n’est pas un défaut d’équipe — elle reste personnelle.
      delete ws.locale
      // Prefer an explicit local theme (set by ThemeToggle) over a stale
      // “system” from the server until the PATCH has landed — avoids AI /
      // overlay remounts flipping light → dark when OS prefers dark.
      const localTheme = readAppearanceCache().user.theme
      if (
        (localTheme === 'light' || localTheme === 'dark') &&
        user.theme !== localTheme &&
        (user.theme == null || user.theme === 'system')
      ) {
        user.theme = localTheme
      }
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
