import type { CodAppSettings, CodDisqualReasonItem, CodMarkMenuItem } from '@/lib/app-settings-api'
import { deriveCodPurchaseReasonsForUi } from '@/lib/cod-purchase-reasons-ui'
import type { CodConfirmationStatus } from '@/lib/shopify-api'
import type { CodPurchaseReasonOption } from '@/lib/app-settings-api'

export const markOptions: Array<{ value: CodConfirmationStatus; label: string }> = [
  { value: 'called', label: 'Appelé' },
  { value: 'callback_scheduled', label: 'Rappel planifié…' },
  { value: 'unreachable', label: 'Injoignable' },
  { value: 'busy', label: 'Occupé' },
  { value: 'wrong_number', label: 'Mauvais numéro' },
  { value: 'other', label: 'Autre' },
  { value: 'disqualified', label: 'Annulée' },
  { value: 'duplicate', label: 'Doublon' },
]

export const COD_MARK_MENU_BUILTIN_IDS = new Set(markOptions.map((o) => `m_${o.value}`))

export function isCodBuiltInMarkMenuId(id: string): boolean {
  return COD_MARK_MENU_BUILTIN_IDS.has(id.trim())
}

export const COD_SETTINGS_SLUG_RE = /^[a-z][a-z0-9_]{0,62}$/

export function isValidCodSettingsSlug(raw: string): boolean {
  const s = raw.trim()
  return s.length > 0 && s.length <= 64 && COD_SETTINGS_SLUG_RE.test(s)
}

/** Id de ligne (JSON) — affichage UI. */
export function newCodSettingsRowId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `id_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

/** Valeur technique stockée sur la commande (slug unique, jamais saisie par l’utilisateur). */
export function newCodMarkMenuStoredValue(): string {
  const hex =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`
  return `m_${hex}`.slice(0, 64)
}

export function newCodDisqualMenuStoredSlug(): string {
  const hex =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`
  return `d_${hex}`.slice(0, 64)
}

/** Aligné sur `cod-disqualification-reason-presets` (backend). */
export const codDisqualificationReasonOptions: Array<{ slug: string; label: string }> = [
  {
    slug: 'contre_indication',
    label:
      'Contre-indication : maladie cardiovasculaire, asthme, sous anti-dépresseurs, femme enceinte et allaitante, maladie gastrique',
  },
  { slug: 'commande_test', label: 'Commande test' },
  { slug: 'client_annule_commande', label: 'Le client a annulé la commande' },
  { slug: 'produit_hors_stock', label: 'Produit hors stock' },
  { slug: 'client_non_serieux', label: "Client n'est pas sérieux" },
  { slug: 'client_change_davis', label: "Client a changé d'avis" },
  { slug: 'produit_non_conforme', label: 'Produit non conforme à ses besoins' },
  { slug: 'tentatives_appel_max', label: "Tentatives d'appel maximum atteintes" },
]

export const COD_DISQUAL_MENU_BUILTIN_IDS = new Set(
  codDisqualificationReasonOptions.map((o) => `d_${o.slug}`.slice(0, 64)),
)

export function isCodBuiltInDisqualReasonId(id: string): boolean {
  return COD_DISQUAL_MENU_BUILTIN_IDS.has(id.trim())
}

export function labelForDisqualReasonSlug(
  slug: string | null | undefined,
  custom?: ReadonlyArray<CodDisqualReasonItem> | null,
): string {
  if (!slug?.trim()) return '—'
  const fromCustom = custom?.find((o) => o.slug === slug)
  if (fromCustom) return fromCustom.label
  return codDisqualificationReasonOptions.find((o) => o.slug === slug)?.label ?? slug
}

export function serializePurchaseReasonsForCompare(list: CodPurchaseReasonOption[]): string {
  return JSON.stringify(
    list.map((r) => ({ id: r.id.trim(), label: r.label.trim() })),
  )
}

export function serializeMarkMenuForCompare(list: CodMarkMenuItem[]): string {
  return JSON.stringify(
    list.map((r) => ({
      id: r.id.trim(),
      value: r.value.trim(),
      label: r.label.trim(),
    })),
  )
}

export function serializeDisqualMenuForCompare(list: CodDisqualReasonItem[]): string {
  return JSON.stringify(
    list.map((r) => ({
      id: r.id.trim(),
      slug: r.slug.trim(),
      label: r.label.trim(),
    })),
  )
}

export function deriveCodMarkMenuItemsForUi(s: CodAppSettings): CodMarkMenuItem[] {
  if (s.codMarkMenuItems?.length) {
    return s.codMarkMenuItems.map((r) => ({
      id: r.id?.trim() || `m_${r.value}`,
      value: r.value,
      label: r.label,
    }))
  }
  const list = s.codEnabledMarkStatuses
  if (!list?.length) {
    return markOptions.map((o) => ({
      id: `m_${o.value}`,
      value: o.value,
      label: o.label,
    }))
  }
  const enabled = new Set(list)
  return markOptions
    .filter((o) => enabled.has(o.value))
    .map((o) => ({ id: `m_${o.value}`, value: o.value, label: o.label }))
}

export function deriveCodDisqualReasonItemsForUi(s: CodAppSettings): CodDisqualReasonItem[] {
  if (s.codDisqualReasonItems?.length) {
    return s.codDisqualReasonItems.map((r) => ({
      id: r.id?.trim() || `d_${r.slug}`.slice(0, 64),
      slug: r.slug,
      label: r.label,
    }))
  }
  const list = s.codDisqualificationReasonSlugs
  if (!list?.length) {
    return codDisqualificationReasonOptions.map((o) => ({
      id: `d_${o.slug}`.slice(0, 64),
      slug: o.slug,
      label: o.label,
    }))
  }
  const enabled = new Set(list)
  return codDisqualificationReasonOptions
    .filter((o) => enabled.has(o.slug))
    .map((o) => ({ id: `d_${o.slug}`.slice(0, 64), slug: o.slug, label: o.label }))
}

export function mergeCodAppSettingsForUi(s: CodAppSettings): CodAppSettings {
  return {
    ...s,
    codMarkMenuItems: deriveCodMarkMenuItemsForUi(s),
    codDisqualReasonItems: deriveCodDisqualReasonItemsForUi(s),
    codPurchaseReasons: deriveCodPurchaseReasonsForUi(s),
  }
}

export type CodSettingsMenuScrollSection = 'mark' | 'disqual' | 'purchase'

export const COD_SETTINGS_ROW_DATA_ATTR: Record<CodSettingsMenuScrollSection, string> = {
  mark: 'data-cod-mark-row',
  disqual: 'data-cod-disqual-row',
  purchase: 'data-cod-purchase-row',
}
