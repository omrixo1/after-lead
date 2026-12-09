import type { OrderStatus } from '@prisma/client'

/** Capacités déclarées par chaque adaptateur transporteur. */
export type CarrierCapabilities = {
  labels: {
    /** Le carrier fournit une étiquette (PDF/URL) à createShipment. */
    provided: boolean
    /** Les étiquettes sont imprimées par le livreur — skip imprint tenant. */
    printedByCarrier: boolean
  }
  statusUpdates: 'webhook' | 'polling' | 'none'
  pickupRequest: boolean
  cashReport: 'api' | 'file' | 'none'
  /** Création de colis en lot (une requête pour N commandes). */
  batchCreate?: boolean
  /** Étiquette HTML récupérable côté serveur (impression iframe). */
  labelHtml?: boolean
  /** Modification d’adresse après création. */
  changeAddress?: boolean
  /** Modification du téléphone après création. */
  changePhone?: boolean
  /** Modification du montant COD après création. */
  changePrice?: boolean
  /** Relance de livraison, éventuellement payante (confirmation des frais). */
  relanceWithFee?: boolean
  /** Réacheminement vers un autre destinataire. */
  reroute?: boolean
  /** Création d’un colis d’échange depuis un colis livré. */
  exchange?: boolean
}

export type ShipmentLabel = {
  type: 'pdf' | 'url'
  /** PDF buffer ou URL absolue. */
  data: Buffer | string
  contentType?: string
}

export type CreateShipmentResult = {
  trackingNumber: string
  label?: ShipmentLabel
  carrierRef?: string
}

export type CarrierOrderInput = {
  id: string
  externalNumber: string | null
  customerName: string
  customerPhone: string
  shippingAddress: string
  shippingCity: string
  shippingGov: string | null
  shippingNotes: string | null
  total: number
  currency: string
  isCod: boolean
  shippingFee: number
  lines: Array<{
    title: string
    quantity: number
    sku?: string | null
  }>
  warehouse?: {
    name: string
    address: string | null
    city: string | null
    governorate: string | null
    phone: string | null
  } | null
}

export type CarrierAccountCreds = Record<string, unknown>

export type CarrierSenderInfo = {
  name: string
  phone: string
  address: string
  city: string
  gov: string
}

export type LabelFormatKey = 'A6_THERMAL' | 'A4_1' | 'A4_4' | 'ZPL'

export type CreateShipmentContext = {
  account: {
    id: string
    carrierKey: string
    name: string
    credentials: CarrierAccountCreds
  }
  sender: CarrierSenderInfo
  labelFormat: LabelFormatKey
  pickupDate: Date
  /** URL courte signée https://app/s/{token} pour le QR (pas de PII). */
  qrUrl?: string
}

export interface CarrierAdapter {
  readonly key: string
  readonly displayName: string
  readonly capabilities: CarrierCapabilities
  createShipment(
    order: CarrierOrderInput,
    ctx: CreateShipmentContext,
  ): Promise<CreateShipmentResult>
  cancelShipment(
    trackingNumber: string,
    ctx: Pick<CreateShipmentContext, 'account'>,
  ): Promise<void>
  /** Statut brut carrier → OrderStatus normalisé (null = inconnu). */
  mapRawStatus(raw: string): OrderStatus | null
}
