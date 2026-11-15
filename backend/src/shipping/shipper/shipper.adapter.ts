import { Inject, Injectable, Optional, forwardRef } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'

import { ShipperService } from '../../fulfillment/shipper/shipper.service'
import { mapShipperStatus } from '../../fulfillment/shipper/shipper-status'
import { PrismaService } from '../../prisma/prisma.service'
import type {
  CarrierAdapter,
  CarrierCapabilities,
  CarrierOrderInput,
  CreateShipmentContext,
  CreateShipmentResult,
} from '../carrier/carrier.types'

const CAPABILITIES: CarrierCapabilities = {
  labels: { provided: false, printedByCarrier: false },
  statusUpdates: 'webhook',
  pickupRequest: false,
  cashReport: 'none',
}

/**
 * Shipper as a carrier (DELIVERY_ONLY): parcel create via fulfillment ShipperService.
 * Labels / pickup / cash report are not available on Shipper's public API.
 */
@Injectable()
export class ShipperAdapter implements CarrierAdapter {
  readonly key = 'shipper'
  readonly displayName = 'Shipper'
  readonly capabilities = CAPABILITIES

  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(forwardRef(() => ShipperService))
    private readonly shipper?: ShipperService,
  ) {}

  async createShipment(
    order: CarrierOrderInput,
    ctx: CreateShipmentContext,
  ): Promise<CreateShipmentResult> {
    if (!this.shipper) throw new Error('ShipperService indisponible')
    const account = await this.prisma.carrierAccount.findFirst({ where: { id: ctx.account.id } })
    if (!account) throw new Error('Compte Shipper introuvable')
    return this.shipper.createDeliveryOnlyParcel({
      tenantId: account.tenantId,
      orderId: order.id,
    })
  }

  async cancelShipment(
    trackingNumber: string,
    ctx: Pick<CreateShipmentContext, 'account'>,
  ): Promise<void> {
    if (!this.shipper) throw new Error('ShipperService indisponible')
    const account = await this.prisma.carrierAccount.findFirst({ where: { id: ctx.account.id } })
    if (!account) throw new Error('Compte Shipper introuvable')
    const order = await this.prisma.order.findFirst({
      where: {
        tenantId: account.tenantId,
        OR: [{ trackingNumber }, { fulfillmentExternalId: trackingNumber }],
      },
      select: { id: true },
    })
    if (!order) throw new Error('Commande Shipper introuvable')
    await this.shipper.cancel({ tenantId: account.tenantId, orderId: order.id })
  }

  mapRawStatus(raw: string): OrderStatus | null {
    return mapShipperStatus('shipment', raw).status
  }
}
