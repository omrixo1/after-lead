import type { CodAppSettings } from '@/lib/app-settings-api'
import { FALLBACK_MANUAL_ORDER_SOURCES } from '@/lib/cod-manual-order-form'

export type ManualOrderSourceOption = {
  id: string
  label: string
}

export const DEFAULT_MANUAL_ORDER_SOURCE_ROWS: ManualOrderSourceOption[] =
  FALLBACK_MANUAL_ORDER_SOURCES.map((label, i) => ({
    id: `mos_default_${i}`,
    label,
  }))

/** Lignes fournies par l’app (non modifiables / non supprimables dans les paramètres). */
export function isCodBuiltInManualOrderSourceId(id: string): boolean {
  return /^mos_default_\d+$/.test(id.trim())
}

function builtInIndexForLabel(label: string): number {
  const norm = label.trim().toLowerCase()
  return FALLBACK_MANUAL_ORDER_SOURCES.findIndex((b) => b.toLowerCase() === norm)
}

export function deriveManualOrderSourcesForUi(s: CodAppSettings): ManualOrderSourceOption[] {
  const list = s.codManualOrderSources ?? []
  if (list.length > 0) {
    return list.map((label, i) => {
      const trimmed = label.trim()
      const builtinIdx = builtInIndexForLabel(trimmed)
      if (builtinIdx >= 0) {
        return {
          id: `mos_default_${builtinIdx}`,
          label: FALLBACK_MANUAL_ORDER_SOURCES[builtinIdx],
        }
      }
      const slug = trimmed
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 24)
      return {
        id: `mos_custom_${i}_${slug || 'row'}`.slice(0, 64),
        label: trimmed,
      }
    })
  }
  return DEFAULT_MANUAL_ORDER_SOURCE_ROWS.map((r) => ({ ...r }))
}

export function serializeManualOrderSourcesForCompare(rows: ManualOrderSourceOption[]): string {
  return JSON.stringify(
    rows
      .map((r) => ({ id: r.id.trim(), label: r.label.trim() }))
      .filter((r) => r.label.length > 0),
  )
}

/** Libellés pour le sélecteur « Créer commande ». */
export function deriveManualOrderSourceLabelsForPicker(
  s: CodAppSettings | null | undefined,
): string[] {
  const list = s?.codManualOrderSources
  if (Array.isArray(list) && list.length > 0) {
    return list.map((x) => x.trim()).filter(Boolean)
  }
  return [...FALLBACK_MANUAL_ORDER_SOURCES]
}
