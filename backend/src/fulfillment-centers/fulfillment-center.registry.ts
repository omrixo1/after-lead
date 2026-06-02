import { Injectable } from '@nestjs/common'

import { ShipperFulfillmentCenterAdapter } from './adapters/shipper-fulfillment-center.adapter'
import { FULFILLMENT_CENTER_PARTNER_IDS } from './fulfillment-center.constants'
import type { FulfillmentCenterAdapter } from './fulfillment-center.types'

@Injectable()
export class FulfillmentCenterRegistry {
  private readonly byId: Map<string, FulfillmentCenterAdapter>

  constructor(shipper: ShipperFulfillmentCenterAdapter) {
    this.byId = new Map([[shipper.partnerId, shipper]])
  }

  resolve(partnerId: string | null | undefined): FulfillmentCenterAdapter | null {
    const id = partnerId?.trim()
    if (!id) return null
    return this.byId.get(id) ?? null
  }

  supportedPartnerIds(): string[] {
    return [FULFILLMENT_CENTER_PARTNER_IDS.SHIPPER]
  }
}
