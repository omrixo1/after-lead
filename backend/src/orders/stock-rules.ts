import type { OrderStatus } from '@prisma/client'

import { LIFECYCLE_EDGES } from '../apps/core/lifecycle'
import { resolveStockEffect } from './order-stock-effects'
import type { StockEffect } from './order-transition.types'

export type StockRulePreset = {
  reserveAt: 'CONFIRMED'
  deductAt: 'SHIPPED' | 'DELIVERED'
  failedDeliveryRestock: 'on_return' | 'immediate'
}

export const DEFAULT_STOCK_RULES: StockRulePreset = {
  reserveAt: 'CONFIRMED',
  deductAt: 'SHIPPED',
  failedDeliveryRestock: 'on_return',
}

type Phase = 'free' | 'reserved' | 'out'

export function rulesForVersion(
  history: StockRulePreset[],
  current: StockRulePreset,
  currentVersion: number,
  orderVersion: number | null,
): StockRulePreset {
  const version = orderVersion ?? currentVersion
  if (version >= currentVersion) return current
  return history[version - 1] ?? current
}

export function parseStockRules(raw: unknown): StockRulePreset {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_STOCK_RULES }
  const row = raw as Partial<StockRulePreset>
  return {
    reserveAt: 'CONFIRMED',
    deductAt: row.deductAt === 'DELIVERED' ? 'DELIVERED' : 'SHIPPED',
    failedDeliveryRestock: row.failedDeliveryRestock === 'immediate' ? 'immediate' : 'on_return',
  }
}

export function resolveStockEffectForRules(
  from: OrderStatus,
  to: OrderStatus,
  rules: StockRulePreset,
  stockAlreadyOut = false,
): StockEffect {
  if (from === 'ON_HOLD' || to === 'ON_HOLD') return 'NONE'
  if (to === 'RETURNED' && rules.deductAt === 'DELIVERED' && !stockAlreadyOut) return 'RELEASE'
  const base = resolveStockEffect(from, to)
  if (rules.deductAt === 'DELIVERED' && base === 'SHIP' && to !== 'DELIVERED' && to !== 'LOST') {
    return 'NONE'
  }
  if (
    rules.deductAt === 'DELIVERED' &&
    to === 'DELIVERED' &&
    (from === 'SHIPPED' || from === 'OUT_FOR_DELIVERY' || from === 'STORE_PICKUP')
  ) {
    return 'SHIP'
  }
  if (
    rules.deductAt === 'DELIVERED' &&
    (from === 'SHIPPED' || from === 'OUT_FOR_DELIVERY') &&
    (to === 'CANCELLED' || to === 'RETURNED')
  ) {
    return to === 'RETURNED' ? 'RETURN' : 'RELEASE'
  }
  if (to === 'DELIVERY_FAILED' && rules.failedDeliveryRestock === 'immediate') {
    return rules.deductAt === 'SHIPPED' ? 'RETURN' : 'RELEASE'
  }
  return base
}

const CANONICAL_PATHS: OrderStatus[][] = [
  ['PENDING', 'CONFIRMED', 'PACKING', 'READY_TO_SHIP', 'SHIPPED', 'DELIVERED', 'RETURN_IN_TRANSIT', 'RETURNED'],
  ['PENDING', 'CONFIRMED', 'CANCELLED'],
  ['PENDING', 'CONFIRMED', 'PACKING', 'READY_TO_SHIP', 'SHIPPED', 'DELIVERY_FAILED', 'RETURN_IN_TRANSIT', 'RETURNED'],
  ['PENDING', 'CONFIRMED', 'STORE_PICKUP', 'DELIVERED'],
  ['PENDING', 'CONFIRMED', 'STORE_PICKUP', 'CANCELLED'],
  ['PENDING', 'CONFIRMED', 'PACKING', 'READY_TO_SHIP', 'SHIPPED', 'CANCELLED'],
]

/** Chaque chemin canonique qui réserve doit libérer ou déduire exactement une fois. */
export function validateStockRules(rules: StockRulePreset): string | null {
  if (rules.deductAt === 'DELIVERED' && rules.failedDeliveryRestock === 'immediate') {
    return 'Un échec avant déduction ne peut pas restituer une sortie. Attendez le retour.'
  }
  const paths =
    rules.failedDeliveryRestock === 'immediate'
      ? CANONICAL_PATHS.map((path) =>
          path.includes('DELIVERY_FAILED')
            ? path.slice(0, path.indexOf('DELIVERY_FAILED') + 1)
            : path,
        )
      : CANONICAL_PATHS
  for (const path of paths) {
    let phase: Phase = 'free'
    for (let i = 0; i < path.length - 1; i++) {
      const from = path[i]
      const to = path[i + 1]
      if (!LIFECYCLE_EDGES.some((edge) => edge.from === from && edge.to === to)) {
        return `Transition inconnue ${from} → ${to}`
      }
      const effect = resolveStockEffectForRules(from, to, rules, phase === 'out')
      if (effect === 'RESERVE') {
        if (phase !== 'free') return 'Une réserve se superpose à un stock déjà engagé.'
        phase = 'reserved'
      } else if (effect === 'SHIP') {
        if (phase !== 'reserved') return 'Le stock sortirait sans réserve, ou une seconde fois.'
        phase = 'out'
      } else if (effect === 'RELEASE') {
        if (phase !== 'reserved') return 'Une restitution annule une réserve qui n’existe pas.'
        phase = 'free'
      } else if (effect === 'RETURN') {
        if (phase !== 'out') return 'Un retour de stock sans sortie préalable.'
        phase = 'free'
      }
    }
    const end = path[path.length - 1]
    if (end === 'DELIVERED' && phase === 'reserved') {
      return 'La livraison laisse le stock réservé.'
    }
    if (end === 'CANCELLED' && phase === 'reserved') {
      return 'L’annulation laisse le stock réservé.'
    }
    if (end === 'RETURNED' && phase !== 'free') {
      return 'Le retour ne restitue pas le stock.'
    }
    if (end === 'DELIVERY_FAILED' && rules.failedDeliveryRestock === 'immediate' && phase !== 'free') {
      return 'L’échec de livraison ne restitue pas le stock.'
    }
  }
  return null
}
