import { Injectable } from '@nestjs/common'

import { FULFILLMENT_CENTER_PARTNER_IDS } from '../fulfillment-center.constants'
import type {
  FulfillmentCenterAdapter,
  FulfillmentCenterCreateOrderInput,
  FulfillmentCenterCreateOrderResult,
} from '../fulfillment-center.types'
import { ShipperApiClient } from './shipper-api.client'

@Injectable()
export class ShipperFulfillmentCenterAdapter implements FulfillmentCenterAdapter {
  readonly partnerId = FULFILLMENT_CENTER_PARTNER_IDS.SHIPPER

  async createOrder(
    input: FulfillmentCenterCreateOrderInput,
  ): Promise<FulfillmentCenterCreateOrderResult> {
    const client = new ShipperApiClient(
      input.credentials.apiKey,
      input.credentials.apiBaseUrl ?? undefined,
    )
    const payload = {
      address: {
        name: input.recipientName.trim(),
        phone1: input.phone1.trim(),
        phone2: input.phone2?.trim() || null,
        address1: input.address1.trim(),
        address2: input.address2?.trim() || null,
        division_1: input.division1?.trim() || null,
        division_2: input.division2?.trim() || null,
        country: input.countryCode.trim().toUpperCase() || 'TN',
      },
      items: input.lines.map((l) => ({
        id: l.partnerProductId,
        quantity: Math.max(1, Math.trunc(l.quantity)),
        ...(l.totalPrice != null ? { total_price: l.totalPrice } : {}),
      })),
      shipping_total: input.shippingTotal ?? 0,
      is_cod: input.isCod,
      auto_fulfill: input.autoFulfill,
      with_confirmation: input.withConfirmation,
      ...(input.storeName?.trim() ? { store_name: input.storeName.trim() } : {}),
      external_order_id: input.externalOrderId,
      ...(input.externalOrderUrl?.trim()
        ? { external_order_url: input.externalOrderUrl.trim() }
        : {}),
    }
    const created = await client.createOrder(payload)
    return {
      externalOrderId: String(created.id),
      raw: created,
    }
  }
}
