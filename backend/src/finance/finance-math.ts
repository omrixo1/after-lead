/**
 * Calculs purs Finance (testables sans Prisma).
 * Alignés sur docs/METRICS.md pour CA / Encaissé / Livrées.
 */

import { dinarsToMillimes, sumMillimes } from './money'

export const DELIVERED_STATUSES = new Set(['DELIVERED', 'PAID', 'PARTIALLY_DELIVERED'])
export const PAID_STATUS = 'PAID'
/** « À encaisser » (Finance + Accueil) : livrées, COD pas encore reversé. */
export const TO_COLLECT_STATUSES = ['DELIVERED', 'PARTIALLY_DELIVERED'] as const

export type PlOrderInput = {
  status: string
  total: number | string | { toString(): string }
  codCollectedAmount?: number | string | { toString(): string } | null
  deliveryFee?: number | string | { toString(): string } | null
  returnFee?: number | string | { toString(): string } | null
  relanceFees?: number | string | { toString(): string } | null
  otherFees?: number | string | { toString(): string } | null
  shippingTotalCost?: number | string | { toString(): string } | null
  /** Coût marchandises (déjà en millimes) si pré-calculé. */
  cogsMillimes?: number
  boutiqueId?: string | null
  channelKey?: string | null
  /** Commande gratuite : hors CA, le coût reste dans le P&L. */
  isFree?: boolean
}

export type PlExpenseInput = {
  amountMillimes: number
  categoryKey?: string
}

export type PlResult = {
  revenueDeliveredMillimes: number
  collectedMillimes: number
  toCollectMillimes: number
  cogsMillimes: number
  shippingCostMillimes: number
  expensesMillimes: number
  payrollMillimes: number
  netMillimes: number
  marginPct: number | null
}

/** Coût transporteur d’une commande (millimes). */
export function orderShippingCostMillimes(o: PlOrderInput): number {
  if (o.shippingTotalCost != null && o.shippingTotalCost !== '') {
    return dinarsToMillimes(o.shippingTotalCost)
  }
  return sumMillimes([
    dinarsToMillimes(o.deliveryFee),
    dinarsToMillimes(o.returnFee),
    dinarsToMillimes(o.relanceFees),
    dinarsToMillimes(o.otherFees),
  ])
}

/** Encaissé METRICS : PAID → codCollectedAmount ?? total. */
export function orderCollectedMillimes(o: PlOrderInput): number {
  if (o.status !== PAID_STATUS) return 0
  if (o.codCollectedAmount != null && o.codCollectedAmount !== '') {
    return dinarsToMillimes(o.codCollectedAmount)
  }
  return dinarsToMillimes(o.total)
}

/** À encaisser : total des livrées non PAID. Source unique Finance + Accueil. */
export function orderToCollectMillimes(o: Pick<PlOrderInput, 'status' | 'total'>): number {
  return (TO_COLLECT_STATUSES as readonly string[]).includes(o.status)
    ? dinarsToMillimes(o.total)
    : 0
}

/**
 * P&L période.
 * - CA livré = SUM(total) des livrées
 * - Encaissé = PAID
 * - À encaisser = livrées non PAID (total − déjà partiel si besoin : ici total des non-PAID livrées)
 * - Résultat net = CA − COGS − frais livr. − dépenses − salaires
 * - Marge % = net / CA
 */
export function computePl(args: {
  orders: PlOrderInput[]
  expensesMillimes: number
  payrollMillimes: number
}): PlResult {
  let revenue = 0
  let collected = 0
  let toCollect = 0
  let cogs = 0
  let shipping = 0

  for (const o of args.orders) {
    if (!DELIVERED_STATUSES.has(o.status)) continue
    const totalM = o.isFree ? 0 : dinarsToMillimes(o.total)
    revenue += totalM
    cogs += o.cogsMillimes ?? 0
    shipping += orderShippingCostMillimes(o)
    if (!o.isFree) {
      collected += orderCollectedMillimes(o)
      toCollect += orderToCollectMillimes(o)
    }
  }

  const net =
    revenue - cogs - shipping - args.expensesMillimes - args.payrollMillimes
  const marginPct = revenue === 0 ? null : Math.round((net / revenue) * 1000) / 10

  return {
    revenueDeliveredMillimes: revenue,
    collectedMillimes: collected,
    toCollectMillimes: toCollect,
    cogsMillimes: cogs,
    shippingCostMillimes: shipping,
    expensesMillimes: args.expensesMillimes,
    payrollMillimes: args.payrollMillimes,
    netMillimes: net,
    marginPct,
  }
}

export type BonusTier = { minDelivered: number; bonusMillimes: number }

/**
 * Commission agent : perConfirmed × nConfirm + perDelivered × nDelivered + palier.
 * Les paliers sont triés par minDelivered croissant ; le plus haut atteint s’applique.
 */
export function computeCommission(args: {
  confirmedCount: number
  deliveredCount: number
  perConfirmedMillimes: number
  perDeliveredMillimes: number
  bonusTiers?: BonusTier[] | null
}): { commissionsMillimes: number; bonusMillimes: number; breakdown: Record<string, number> } {
  const fromConfirmed = args.confirmedCount * args.perConfirmedMillimes
  const fromDelivered = args.deliveredCount * args.perDeliveredMillimes
  let bonus = 0
  const tiers = [...(args.bonusTiers ?? [])].sort((a, b) => a.minDelivered - b.minDelivered)
  for (const tier of tiers) {
    if (args.deliveredCount >= tier.minDelivered) bonus = tier.bonusMillimes
  }
  return {
    commissionsMillimes: fromConfirmed + fromDelivered,
    bonusMillimes: bonus,
    breakdown: {
      confirmedCount: args.confirmedCount,
      deliveredCount: args.deliveredCount,
      fromConfirmed,
      fromDelivered,
      bonus,
    },
  }
}

/** Net paie = base + commissions + bonus − avances. */
export function computePayrollNet(args: {
  baseMillimes: number
  commissionsMillimes: number
  bonusMillimes: number
  advancesMillimes: number
}): number {
  return (
    args.baseMillimes +
    args.commissionsMillimes +
    args.bonusMillimes -
    args.advancesMillimes
  )
}

export type CostAllocationMethod = 'BY_QTY' | 'BY_VALUE'

/**
 * Coût unitaire landed après répartition des frais annexes.
 * BY_QTY : au prorata des quantités ; BY_VALUE : au prorata (qty × unitCost).
 * newCost = (oldQty * oldCost + recvQty * landed) / (oldQty + recvQty)
 */
export function allocateExtraCosts(
  lines: Array<{ qty: number; unitCostMillimes: number }>,
  extraCostMillimes: number,
  method: CostAllocationMethod = 'BY_QTY',
): number[] {
  if (lines.length === 0) return []
  if (extraCostMillimes <= 0) return lines.map((l) => l.unitCostMillimes)

  const weights = lines.map((l) =>
    method === 'BY_VALUE'
      ? Math.max(0, l.qty * l.unitCostMillimes)
      : Math.max(0, l.qty),
  )
  const totalWeight = weights.reduce((s, w) => s + w, 0)
  if (totalWeight <= 0) return lines.map((l) => l.unitCostMillimes)

  let allocated = 0
  const landed: number[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const share =
      i === lines.length - 1
        ? extraCostMillimes - allocated
        : Math.round((extraCostMillimes * weights[i]!) / totalWeight)
    allocated += share
    const perUnit = line.qty > 0 ? Math.round(share / line.qty) : 0
    landed.push(line.unitCostMillimes + perUnit)
  }
  return landed
}

/** Total reçu (lignes) + frais annexes, en millimes. */
export function purchaseReceivedValueMillimes(args: {
  lines: Array<{ qtyReceived: number; landedUnitCostMillimes: number | null; unitCostMillimes: number }>
  extraCostMillimes?: number
}): number {
  const linesTotal = args.lines.reduce((s, l) => {
    const unit = l.landedUnitCostMillimes ?? l.unitCostMillimes
    return s + l.qtyReceived * unit
  }, 0)
  // Les frais sont déjà dans landedUnitCost — ne pas recompter extra.
  return linesTotal
}

/** Solde dû = valeur reçue − payé (jamais négatif). */
export function purchaseBalanceDueMillimes(receivedValue: number, paidMillimes: number): number {
  return Math.max(0, receivedValue - paidMillimes)
}

export function weightedAverageCost(args: {
  oldQty: number
  oldCostMillimes: number
  recvQty: number
  landedUnitCostMillimes: number
}): number {
  const totalQty = args.oldQty + args.recvQty
  if (totalQty <= 0) return args.landedUnitCostMillimes
  if (args.oldQty <= 0) return args.landedUnitCostMillimes
  return Math.round(
    (args.oldQty * args.oldCostMillimes + args.recvQty * args.landedUnitCostMillimes) /
      totalQty,
  )
}

export type MatchCandidate = {
  orderId: string
  /** Références possibles (carrierRef, nid, tracking…). */
  refs: string[]
  expectedMillimes: number
}

/**
 * Appariement auto : référence normalisée exacte, puis montant exact unique.
 */
export function autoMatchRemittance(args: {
  reference: string | null | undefined
  amountMillimes: number
  candidates: MatchCandidate[]
}): { orderId: string; amountMillimes: number }[] {
  const ref = (args.reference ?? '').trim().toLowerCase()
  if (ref) {
    const byRef = args.candidates.filter((c) =>
      c.refs.some((r) => r.trim().toLowerCase() === ref),
    )
    if (byRef.length === 1) {
      return [{ orderId: byRef[0]!.orderId, amountMillimes: byRef[0]!.expectedMillimes }]
    }
  }
  const byAmount = args.candidates.filter((c) => c.expectedMillimes === args.amountMillimes)
  if (byAmount.length === 1) {
    return [{ orderId: byAmount[0]!.orderId, amountMillimes: byAmount[0]!.expectedMillimes }]
  }
  return []
}

export type AgingBucket = '0-7' | '8-15' | '16-30' | '30+'

export function agingBucket(deliveredAt: Date, now: Date): AgingBucket {
  const days = Math.floor((now.getTime() - deliveredAt.getTime()) / 86_400_000)
  if (days <= 7) return '0-7'
  if (days <= 15) return '8-15'
  if (days <= 30) return '16-30'
  return '30+'
}

export const DEFAULT_EXPENSE_CATEGORIES: Array<{
  key: string
  nameFr: string
  nameEn: string
  nameAr: string
  sortOrder: number
}> = [
  { key: 'ads', nameFr: 'Publicité (Meta, TikTok)', nameEn: 'Advertising (Meta, TikTok)', nameAr: 'إعلانات', sortOrder: 10 },
  { key: 'marketing_samples', nameFr: 'Marketing / échantillons', nameEn: 'Marketing / samples', nameAr: 'تسويق / عينات', sortOrder: 15 },
  { key: 'packaging', nameFr: 'Emballage', nameEn: 'Packaging', nameAr: 'تغليف', sortOrder: 20 },
  { key: 'rent', nameFr: 'Loyer', nameEn: 'Rent', nameAr: 'إيجار', sortOrder: 30 },
  { key: 'utilities', nameFr: 'Électricité/Internet', nameEn: 'Electricity/Internet', nameAr: 'كهرباء/إنترنت', sortOrder: 40 },
  { key: 'tools', nameFr: 'Outils & abonnements', nameEn: 'Tools & subscriptions', nameAr: 'أدوات واشتراكات', sortOrder: 50 },
  { key: 'transport', nameFr: 'Transport', nameEn: 'Transport', nameAr: 'نقل', sortOrder: 60 },
  { key: 'bank', nameFr: 'Frais bancaires', nameEn: 'Bank fees', nameAr: 'رسوم بنكية', sortOrder: 70 },
  { key: 'payroll', nameFr: 'Salaires & commissions', nameEn: 'Salaries & commissions', nameAr: 'رواتب وعمولات', sortOrder: 80 },
  { key: 'misc', nameFr: 'Divers', nameEn: 'Miscellaneous', nameAr: 'متنوع', sortOrder: 90 },
]
