const MONEY_KEY =
  /(revenue|cost|amount|cod|profit|ca|total|expense|salary|payroll|shipping)/i
const RATE_KEY = /(rate|share|pct|percent|taux)/i

export function formatMoneyTN(value: number): string {
  const n = Number.isFinite(value) ? value : 0
  return (
    new Intl.NumberFormat('fr-TN', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
    }).format(n) + ' TND'
  )
}

export function formatRatePct(value: number): string {
  let n = Number(value)
  if (!Number.isFinite(n)) n = 0
  // accept 0..1 or 0..100
  if (n > 0 && n <= 1) n *= 100
  return `${n.toFixed(1)} %`
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat('fr-TN', {
    maximumFractionDigits: 0,
  }).format(Math.round(value))
}

function formatValue(key: string, value: unknown): string {
  if (value == null) return '—'
  if (typeof value === 'boolean') return value ? 'oui' : 'non'
  if (typeof value === 'string') return value
  if (typeof value === 'number') {
    if (RATE_KEY.test(key)) return formatRatePct(value)
    if (MONEY_KEY.test(key)) return formatMoneyTN(value)
    if (Number.isInteger(value) || Math.abs(value) >= 20) return formatCount(value)
    return String(value)
  }
  if (typeof value === 'object' && value !== null && 'value' in (value as object)) {
    return formatValue(key, (value as { value: unknown }).value)
  }
  return String(value)
}

/** Flatten nested objects; promote `kpis` / `data` leaves. */
export function flattenToolData(
  data: unknown,
  prefix = '',
  out: Record<string, unknown> = {},
): Record<string, unknown> {
  if (data == null) return out
  if (typeof data !== 'object') {
    if (prefix) out[prefix] = data
    return out
  }
  if (Array.isArray(data)) {
    if (prefix) out[prefix] = data
    return out
  }
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v) && 'value' in (v as object)) {
      out[k] = (v as { value: unknown }).value
      out[key] = (v as { value: unknown }).value
      continue
    }
    if (k === 'kpis' && v && typeof v === 'object') {
      flattenToolData(v, '', out)
      flattenToolData(v, 'kpis', out)
      continue
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      flattenToolData(v, key, out)
      // also expose top-level short keys one level deep
      if (!prefix) flattenToolData(v, '', out)
    } else {
      out[k] = v
      out[key] = v
    }
  }
  return out
}

export function fillTemplate(
  template: string,
  values: Record<string, unknown>,
): string {
  return template.replace(/\{([a-zA-Z0-9_.]+)\}/g, (_, key: string) => {
    if (key in values) return formatValue(key, values[key])
    const short = key.includes('.') ? key.split('.').pop()! : key
    if (short in values) return formatValue(short, values[short])
    return '—'
  })
}
