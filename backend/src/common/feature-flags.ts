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

/**
 * WMS_VISUAL_DESIGNER — ancien plan graphique (designer, carte live, 3D).
 * Défaut : désactivé ; la page Structure (formulaires) le remplace.
 * Les lectures live (/v1 layout, occupancy) restent servies pour l’app staff.
 */
export function isWmsVisualDesignerEnabled(): boolean {
  const v = (process.env.WMS_VISUAL_DESIGNER ?? 'false').trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes' || v === 'on'
}

/** 404 pour les écritures du designer graphique — flag off. */
export function assertWmsVisualDesignerOn(): void {
  if (!isWmsVisualDesignerEnabled()) {
    throw new NotFoundException()
  }
}

/** Clé carrier pour le mode built-in sans compte transporteur. */
export const CARRIER_NONE = 'none' as const
