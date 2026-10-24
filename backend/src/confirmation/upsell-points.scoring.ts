import type { SellDelta, SellLine } from '../analytics/sell-delta'
import { computeSellDelta } from '../analytics/sell-delta'

export type ProductBonusRule = {
  productId?: string
  variantId?: string
  sku?: string
  points: number
}

export type UpsellRuleSnapshot = {
  pointsPerTndAdded: number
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

export function scoreUpsellPoints(args: {
  original: SellLine[]
  confirmed: SellLine[]
  rules: UpsellRuleSnapshot
  /** Points déjà comptés aujourd’hui / ce mois (hors cette commande). */
  usedDaily?: number
  usedMonthly?: number
}): { delta: SellDelta; lines: ScoredUpsellLine[]; totalPoints: number; capped: boolean } {
  const delta = computeSellDelta(args.original, args.confirmed)
  const lines: ScoredUpsellLine[] = []

  if (delta.upsellAmount > 0 || args.rules.fixedPointsQuantityUpsell > 0) {
    if (delta.upsellAmount > 0 || delta.netValueAdded > 0) {
      const fromValue =
        delta.upsellAmount > 0
          ? delta.upsellAmount * args.rules.pointsPerTndAdded
          : 0
      const pts = fromValue + (delta.upsellAmount > 0 ? args.rules.fixedPointsQuantityUpsell : 0)
      if (pts > 0 || delta.upsellAmount > 0) {
        lines.push({
          kind: 'QUANTITY_UPSELL',
          addedValueTnd: delta.upsellAmount,
          points: roundPts(pts),
        })
      }
    }
  }

  if (delta.crossSellAmount > 0) {
    const pts =
      delta.crossSellAmount * args.rules.pointsPerTndAdded +
      args.rules.fixedPointsCrossSell
    lines.push({
      kind: 'CROSS_SELL',
      addedValueTnd: delta.crossSellAmount,
      points: roundPts(pts),
    })
  }

  if (delta.upgradeAmount > 0) {
    const pts =
      delta.upgradeAmount * args.rules.pointsPerTndAdded + args.rules.fixedPointsUpgrade
    lines.push({
      kind: 'UPGRADE',
      addedValueTnd: delta.upgradeAmount,
      points: roundPts(pts),
    })
  }

  if (delta.downSellAmount > 0) {
    lines.push({
      kind: 'DOWN_SELL',
      addedValueTnd: -delta.downSellAmount,
      points: 0,
    })
  }

  // Remise : si la somme des ajouts classés > netValueAdded, on réduit proportionnellement
  // les points (hors DOWN_SELL / PRODUCT_BONUS).
  const classifiedAdd =
    delta.upsellAmount + delta.crossSellAmount + delta.upgradeAmount
  if (classifiedAdd > 0 && delta.netValueAdded < classifiedAdd) {
    const ratio = delta.netValueAdded / classifiedAdd
    for (const line of lines) {
      if (line.kind === 'DOWN_SELL' || line.kind === 'PRODUCT_BONUS') continue
      line.points = roundPts(line.points * ratio)
      line.addedValueTnd = roundMoney(line.addedValueTnd * ratio)
    }
  }

  for (const bonus of args.rules.productBonuses ?? []) {
    if (!bonus.points || bonus.points <= 0) continue
    const hit = args.confirmed.some((l) => {
      if (bonus.variantId && l.variantId === bonus.variantId) return true
      if (bonus.productId && l.productId === bonus.productId) return true
      if (bonus.sku && l.sku === bonus.sku) return true
      return false
    })
    const wasAlready =
      hit &&
      args.original.some((l) => {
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

  let totalPoints = roundPts(lines.reduce((s, l) => s + l.points, 0))
  let capped = false
  const dailyLeft =
    args.rules.dailyCap != null
      ? Math.max(0, args.rules.dailyCap - (args.usedDaily ?? 0))
      : null
  const monthlyLeft =
    args.rules.monthlyCap != null
      ? Math.max(0, args.rules.monthlyCap - (args.usedMonthly ?? 0))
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

  return { delta, lines, totalPoints, capped }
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
