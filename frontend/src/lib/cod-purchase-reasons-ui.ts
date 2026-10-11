import type { CodAppSettings, CodPurchaseReasonOption } from '@/lib/app-settings-api'

/** Libellés par défaut (modale « Confirmer la commande ») si aucun motif enregistré côté serveur. */
export const DEFAULT_COD_PURCHASE_REASON_PRESETS = [
  'Cadeau',
  'Besoin urgent',
  'Usage personnel',
  'Première commande',
  'Promotion ou réduction',
  'Remplacement produit',
  'Recommandation',
  'Publicité vue en ligne',
] as const

export const DEFAULT_COD_PURCHASE_REASON_ROWS: CodPurchaseReasonOption[] =
  DEFAULT_COD_PURCHASE_REASON_PRESETS.map((label, i) => ({
    id: `pr_default_${i}`,
    label,
  }))

/** Lignes fournies par l’app (non modifiables / non supprimables dans les paramètres). */
export function isCodBuiltInPurchaseReasonId(id: string): boolean {
  return /^pr_default_\d+$/.test(id.trim())
}

export function deriveCodPurchaseReasonsForUi(s: CodAppSettings): CodPurchaseReasonOption[] {
  const list = s.codPurchaseReasons ?? []
  if (list.length > 0) {
    return list.map((r, i) => ({
      id: r.id?.trim() || `pr_row_${i}`.slice(0, 64),
      label: r.label,
    }))
  }
  return DEFAULT_COD_PURCHASE_REASON_ROWS.map((r) => ({ ...r }))
}
