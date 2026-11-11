import { Injectable } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'
import { createHash, randomBytes } from 'crypto'

import type {
  CarrierAdapter,
  CarrierCapabilities,
  CarrierOrderInput,
  CreateShipmentContext,
  CreateShipmentResult,
} from '../carrier.types'

const CAPABILITIES: CarrierCapabilities = {
  labels: { provided: true, printedByCarrier: false },
  statusUpdates: 'none',
  pickupRequest: false,
  cashReport: 'none',
}

/**
 * Livraison interne — pas d’API externe ; tracking only. The After Lead label is rendered at print time from
 * the shared template (browser print or server PDF), never stored with the shipment.
 */
@Injectable()
export class InternalDeliveryAdapter implements CarrierAdapter {
  readonly key = 'internal'
  readonly displayName = 'Livraison interne'
  readonly capabilities = CAPABILITIES

  async createShipment(
    order: CarrierOrderInput,
    _ctx: CreateShipmentContext,
  ): Promise<CreateShipmentResult> {
    const trackingNumber = this.generateTracking(order)
    return { trackingNumber, carrierRef: `INT-${trackingNumber}` }
  }

  async cancelShipment(_trackingNumber: string): Promise<void> {
    // Pas d’API — annulation locale uniquement.
  }

  mapRawStatus(raw: string): OrderStatus | null {
    const n = raw
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[\s-]+/g, '_')
    const map: Record<string, OrderStatus> = {
      SHIPPED: OrderStatus.SHIPPED,
      OUT_FOR_DELIVERY: OrderStatus.OUT_FOR_DELIVERY,
      EN_COURS: OrderStatus.OUT_FOR_DELIVERY,
      DELIVERED: OrderStatus.DELIVERED,
      LIVRE: OrderStatus.DELIVERED,
      DELIVERY_FAILED: OrderStatus.DELIVERY_FAILED,
      ECHEC: OrderStatus.DELIVERY_FAILED,
      RETURN_IN_TRANSIT: OrderStatus.RETURN_IN_TRANSIT,
      RETOUR: OrderStatus.RETURN_IN_TRANSIT,
      RETURNED: OrderStatus.RETURNED,
    }
    return map[n] ?? null
  }

  private generateTracking(order: CarrierOrderInput): string {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const salt = randomBytes(3).toString('hex').toUpperCase()
    const ref = (order.externalNumber ?? order.id.slice(-6)).replace(/[^A-Za-z0-9]/g, '')
    const hash = createHash('sha1')
      .update(`${order.id}:${day}:${salt}`)
      .digest('hex')
      .slice(0, 4)
      .toUpperCase()
    return `AL${day}${ref.slice(-6).toUpperCase()}${hash}${salt.slice(0, 2)}`
  }
}
