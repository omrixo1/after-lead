/** Agent « Mes points » history: Tunis period bounds, ajout labels, quantity steps. */

import type { SellLine } from '../analytics/sell-delta'
import {
  defaultExtraUnitPoints,
  type QuantityLevelPoint,
} from './upsell-points.scoring'

const YMD = /^\d{4}-\d{2}-\d{2}$/

export type HistoryStatusFilter = 'PENDING' | 'VALIDATED' | 'CANCELLED' | 'ALL'

export type QuantityStep = {
  from: number
  to: number | null
  points: number
}

export type LedgerAjout = {
  kind: string
  method: 'AMOUNT' | 'QUANTITY' | null
  beforeQty: number | null
  afterQty: number | null
  productTitle: string | null
  addedValueTnd: number
  fixed: boolean
}

export function isYmd(value: string | undefined): value is string {
  return Boolean(value && YMD.test(value))
}

/** Africa/Tunis has no DST — calendar day starts at 00:00+01:00. */
export function tunisDayStart(ymd: string): Date {
  return new Date(`${ymd}T00:00:00.000+01:00`)
}

export function tunisDayEndExclusive(ymd: string): Date {
  return new Date(tunisDayStart(ymd).getTime() + 24 * 60 * 60 * 1000)
}

export function tunisTodayYmd(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(now)
}

export function defaultMonthRange(now = new Date()): { from: string; to: string } {
  const today = tunisTodayYmd(now)
  return { from: `${today.slice(0, 8)}01`, to: today }
}

export function resolveHistoryRange(
  from?: string,
  to?: string,
  now = new Date(),
): { from: string; to: string; start: Date; endExclusive: Date } {
  const fallback = defaultMonthRange(now)
  const startYmd = isYmd(from) ? from : fallback.from
  const endYmd = isYmd(to) ? to : fallback.to
  const lo = startYmd <= endYmd ? startYmd : endYmd
  const hi = startYmd <= endYmd ? endYmd : startYmd
  return {
    from: lo,
    to: hi,
    start: tunisDayStart(lo),
    endExclusive: tunisDayEndExclusive(hi),
  }
}

export function parseHistoryStatus(raw?: string): HistoryStatusFilter {
  if (raw === 'PENDING' || raw === 'VALIDATED' || raw === 'CANCELLED') return raw
  return 'ALL'
}

export function quantitySteps(
  levels: QuantityLevelPoint[],
  extraUnitPoints: number | null | undefined,
): QuantityStep[] {
  const sorted = [...levels].sort((a, b) => a.units - b.units)
  const steps: QuantityStep[] = []
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!
    const next = sorted[i]!
    const points = Math.max(0, next.points - prev.points)
    if (points > 0) steps.push({ from: prev.units, to: next.units, points })
  }
  const last = sorted[sorted.length - 1]
  const extra =
    extraUnitPoints != null && Number.isFinite(extraUnitPoints)
      ? Math.max(0, extraUnitPoints)
      : last
        ? defaultExtraUnitPoints(sorted)
        : 0
  if (last && extra > 0) steps.push({ from: last.units, to: null, points: extra })
  return steps
}

function asRecord(meta: unknown): Record<string, unknown> {
  return meta && typeof meta === 'object' && !Array.isArray(meta)
    ? (meta as Record<string, unknown>)
    : {}
}

function num(value: unknown): number | null {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export function titleFromOrderLines(
  meta: Record<string, unknown>,
  lines: SellLine[],
): string | null {
  const stored = str(meta.productTitle)
  if (stored) return stored
  const key = str(meta.key)
  const productId = str(meta.productId)
  const variantId =
    str(meta.variantId) ?? (key?.startsWith('v:') ? key.slice(2) : null)
  const sku = str(meta.sku) ?? (key?.startsWith('s:') ? key.slice(2) : null)
  for (const line of lines) {
    if (variantId && line.variantId === variantId && line.title) return line.title
    if (productId && line.productId === productId && line.title) return line.title
    if (sku && line.sku === sku && line.title) return line.title
  }
  if (key?.startsWith('p:')) {
    const id = key.slice(2)
    const hit = lines.find((l) => l.productId === id && l.title)
    if (hit?.title) return hit.title
  }
  return null
}

export function describeLedgerAjout(args: {
  kind: string
  addedValueTnd: number
  meta: unknown
  lines: SellLine[]
}): LedgerAjout {
  const meta = asRecord(args.meta)
  const methodRaw = str(meta.method)
  const method = methodRaw === 'AMOUNT' || methodRaw === 'QUANTITY' ? methodRaw : null
  return {
    kind: args.kind,
    method,
    beforeQty: num(meta.beforeQty),
    afterQty: num(meta.afterQty),
    productTitle: titleFromOrderLines(meta, args.lines),
    addedValueTnd: args.addedValueTnd,
    fixed: meta.fixed === true,
  }
}

export function enrichEarnMeta(
  meta: Record<string, unknown> | undefined,
  lines: SellLine[],
  capped: boolean,
): Record<string, unknown> {
  const next = { ...(meta ?? { capped }) }
  const title = titleFromOrderLines(next, lines)
  if (title) next.productTitle = title
  return next
}
