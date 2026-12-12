/** Formatage Accueil : fr-TN, deltas, compact argent — same rules as `@afterlead/shared` money. */

import { formatMoney, formatMoneyCompact } from '@afterlead/shared'

/** Montant TND canonique (« 0 TND », « 15 981,3 TND »). */
export function formatMoneyTn(amount: number, _locale = 'fr-TN'): string {
  return formatMoney(amount, 'TND')
}

/** Valeur compacte pour les cartes KPI (≥ 10 000) : « 15,9 k TND ». */
export function formatMoneyTnCompact(amount: number, _locale = 'fr-TN'): string {
  return formatMoneyCompact(amount, 'TND')
}

export type DeltaDisplay =
  | { kind: 'new' }
  | { kind: 'none' }
  | { kind: 'zero' }
  | { kind: 'up' | 'down'; pct: number }

/**
 * Affichage du delta KPI :
 * - précédent vide + courant > 0 → « Nouveau »
 * - précédent vide → « — »
 * - ±0 → neutre
 * - sinon ↑/↓ avec %
 */
export function resolveDelta(
  delta: number | null,
  currentValue: number,
  previousValue?: number | null,
): DeltaDisplay {
  // `delta` must already be relative % ((cur − prev) ÷ prev). Absolute diffs must never reach here.
  const prevKnown = previousValue != null && Number.isFinite(previousValue)
  if (prevKnown) {
    if (previousValue === 0) return currentValue > 0 ? { kind: 'new' } : { kind: 'none' }
    if (delta == null) return { kind: 'none' }
    if (delta === 0) return { kind: 'zero' }
    return { kind: delta > 0 ? 'up' : 'down', pct: delta }
  }
  if (delta == null) return { kind: 'none' }
  if (delta === 0) return { kind: 'zero' }
  return { kind: delta > 0 ? 'up' : 'down', pct: delta }
}

/** Libellé de période pour le bouton filtre. */
export function presetButtonLabel(
  preset: string,
  labels: Record<string, string>,
  last30: string,
): string {
  if (preset === '30d') return last30
  return labels[preset] ?? labels['30d'] ?? last30
}
