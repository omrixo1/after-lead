export type ReportingCurrency = 'USD' | 'TND'

export type NormalizedMoneyAmount = {
  amountUsd: number
  amountTnd: number
  fxRateUsed: number
}

export function normalizeMoneyAmount(
  rawAmount: number,
  sourceCurrency: string,
  usdToTndRate: number,
): NormalizedMoneyAmount {
  const amount = Number.isFinite(rawAmount) ? rawAmount : 0
  const rate = usdToTndRate > 0 ? usdToTndRate : 0
  const cur = (sourceCurrency || 'USD').trim().toUpperCase()

  if (cur === 'USD') {
    return {
      amountUsd: amount,
      amountTnd: rate > 0 ? roundMoney(amount * rate) : 0,
      fxRateUsed: rate,
    }
  }

  if (cur === 'TND') {
    return {
      amountUsd: rate > 0 ? roundMoney(amount / rate) : 0,
      amountTnd: amount,
      fxRateUsed: rate,
    }
  }

  return {
    amountUsd: amount,
    amountTnd: rate > 0 ? roundMoney(amount * rate) : 0,
    fxRateUsed: rate,
  }
}

export function normalizeMetaSpend(
  spendRaw: number,
  accountCurrency: string,
  usdToTndRate: number,
): { spendUsd: number; spendTnd: number; fxRateUsed: number } {
  const normalized = normalizeMoneyAmount(spendRaw, accountCurrency, usdToTndRate)
  return {
    spendUsd: normalized.amountUsd,
    spendTnd: normalized.amountTnd,
    fxRateUsed: normalized.fxRateUsed,
  }
}

export function reportingMoneyField(reporting: ReportingCurrency): 'amountUsd' | 'amountTnd' {
  return reporting === 'USD' ? 'amountUsd' : 'amountTnd'
}

export function reportingSpendField(reporting: ReportingCurrency): 'spendUsd' | 'spendTnd' {
  return reporting === 'USD' ? 'spendUsd' : 'spendTnd'
}

function roundMoney(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** BE ROAS minimum = (COGS + pub) / pub — ROAS où la pub ne perd plus d’argent. */
export function computeBeRoas(cogs: number, adSpend: number): number {
  if (adSpend <= 0) return 0
  return roundMoney((cogs + adSpend) / adSpend)
}
