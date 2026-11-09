/**
 * Monnaie Finance : millimes entiers (1 TND = 1000 millimes).
 * Évite les erreurs de float. Toujours currency = « TND ».
 */

export const TND = 'TND' as const
export type CurrencyTnd = typeof TND

export type MoneyTnd = {
  amountMillimes: number
  currency: CurrencyTnd
}

export function money(amountMillimes: number): MoneyTnd {
  return { amountMillimes: Math.trunc(amountMillimes), currency: TND }
}

/** Dinars (number / Decimal-like) → millimes. */
export function dinarsToMillimes(dinars: number | string | { toString(): string } | null | undefined): number {
  if (dinars == null) return 0
  const n = typeof dinars === 'number' ? dinars : Number(dinars.toString())
  if (!Number.isFinite(n)) return 0
  return Math.round(n * 1000)
}

export function millimesToDinars(millimes: number): number {
  return millimes / 1000
}

export function sumMillimes(values: number[]): number {
  return values.reduce((acc, v) => acc + (Number.isFinite(v) ? Math.trunc(v) : 0), 0)
}

/** « 28 090,750 TND » — jamais le symbole Intl (« DT »). */
export function formatMillimesFr(millimes: number): string {
  const n = new Intl.NumberFormat('fr-TN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(millimesToDinars(millimes))
  return `${n} ${TND}`
}
