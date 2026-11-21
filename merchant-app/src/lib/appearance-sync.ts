import {
  applyAppearance,
  mergeAppearance,
  persistAppearanceCache,
  readAppearanceCache,
  sanitizeAppearance,
  type AppearanceTheme,
  type PartialAppearance,
} from '@/lib/appearance'
import { setAppLocale } from '@/lib/i18n'
import { normalizeAppLocale } from '@/lib/locale-preferences'
import { getPreferences, getWorkspaceAppearance } from '@/lib/me-api'

const inflight = new Map<string, Promise<void>>()
/** Tokens already synced this tab session — survives AppShell remount (e.g. /app/ai). */
const synced = new Set<string>()

/**
 * Explicit light/dark chosen in this tab (ThemeToggle / Apparence) always wins
 * over a stale server value. Remounting overlays must never flip the theme.
 */
export function preferLocalTheme(
  serverTheme: AppearanceTheme | undefined,
  localTheme: AppearanceTheme | undefined,
): AppearanceTheme | undefined {
  if (localTheme === 'light' || localTheme === 'dark') return localTheme
  return serverTheme
}

/** Clear once-per-session gate (logout / tenant switch). */
export function resetAppearanceSync() {
  synced.clear()
  inflight.clear()
}

/**
 * Après connexion : récupère les préférences personnelles et les valeurs
 * par défaut de l’espace de travail, fusionne (personnel > espace >
 * application), cache en local et applique immédiatement.
 * La langue appliquée (= i18n) prime toujours sur appearance.locale.
 *
 * Once per token per tab session — AppShell remount after AI fullscreen
 * must not re-fetch and re-apply (that was flipping light → OS dark).
 * Pass `{ force: true }` from Réglages → Apparence when intentionally reloading.
 */
export function ensureAppearanceLoaded(
  token: string,
  opts?: { force?: boolean },
): Promise<void> {
  if (!opts?.force && synced.has(token)) return Promise.resolve()
  const existing = inflight.get(token)
  if (existing) return existing
  const pending = (async () => {
    try {
      const [prefs, workspace] = await Promise.all([
        getPreferences(token),
        getWorkspaceAppearance(token).catch(() => ({ appearance: {} })),
      ])
      const serverUser = sanitizeAppearance(prefs.appearance)
      const locale = normalizeAppLocale(prefs.locale)
      setAppLocale(locale)
      const local = readAppearanceCache()
      const theme = preferLocalTheme(
        serverUser.theme as AppearanceTheme | undefined,
        local.user.theme as AppearanceTheme | undefined,
      )
      const user: PartialAppearance = {
        ...serverUser,
        locale,
        ...(theme ? { theme } : {}),
      }
      const ws = sanitizeAppearance(workspace.appearance)
      // La langue n’est pas un défaut d’équipe — elle reste personnelle.
      delete ws.locale
      persistAppearanceCache({ workspace: ws, user })
      applyAppearance(mergeAppearance(ws, user))
      synced.add(token)
    } catch {
      // Hors-ligne / session expirée : le cache local reste appliqué.
    } finally {
      inflight.delete(token)
    }
  })()
  inflight.set(token, pending)
  return pending
}
