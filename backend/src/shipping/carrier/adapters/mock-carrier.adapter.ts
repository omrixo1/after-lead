import { Injectable } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'
import { carrierAddressLine } from '@afterlead/shared'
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
 * carrier would (address, phone) and answers with a fake tracking number, so the whole scan → send → manifest flow
 * can be exercised without touching a real carrier account. Tenant access is enforced by `assertCarrierCallAllowed`.
 */
@Injectable()
export class MockCarrierAdapter implements CarrierAdapter {
  readonly key = 'test'
  readonly displayName = 'Livreur test'
  readonly capabilities = CAPABILITIES

  /** Parcels « created at the carrier », by order: what a real carrier looks up by reference before creating. */
  private readonly parcels = new Map<string, string>()
  private readonly timeouts = new Map<string, number>()

  /** Test helper: how many parcels exist at this sandbox carrier. */
  parcelCount(): number {
    return this.parcels.size
  }

  async createShipment(order: CarrierOrderInput, _ctx: CreateShipmentContext): Promise<CreateShipmentResult> {
    const known = this.parcels.get(order.id)
    const address = carrierAddressLine(order.shippingAddress, order.shippingCity, order.shippingGov)
    const phone = (order.customerPhone ?? '').replace(/\D/g, '')
    if (!known) {
      if (!address) throw new Error('Adresse incomplète (livreur test)')
      if (phone.length < 8) throw new Error('Téléphone invalide (livreur test)')
      if (order.shippingNotes?.includes('[test-carrier-fail]')) throw new Error('Refus simulé (livreur test)')
    }
    const created = known ?? this.newTracking()
    // Idempotent like the real carriers: the order id is the reference, a parcel is never created twice.
    this.parcels.set(order.id, created)
    // « [test-carrier-timeout:N] »: the parcel is created but the answer is lost, N times in a row.
    const m = /\[test-carrier-timeout(?::(\d+))?\]/.exec(order.shippingNotes ?? '')
    if (m) {
      const done = this.timeouts.get(order.id) ?? 0
      if (done < Number(m[1] ?? 1)) {
        this.timeouts.set(order.id, done + 1)
        throw new Error('timeout : pas de réponse du livreur test')
      }
    }
    return { trackingNumber: created, carrierRef: created }
  }

  private newTracking() {
    return `TST${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString('hex').toUpperCase()}`
  }

  /** When set, the next cancelShipment calls throw (e2e: carrier refuses). */
  refuseCancel = false

  async cancelShipment(): Promise<void> {
    if (this.refuseCancel) throw new Error('Refus simulé (livreur test)')
  }

  mapRawStatus(): OrderStatus | null {
    return null
  }
}
