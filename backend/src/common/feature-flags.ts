/**
 * Feature flags (env).
 * FEATURE_INTERNAL_DELIVERY — Livraison interne (courier mobile, cash COD, adaptateur).
 * Défaut : désactivé (coming soon). Code conservé derrière le flag.
 */
export function isInternalDeliveryEnabled(): boolean {
  const v = (process.env.FEATURE_INTERNAL_DELIVERY ?? 'false').trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes' || v === 'on'
}

/** Clé carrier pour le mode built-in sans compte transporteur. */
export const CARRIER_NONE = 'none' as const
