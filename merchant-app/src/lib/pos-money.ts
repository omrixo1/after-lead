/** Format monétaire POS — same canonical formatter as the rest of the app. */
import { formatMoney, formatMoneyAmount } from '@afterlead/shared'

export function formatPosMoney(amount: number): string {
  return formatMoney(Number.isFinite(amount) ? amount : 0, 'TND')
}

export function formatPosAmount(amount: number): string {
  return formatMoneyAmount(Number.isFinite(amount) ? amount : 0)
}
