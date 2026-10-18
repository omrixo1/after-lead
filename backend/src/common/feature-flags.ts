import { NotFoundException } from '@nestjs/common'

/**
 * Feature flags (env).
 * FEATURE_INTERNAL_DELIVERY — Livraison interne (courier mobile, cash COD, adaptateur).
 * Défaut : désactivé (coming soon). Code conservé derrière le flag.
 */
export function isInternalDeliveryEnabled(): boolean {
  const v = (process.env.FEATURE_INTERNAL_DELIVERY ?? 'false').trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes' || v === 'on'
}

/** 404 pour /courier/*, courier-link, cash — flag off. */
export function assertInternalDeliveryOn(): void {
  if (!isInternalDeliveryEnabled()) {
    throw new NotFoundException()
  }
}

/** Clé carrier pour le mode built-in sans compte transporteur. */
export const CARRIER_NONE = 'none' as const
