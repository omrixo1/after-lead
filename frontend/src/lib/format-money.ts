export type DisplayCurrency = 'USD' | 'TND'

const REPORTING_CURRENCY_KEY = 'erp-reporting-currency'

export function loadReportingCurrency(): DisplayCurrency {
  try {
    const raw = localStorage.getItem(REPORTING_CURRENCY_KEY)
    return raw === 'USD' ? 'USD' : 'TND'
  } catch {
    return 'TND'
  }
}

export function saveReportingCurrency(currency: DisplayCurrency): void {
  try {
    localStorage.setItem(REPORTING_CURRENCY_KEY, currency)
  } catch {
    /* ignore */
  }
}

/** USD → "$12,400" · TND → "12,400 XTND" */
export function formatMoney(amount: number | null | undefined, currency: DisplayCurrency): string {
  if (amount == null || !Number.isFinite(amount)) return '—'
  const n = Math.round(amount)
  const abs = Math.abs(n)
  const formatted = abs.toLocaleString('en-US')
  if (currency === 'USD') return `${n < 0 ? '-' : ''}$${formatted}`
  return `${n < 0 ? '-' : ''}${formatted} XTND`
}

export function reportingCurrencyLabel(currency: DisplayCurrency): string {
  return currency === 'USD' ? '$ USD' : 'XTND'
}
