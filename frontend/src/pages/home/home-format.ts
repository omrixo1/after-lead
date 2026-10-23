/** Formatage Accueil : fr-TN, deltas, compact argent. */

/** Montant TND avec séparateur milliers et 3 décimales : « 15 981,300 TND ». */
export function formatMoneyTn(amount: number, locale = 'fr-TN'): string {
  const n = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(amount)
  return `${n} TND`
}

/**
 * Valeur compacte pour les cartes KPI (≥ 1000) : « 15,98 k TND ».
 * Sous 1000 : format complet 3 décimales.
 */
export function formatMoneyTnCompact(amount: number, locale = 'fr-TN'): string {
  if (Math.abs(amount) < 1000) return formatMoneyTn(amount, locale)
  const abs = Math.abs(amount)
  const sign = amount < 0 ? '-' : ''
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000
    const body = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(m)
    return `${sign}${body} M TND`
  }
  const k = abs / 1000
  const body = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(k)
  return `${sign}${body} k TND`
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
export function resolveDelta(delta: number | null, currentValue: number): DeltaDisplay {
  if (delta == null) return currentValue > 0 ? { kind: 'new' } : { kind: 'none' }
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
