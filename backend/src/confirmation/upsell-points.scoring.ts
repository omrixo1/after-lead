import type { SellDelta, SellLine } from '../analytics/sell-delta'
import { computeSellDelta } from '../analytics/sell-delta'

export type UpsellPointsMethodKind = 'AMOUNT' | 'QUANTITY'

export type QuantityLevelPoint = { units: number; points: number }

export type QuantityProductOverride = {
  productId: string
  levels: QuantityLevelPoint[]
  /** Points per unit above the highest defined level. Null/undefined → last step. */
  extraUnitPoints?: number | null
}

export type ProductBonusRule = {
  productId?: string
  variantId?: string
  sku?: string
  points: number
}

export type UpsellRuleSnapshot = {
  method: UpsellPointsMethodKind
  pointsPerTndAdded: number
  quantityLevelPoints: QuantityLevelPoint[]
  /** Points per unit above the highest defined default level. Null → last step. */
  extraUnitPoints?: number | null
  quantityProductOverrides: QuantityProductOverride[]
  fixedPointsQuantityUpsell: number
  fixedPointsCrossSell: number
  fixedPointsUpgrade: number
  productBonuses: ProductBonusRule[]
  dailyCap: number | null
  monthlyCap: number | null
  tndPerPoint: number
}

export type ScoredUpsellLine = {
  kind: 'QUANTITY_UPSELL' | 'CROSS_SELL' | 'UPGRADE' | 'DOWN_SELL' | 'PRODUCT_BONUS'
  addedValueTnd: number
  points: number
  meta?: Record<string, unknown>
}

export type UpsellPointsBreakdown = {
  method: UpsellPointsMethodKind
  before: {
    subtotal: number
    levels: Array<{
      key: string
      productId: string | null
      quantity: number
      levelPoints: number
    }>
  }
  after: {
    subtotal: number
    levels: Array<{
      key: string
      productId: string | null
      quantity: number
      levelPoints: number
    }>
  }
  points: number
  lines: Array<{ kind: string; points: number; addedValueTnd: number; meta?: Record<string, unknown> }>
  capped: boolean
  tndPerPoint: number
  ruleSetId?: string
}

const DEFAULT_LEVELS: QuantityLevelPoint[] = [
  { units: 1, points: 0 },
  { units: 2, points: 5 },
  { units: 3, points: 10 },
]

/** Last step delta (points[n] − points[n−1]); used when extraUnitPoints is unset. */
export function defaultExtraUnitPoints(levels: QuantityLevelPoint[]): number {
  const sorted = [...levels].sort((a, b) => a.units - b.units)
  if (sorted.length < 2) return 0
  const last = sorted[sorted.length - 1]!
  const prev = sorted[sorted.length - 2]!
  return Math.max(0, last.points - prev.points)
}

export function parseQuantityLevels(raw: unknown): QuantityLevelPoint[] {
  const source = unwrapLevelsRaw(raw)
  if (!Array.isArray(source) || source.length === 0) return [...DEFAULT_LEVELS]
  const out: QuantityLevelPoint[] = []
  for (const row of source) {
    if (!row || typeof row !== 'object') continue
    const units = Number((row as { units?: unknown }).units)
    const points = Number((row as { points?: unknown }).points)
    if (!Number.isFinite(units) || units < 1) continue
    if (!Number.isFinite(points) || points < 0) continue
    out.push({ units: Math.floor(units), points })
  }
  out.sort((a, b) => a.units - b.units)
  return out.length ? out : [...DEFAULT_LEVELS]
}

/** Read optional extraUnitPoints from wrapped JSON `{ levels, extraUnitPoints }` or null if absent. */
export function parseExtraUnitPoints(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const v = (raw as { extraUnitPoints?: unknown }).extraUnitPoints
  if (v == null || v === '') return null
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0) return null
  return n
}

/** Persist levels (+ optional open-ended step) into the existing JSON column. */
export function serializeQuantityLevelsJson(
  levels: QuantityLevelPoint[],
  extraUnitPoints: number | null | undefined,
): { levels: QuantityLevelPoint[]; extraUnitPoints?: number } | QuantityLevelPoint[] {
  const sorted = [...levels].sort((a, b) => a.units - b.units)
  if (extraUnitPoints == null) return sorted
  return { levels: sorted, extraUnitPoints: Math.max(0, extraUnitPoints) }
}

function unwrapLevelsRaw(raw: unknown): unknown {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const levels = (raw as { levels?: unknown }).levels
    if (Array.isArray(levels)) return levels
  }
  return raw
}

export function parseQuantityOverrides(raw: unknown): QuantityProductOverride[] {
  if (!Array.isArray(raw)) return []
  const out: QuantityProductOverride[] = []
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue
    const productId = String((row as { productId?: unknown }).productId ?? '').trim()
    if (!productId) continue
    const levels = parseQuantityLevels((row as { levels?: unknown }).levels)
    const extraRaw = (row as { extraUnitPoints?: unknown }).extraUnitPoints
    let extraUnitPoints: number | null | undefined
    if (extraRaw != null && extraRaw !== '') {
      const n = Number(extraRaw)
      if (Number.isFinite(n) && n >= 0) extraUnitPoints = n
    }
    out.push(
      extraUnitPoints != null
        ? { productId, levels, extraUnitPoints }
        : { productId, levels },
    )
  }
  return out
}

/**
 * Points for a quantity: exact / floor match within defined levels;
 * above the highest level: lastLevelPoints + (qty − lastUnits) × extraUnitPoints
 * (extraUnitPoints defaults to the last step value).
 */
export function pointsForQuantity(
  qty: number,
  levels: QuantityLevelPoint[],
  extraUnitPoints?: number | null,
): number {
  if (qty <= 0) return 0
  const sorted = [...levels].sort((a, b) => a.units - b.units)
  if (!sorted.length) return 0
  const last = sorted[sorted.length - 1]!
  if (qty <= last.units) {
    let best = 0
    for (const row of sorted) {
      if (row.units <= qty) best = row.points
      else break
    }
    return best
  }
  const step =
    extraUnitPoints != null && Number.isFinite(extraUnitPoints)
      ? Math.max(0, extraUnitPoints)
      : defaultExtraUnitPoints(sorted)
  return last.points + (qty - last.units) * step
}

function lineKey(l: SellLine): string {
  if (l.variantId) return `v:${l.variantId}`
  if (l.productId) return `p:${l.productId}`
  if (l.sku) return `s:${l.sku}`
  return `u:${l.unitPrice}`
}

function productIdOf(l: SellLine): string | null {
  return l.productId ? String(l.productId) : null
}

function configForProduct(
  productId: string | null,
  rules: UpsellRuleSnapshot,
): { levels: QuantityLevelPoint[]; extraUnitPoints: number | null | undefined } {
  if (productId) {
    const ov = rules.quantityProductOverrides.find((o) => o.productId === productId)
    if (ov?.levels?.length) {
      return {
        levels: ov.levels,
        extraUnitPoints:
          ov.extraUnitPoints !== undefined ? ov.extraUnitPoints : rules.extraUnitPoints,
      }
    }
  }
  return {
    levels: rules.quantityLevelPoints.length
      ? rules.quantityLevelPoints
      : DEFAULT_LEVELS,
    extraUnitPoints: rules.extraUnitPoints,
  }
}

function aggregateByKey(lines: SellLine[]): Map<string, { qty: number; productId: string | null; subtotal: number }> {
  const map = new Map<string, { qty: number; productId: string | null; subtotal: number }>()
  for (const l of lines) {
    const key = lineKey(l)
    const prev = map.get(key)
    const qty = Number(l.quantity) || 0
    const sub = qty * (Number(l.unitPrice) || 0)
    if (prev) {
      prev.qty += qty
      prev.subtotal += sub
    } else {
      map.set(key, { qty, productId: productIdOf(l), subtotal: sub })
    }
  }
  return map
}

function subtotalOf(lines: SellLine[]): number {
  return roundMoney(
    lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0), 0),
  )
}

function applyCaps(
  lines: ScoredUpsellLine[],
  rules: UpsellRuleSnapshot,
  usedDaily?: number,
  usedMonthly?: number,
): { totalPoints: number; capped: boolean } {
  let totalPoints = roundPts(lines.reduce((s, l) => s + l.points, 0))
  let capped = false
  const dailyLeft =
    rules.dailyCap != null ? Math.max(0, rules.dailyCap - (usedDaily ?? 0)) : null
  const monthlyLeft =
    rules.monthlyCap != null
      ? Math.max(0, rules.monthlyCap - (usedMonthly ?? 0))
      : null
  const cap =
    dailyLeft != null && monthlyLeft != null
      ? Math.min(dailyLeft, monthlyLeft)
      : (dailyLeft ?? monthlyLeft)
  if (cap != null && totalPoints > cap) {
    capped = true
    const ratio = cap <= 0 ? 0 : cap / totalPoints
    for (const line of lines) {
      if (line.kind === 'DOWN_SELL') continue
      line.points = roundPts(line.points * ratio)
    }
    totalPoints = roundPts(lines.reduce((s, l) => s + l.points, 0))
  }
  return { totalPoints, capped }
}

function appendFixedAndProductBonuses(
  lines: ScoredUpsellLine[],
  delta: SellDelta,
  original: SellLine[],
  confirmed: SellLine[],
  rules: UpsellRuleSnapshot,
) {
  if (delta.upsellAmount > 0 && rules.fixedPointsQuantityUpsell > 0) {
    lines.push({
      kind: 'QUANTITY_UPSELL',
      addedValueTnd: 0,
      points: roundPts(rules.fixedPointsQuantityUpsell),
      meta: { fixed: true },
    })
  }
  if (delta.crossSellAmount > 0 && rules.fixedPointsCrossSell > 0) {
    lines.push({
      kind: 'CROSS_SELL',
      addedValueTnd: delta.crossSellAmount,
      points: roundPts(rules.fixedPointsCrossSell),
      meta: { fixed: true },
    })
  }
  if (delta.upgradeAmount > 0 && rules.fixedPointsUpgrade > 0) {
    lines.push({
      kind: 'UPGRADE',
      addedValueTnd: delta.upgradeAmount,
      points: roundPts(rules.fixedPointsUpgrade),
      meta: { fixed: true },
    })
  }
  if (delta.downSellAmount > 0) {
    lines.push({
      kind: 'DOWN_SELL',
      addedValueTnd: -delta.downSellAmount,
      points: 0,
    })
  }

  for (const bonus of rules.productBonuses ?? []) {
    if (!bonus.points || bonus.points <= 0) continue
    const hit = confirmed.some((l) => {
      if (bonus.variantId && l.variantId === bonus.variantId) return true
      if (bonus.productId && l.productId === bonus.productId) return true
      if (bonus.sku && l.sku === bonus.sku) return true
      return false
    })
    const wasAlready =
      hit &&
      original.some((l) => {
        if (bonus.variantId && l.variantId === bonus.variantId) return true
        if (bonus.productId && l.productId === bonus.productId) return true
        if (bonus.sku && l.sku === bonus.sku) return true
        return false
      })
    if (hit && !wasAlready) {
      lines.push({
        kind: 'PRODUCT_BONUS',
        addedValueTnd: 0,
        points: roundPts(bonus.points),
        meta: { ...bonus },
      })
    }
  }
}

function buildLevelSnapshot(
  agg: Map<string, { qty: number; productId: string | null; subtotal: number }>,
  rules: UpsellRuleSnapshot,
) {
  return [...agg.entries()].map(([key, row]) => {
    const cfg = configForProduct(row.productId, rules)
    return {
      key,
      productId: row.productId,
      quantity: row.qty,
      levelPoints: pointsForQuantity(row.qty, cfg.levels, cfg.extraUnitPoints),
    }
  })
}

/**
 * Points = only what the AGENT added vs originalLines snapshot.
 * AMOUNT: max(0, finalSubtotal − originalSubtotal) × pointsPerTndAdded
 * QUANTITY: sum(points(finalLevel) − points(originalLevel)) per product key; new product = full level points
 * Never negative base points. Fixed + product bonuses optional.
 */
export function scoreUpsellPoints(args: {
  original: SellLine[]
  confirmed: SellLine[]
  rules: UpsellRuleSnapshot
  usedDaily?: number
  usedMonthly?: number
}): {
  delta: SellDelta
  lines: ScoredUpsellLine[]
  totalPoints: number
  capped: boolean
  breakdown: UpsellPointsBreakdown
} {
  const method: UpsellPointsMethodKind =
    args.rules.method === 'QUANTITY' ? 'QUANTITY' : 'AMOUNT'
  const delta = computeSellDelta(args.original, args.confirmed)
  const lines: ScoredUpsellLine[] = []
  const beforeSub = subtotalOf(args.original)
  const afterSub = subtotalOf(args.confirmed)
  const beforeAgg = aggregateByKey(args.original)
  const afterAgg = aggregateByKey(args.confirmed)

  if (method === 'AMOUNT') {
    const net = Math.max(0, afterSub - beforeSub)
    const pts = roundPts(net * (args.rules.pointsPerTndAdded || 0))
    if (pts > 0 || net > 0) {
      lines.push({
        kind: 'QUANTITY_UPSELL',
        addedValueTnd: net,
        points: pts,
        meta: { method: 'AMOUNT', beforeSubtotal: beforeSub, afterSubtotal: afterSub },
      })
    }
  } else {
    const keys = new Set([...beforeAgg.keys(), ...afterAgg.keys()])
    for (const key of keys) {
      const before = beforeAgg.get(key)
      const after = afterAgg.get(key)
      const productId = after?.productId ?? before?.productId ?? null
      const cfg = configForProduct(productId, args.rules)
      const beforePts = pointsForQuantity(before?.qty ?? 0, cfg.levels, cfg.extraUnitPoints)
      const afterPts = pointsForQuantity(after?.qty ?? 0, cfg.levels, cfg.extraUnitPoints)
      const earned = Math.max(0, afterPts - beforePts)
      if (earned <= 0 && (before?.qty ?? 0) === (after?.qty ?? 0)) continue
      if (earned > 0 || (after?.qty ?? 0) !== (before?.qty ?? 0)) {
        lines.push({
          kind: 'QUANTITY_UPSELL',
          addedValueTnd: roundMoney((after?.subtotal ?? 0) - (before?.subtotal ?? 0)),
          points: roundPts(earned),
          meta: {
            method: 'QUANTITY',
            key,
            productId,
            beforeQty: before?.qty ?? 0,
            afterQty: after?.qty ?? 0,
            beforeLevelPoints: beforePts,
            afterLevelPoints: afterPts,
          },
        })
      }
    }
  }

  appendFixedAndProductBonuses(
    lines,
    delta,
    args.original,
    args.confirmed,
    args.rules,
  )

  // Avoid double-counting QUANTITY_UPSELL: amount/qty base line + fixed qty bonus are separate rows.
  // Cap applies to all positive lines.
  const { totalPoints, capped } = applyCaps(
    lines,
    args.rules,
    args.usedDaily,
    args.usedMonthly,
  )

  const breakdown: UpsellPointsBreakdown = {
    method,
    before: {
      subtotal: beforeSub,
      levels: buildLevelSnapshot(beforeAgg, args.rules),
    },
    after: {
      subtotal: afterSub,
      levels: buildLevelSnapshot(afterAgg, args.rules),
    },
    points: totalPoints,
    lines: lines.map((l) => ({
      kind: l.kind,
      points: l.points,
      addedValueTnd: l.addedValueTnd,
      meta: l.meta,
    })),
    capped,
    tndPerPoint: args.rules.tndPerPoint,
  }

  return { delta, lines, totalPoints, capped, breakdown }
}

/** Points proportionnels pour livraison partielle (0..1). */
export function scalePoints(points: number, ratio: number): number {
  const r = Math.min(1, Math.max(0, ratio))
  return roundPts(points * r)
}

function roundPts(n: number) {
  return Math.round(n * 1000) / 1000
}

function roundMoney(n: number) {
  return Math.round(n * 1000) / 1000
}
