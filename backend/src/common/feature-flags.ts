import { BadRequestException, NotFoundException } from '@nestjs/common'
import { apiMessage } from './api-text'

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
 * FEATURE_SHIPPER_FULFILLMENT — Shipper en mode fulfillment (3PL : envoi des commandes
 * et du stock chez Shipper). Défaut : désactivé ; le seul envoi est la modale
 * « Scanner les colis » (Shipper en livraison seule). Code conservé derrière le flag.
 */
export function isShipperFulfillmentEnabled(): boolean {
  const v = (process.env.FEATURE_SHIPPER_FULFILLMENT ?? 'false').trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes' || v === 'on'
}

/**
 * FEATURE_WAREHOUSE_AUTO_RELEASE — transmission automatique à l'entrepôt (à la confirmation
 * ou par créneaux). Défaut : désactivé ; la libération reste manuelle. Les réglages
 * « mode de libération » sont ignorés par le backend. Code conservé derrière le flag.
 */
export function isWarehouseAutoReleaseEnabled(): boolean {
  const v = (process.env.FEATURE_WAREHOUSE_AUTO_RELEASE ?? 'false').trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes' || v === 'on'
}

/**
 * FEATURE_LEGACY_MANIFESTS — création / ajout manuel de colis aux manifestes (ancienne
 * « Manifestes »). Défaut : désactivé ; les manifestes sont créés uniquement par
 * l'envoi depuis « Scanner les colis » (historique en lecture seule). Code conservé.
 */
export function isLegacyManifestEditingEnabled(): boolean {
  const v = (process.env.FEATURE_LEGACY_MANIFESTS ?? 'false').trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes' || v === 'on'
}

/** 400 pour les créations/ajouts manuels de manifeste — flag off. */
export function assertLegacyManifestEditingOn(): void {
  if (!isLegacyManifestEditingEnabled()) {
    throw new BadRequestException(apiMessage('shipping.manifestOnlyViaScan'))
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

/**
 * HR_MODULE_ENABLED — Équipe & RH (employees, leave, task pay under Paie; presence/payslips later).
 * Défaut : désactivé en prod ; on en local via NODE_ENV≠production ou HR_MODULE_ENABLED=true.
 * Les routes Nest `/hr/*` (après migration) doivent appeler assertHrModuleOn().
 * Le front lit VITE_HR_MODULE_ENABLED / DEV et reste en mock tant que VITE_HR_API_LIVE≠true.
 */
export function isHrModuleEnabled(): boolean {
  const v = (process.env.HR_MODULE_ENABLED ?? '').trim().toLowerCase()
  if (v === '1' || v === 'true' || v === 'yes' || v === 'on') return true
  if (v === '0' || v === 'false' || v === 'no' || v === 'off') return false
  return process.env.NODE_ENV !== 'production'
}

/** 404 pour /hr/* — flag off. */
export function assertHrModuleOn(): void {
  if (!isHrModuleEnabled()) {
    throw new NotFoundException()
  }
}

/** Clé carrier pour le mode built-in sans compte transporteur. */
export const CARRIER_NONE = 'none' as const
