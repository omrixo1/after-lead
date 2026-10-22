import type { UserPreferences } from '@/lib/me-api'

const STORAGE_KEY = 'erp_ui_preferences_v1'

/** Facteur global UI (~−10 %) : combiné aux préférences utilisateur. */
const GLOBAL_UI_SCALE = 0.9

type UiPreferencesInput = {
  fontScale: 'small' | 'normal' | 'large' | 'xlarge'
  cardDensity: 'compact' | 'comfortable' | 'spacious'
  sidebarSize: UserPreferences['sidebarSize']
  contentWidth: UserPreferences['contentWidth']
}

const defaults: UiPreferencesInput = {
  fontScale: 'normal',
  cardDensity: 'compact',
  sidebarSize: 'normal',
  contentWidth: 'wide',
}

function normalize(input: Partial<UiPreferencesInput> | null | undefined): UiPreferencesInput {
  const next = { ...defaults, ...(input || {}) }
  if (!['small', 'normal', 'large', 'xlarge'].includes(next.fontScale)) next.fontScale = 'normal'
  if (!['compact', 'comfortable', 'spacious'].includes(next.cardDensity)) next.cardDensity = 'comfortable'
  if (!['small', 'normal', 'wide'].includes(next.sidebarSize)) next.sidebarSize = 'normal'
  if (!['compact', 'wide', 'full'].includes(next.contentWidth)) next.contentWidth = 'wide'
  return next
}

/** Base rem absolue par taille de texte : 13 / 14 / 15 / 16 px. */
const FONT_PX: Record<string, number> = { small: 13, normal: 14, large: 15, xlarge: 16 }

export function applyUiPreferences(input: Partial<UiPreferencesInput> | null | undefined) {
  if (typeof document === 'undefined') return
  const p = normalize(input)
  const root = document.documentElement

  const fontScale = (FONT_PX[p.fontScale] ?? 14) / 16
  const sx = GLOBAL_UI_SCALE
  const sidebarExpanded =
    p.sidebarSize === 'small' ? '200px' : p.sidebarSize === 'wide' ? '280px' : '240px'
  const sidebarCollapsed = '48px'
  /** Wider defaults — main column uses full width up to these caps (Settings → largeur du contenu). */
  const contentMax =
    p.contentWidth === 'compact'
      ? `${Math.round(1440 * sx)}px`
      : p.contentWidth === 'full'
        ? `${Math.round(2240 * sx)}px`
        : `${Math.round(1824 * sx)}px`

  root.style.setProperty('--erp-font-scale', String(fontScale))
  root.style.setProperty('--erp-sidebar-expanded-width', sidebarExpanded)
  root.style.setProperty('--erp-sidebar-collapsed-width', sidebarCollapsed)
  root.style.setProperty('--sidebar-width', sidebarExpanded)
  root.style.setProperty('--sidebar-width-collapsed', sidebarCollapsed)
  root.style.setProperty('--erp-content-max-width', contentMax)
  root.setAttribute('data-ui-density', p.cardDensity)
}

export function applyStoredUiPreferences() {
  if (typeof window === 'undefined') return
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      applyUiPreferences(null)
      return
    }
    applyUiPreferences(JSON.parse(raw) as Partial<UiPreferencesInput>)
  } catch {
    applyUiPreferences(null)
  }
}

export function persistUiPreferences(input: Partial<UiPreferencesInput> | null | undefined) {
  if (typeof window === 'undefined') return
  const p = normalize(input)
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(p))
  applyUiPreferences(p)
}
