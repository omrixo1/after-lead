import { BadRequestException, Injectable } from '@nestjs/common'

import {
  BaseChannelAdapter,
  type ChannelCatalogVariant,
  type ChannelIntegrationForAdapter,
  type ChannelOAuthCallbackParams,
  type ChannelOAuthUrlParams,
  type NormalizedOrder,
} from '../base-channel.adapter'
import type {
  ChannelApiClient,
  ChannelOAuthCallbackResult,
  ChannelWebhookRegistrationResult,
} from '../channel-api.types'

class ApiChannelNoopClient implements ChannelApiClient {
  async get(): Promise<never> {
    throw new Error('API channel is push-only')
  }
  async post(): Promise<never> {
    throw new Error('API channel is push-only')
  }
}

function fieldStr(v: unknown): string {
  if (v == null) return ''
  return String(v).trim()
}

function fieldNum(v: unknown): number {
  const n = Number.parseFloat(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

export function mapApiStatusToErp(status: string | null | undefined): NormalizedOrder['status'] {
  const s = (status ?? '').trim().toUpperCase()
  if (s === 'OPEN' || s === 'PENDING') return 'OPEN'
  if (s === 'CONFIRMED') return 'CONFIRMED'
  if (s === 'SHIPPED') return 'SHIPPED'
  if (s === 'CANCELLED' || s === 'CANCELED') return 'CANCELLED'
  if (s === 'RETURNED') return 'RETURNED'
  return 'OPEN'
}

@Injectable()
export class ApiAdapter extends BaseChannelAdapter {
  readonly type = 'API' as const

  private readonly noopClient = new ApiChannelNoopClient()

  normalizeOrder(orderPayload: Record<string, unknown>): NormalizedOrder {
    const sourceOrderId = fieldStr(
      orderPayload.id ?? orderPayload.external_order_id ?? orderPayload.sourceOrderId,
    )
    if (!sourceOrderId) {
      throw new BadRequestException('Order id is required')
    }

    const lineItemsRaw = Array.isArray(orderPayload.lineItems)
      ? orderPayload.lineItems
      : Array.isArray(orderPayload.items)
        ? orderPayload.items
        : []
    const lineItems = lineItemsRaw.map((item) => {
      const row = item as Record<string, unknown>
      const sourceVariantId =
        fieldStr(row.sourceVariantId ?? row.variantId ?? row.id) || undefined
      const sourceProductId = fieldStr(row.sourceProductId ?? row.productId) || undefined
      return {
        channelType: this.type,
        sourceVariantId,
        sourceProductId,
        channelSku: fieldStr(row.sku ?? row.channelSku) || null,
        name: fieldStr(row.name ?? row.title) || 'Article',
        quantity: Math.max(1, Math.trunc(fieldNum(row.quantity) || 1)),
        price: row.price == null || row.price === '' ? null : fieldNum(row.price),
      }
    })

    const shippingRaw =
      orderPayload.shippingAddress ?? orderPayload.address
    const shipping = shippingRaw as Record<string, unknown> | null | undefined
    const shippingAddress =
      shipping && typeof shipping === 'object'
        ? {
            address1: fieldStr(shipping.address1 ?? shipping.line1),
            address2: fieldStr(shipping.address2 ?? shipping.line2),
            city: fieldStr(
              shipping.division_2 ??
                shipping.division2 ??
                shipping.city,
            ),
            zip: fieldStr(shipping.zip ?? shipping.postcode),
            country: fieldStr(shipping.country),
            phone: fieldStr(shipping.phone1 ?? shipping.phone),
            name: fieldStr(shipping.name ?? orderPayload.customerName),
            division1: fieldStr(shipping.division_1 ?? shipping.division1) || null,
            division2: fieldStr(shipping.division_2 ?? shipping.division2) || null,
          }
        : null

    const statusRaw =
      typeof orderPayload.status === 'string' ? orderPayload.status : 'OPEN'
    const status = mapApiStatusToErp(statusRaw)

    const createdAtRaw = orderPayload.createdAt ?? orderPayload.sourceCreatedAt
    const updatedAtRaw = orderPayload.updatedAt ?? orderPayload.sourceUpdatedAt

    return {
      sourceOrderId,
      sourceOrderNumber:
        fieldStr(orderPayload.orderNumber ?? orderPayload.sourceOrderNumber) || sourceOrderId,
      status,
      fulfillmentStatus: fieldStr(orderPayload.fulfillmentStatus) || statusRaw || null,
      financialStatus: fieldStr(orderPayload.financialStatus ?? orderPayload.paymentMethod) || null,
      customerName: fieldStr(orderPayload.customerName) || null,
      customerPhone: fieldStr(orderPayload.customerPhone ?? orderPayload.phone) || null,
      customerEmail: fieldStr(orderPayload.customerEmail ?? orderPayload.email) || null,
      shippingAddress,
      totalPrice: fieldNum(orderPayload.totalPrice ?? orderPayload.total),
      currency: (fieldStr(orderPayload.currency) || 'TND').toUpperCase(),
      lineItems,
      rawPayload: orderPayload,
      sourceCreatedAt:
        typeof createdAtRaw === 'string' && createdAtRaw.trim()
          ? new Date(createdAtRaw)
          : null,
      sourceUpdatedAt:
        typeof updatedAtRaw === 'string' && updatedAtRaw.trim()
          ? new Date(updatedAtRaw)
          : null,
      sourceCancelledAt: status === 'CANCELLED' && updatedAtRaw ? new Date(String(updatedAtRaw)) : null,
      sourceClosedAt: status === 'SHIPPED' && updatedAtRaw ? new Date(String(updatedAtRaw)) : null,
    }
  }

  async fetchOrders(): Promise<Record<string, unknown>[]> {
    return []
  }

  async fetchOne(): Promise<Record<string, unknown> | null> {
    return null
  }

  verifyWebhookSignature(): boolean {
    return false
  }

  async handleWebhook(): Promise<{ integrationId?: string; order: Record<string, unknown> } | null> {
    return null
  }

  getOAuthUrl(_params: ChannelOAuthUrlParams): string {
    throw new BadRequestException('API channel does not use OAuth')
  }

  async handleOAuthCallback(_params: ChannelOAuthCallbackParams): Promise<ChannelOAuthCallbackResult> {
    throw new BadRequestException('API channel does not use OAuth')
  }

  getApiClient(_integration: ChannelIntegrationForAdapter): ChannelApiClient {
    return this.noopClient
  }

  verifyRequest(): boolean {
    return false
  }

  async registerWebhooks(): Promise<ChannelWebhookRegistrationResult> {
    return { registered: [], skipped: ['PUSH_ONLY'], failed: [] }
  }

  async getRegisteredWebhooks(): Promise<unknown[]> {
    return []
  }

  async deleteWebhook(): Promise<void> {}

  override async syncProducts(): Promise<ChannelCatalogVariant[]> {
    return []
  }
}

export function extractApiMarketingFields(rawOrder: Record<string, unknown>): {
  utmSource: string | null
  utmMedium: string | null
  utmCampaign: string | null
  paymentMethod: string | null
  isCod: boolean
} {
  const paymentMethod = fieldStr(rawOrder.paymentMethod) || null
  const isCodExplicit = rawOrder.isCod
  const isCod =
    isCodExplicit === true ||
    (typeof isCodExplicit === 'string' && isCodExplicit.toLowerCase() === 'true') ||
    (paymentMethod != null && /cod|cash|livraison|contre remb/i.test(paymentMethod))
  return {
    utmSource: fieldStr(rawOrder.utmSource) || null,
    utmMedium: fieldStr(rawOrder.utmMedium) || null,
    utmCampaign: fieldStr(rawOrder.utmCampaign) || null,
    paymentMethod,
    isCod,
  }
}
