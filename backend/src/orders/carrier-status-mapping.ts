import type { OrderStatus } from '@prisma/client'

import { mapExternalStatusHint } from '../apps/core/order-status'

/**
 * Contrat pour les futurs adaptateurs transporteur.
 * Chaque carrier mappe ses statuts bruts → OrderStatus normalisé After Lead.
 */
export type CarrierStatusMapping = {
  /** Clé stable (ex. 'manual', 'colissimo', ' Tunisia_express'). */
  readonly carrierKey: string
  readonly displayName: string
  mapRawStatus(raw: string): OrderStatus | null
}

/** Mapping manuel / générique — utilisé pour le drawer avant intégration carrier. */
export const ManualCarrierMapping: CarrierStatusMapping = {
  carrierKey: 'manual',
  displayName: 'Manuel',
  mapRawStatus(raw: string) {
    return mapExternalStatusHint(raw)
  },
}

const REGISTRY = new Map<string, CarrierStatusMapping>([
  [ManualCarrierMapping.carrierKey, ManualCarrierMapping],
])

export function registerCarrierMapping(mapping: CarrierStatusMapping) {
  REGISTRY.set(mapping.carrierKey, mapping)
}

export function getCarrierMapping(carrierKey: string): CarrierStatusMapping | null {
  return REGISTRY.get(carrierKey) ?? null
}

export function listCarrierMappings(): CarrierStatusMapping[] {
  return [...REGISTRY.values()]
}

/** Applique le mapping du carrier (ou fallback générique). */
export function mapCarrierRawStatus(
  carrierKey: string | null | undefined,
  raw: string | null | undefined,
): OrderStatus | null {
  if (!raw?.trim()) return null
  const mapping = carrierKey ? getCarrierMapping(carrierKey) : null
  if (mapping) return mapping.mapRawStatus(raw)
  return ManualCarrierMapping.mapRawStatus(raw)
}
