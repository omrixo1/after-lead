import { formatMoney, formatMoneyAmount } from '@afterlead/shared'

const plainSpaces = (s: string) => s.replace(/[\u202f\u00a0]/g, ' ')

/** « 1 249,950 » with plain spaces: PDFKit standard fonts cannot draw U+202F. */
export function moneyAmountText(amount: number): string {
  return plainSpaces(formatMoneyAmount(amount))
}

/** « 1 249,950 TND » — the canonical After Lead money text for documents and history lines. */
export function moneyText(amount: number, currency?: string | null): string {
  return plainSpaces(formatMoney(amount, currency || 'TND'))
}
