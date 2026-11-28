import { Injectable } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'
import { randomBytes } from 'crypto'

import type {
  CarrierAdapter,
  CarrierCapabilities,
  CarrierOrderInput,
  CreateShipmentContext,
  CreateShipmentResult,
} from '../carrier.types'

const CAPABILITIES: CarrierCapabilities = {
  labels: { provided: false, printedByCarrier: false },
  statusUpdates: 'none',
  pickupRequest: false,
  cashReport: 'none',
}

/**
 * « Mode test »: a sandbox carrier for our own test workspaces. No network call — it validates the parcel like a real
 * carrier would (address, phone) and answers with a fake tracking number, so the whole scan → send → bordereau flow
 * can be exercised without touching a real carrier account. Tenant access is enforced by `assertCarrierCallAllowed`.
 */
@Injectable()
export class MockCarrierAdapter implements CarrierAdapter {
  readonly key = 'test'
  readonly displayName = 'Transporteur test'
  readonly capabilities = CAPABILITIES

  async createShipment(order: CarrierOrderInput, _ctx: CreateShipmentContext): Promise<CreateShipmentResult> {
    const address = order.shippingAddress?.trim() ?? ''
    const phone = (order.customerPhone ?? '').replace(/\D/g, '')
    if (address.length < 5) throw new Error('Adresse incomplète (transporteur test)')
    if (phone.length < 8) throw new Error('Téléphone invalide (transporteur test)')
    if (order.shippingNotes?.includes('[test-carrier-fail]')) throw new Error('Refus simulé (transporteur test)')
    const trackingNumber = `TST${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString('hex').toUpperCase()}`
    return { trackingNumber, carrierRef: trackingNumber }
  }

  async cancelShipment(): Promise<void> {
    // Nothing exists on the other side.
  }

  mapRawStatus(): OrderStatus | null {
    return null
  }
}
