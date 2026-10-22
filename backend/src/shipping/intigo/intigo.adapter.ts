import { Injectable } from '@nestjs/common'
import { OrderStatus } from '@prisma/client'

import { PrismaService } from '../../prisma/prisma.service'
import { LabelPdfService } from '../label-pdf.service'
import type {
  CarrierAdapter,
  CarrierCapabilities,
  CarrierOrderInput,
  CreateShipmentContext,
  CreateShipmentResult,
} from '../carrier/carrier.types'
import { IntigoService } from './intigo.service'
import { mapIntigoStatus } from './intigo-status-map'

const CAPABILITIES: CarrierCapabilities = {
  labels: { provided: true, printedByCarrier: false },
  statusUpdates: 'polling',
  pickupRequest: true,
  cashReport: 'api',
  batchCreate: true,
  labelHtml: true,
  changeAddress: true,
  changePhone: true,
  changePrice: true,
  relanceWithFee: true,
  reroute: true,
  exchange: true,
}

/**
 * Transporteur Intigo (Tunisie) — API v3, clé par marchand.
 * Création unitaire via batch-by-name (le lot réel ≤100 est groupé en
 * amont par `ShipmentService.sendToPreparation`).
 */
@Injectable()
export class IntigoAdapter implements CarrierAdapter {
  readonly key = 'intigo'
  readonly displayName = 'Intigo'
  readonly capabilities = CAPABILITIES

  constructor(
    private readonly prisma: PrismaService,
    private readonly intigo: IntigoService,
    private readonly labels: LabelPdfService,
  ) {}

  async createShipment(
    order: CarrierOrderInput,
    ctx: CreateShipmentContext,
  ): Promise<CreateShipmentResult> {
    const account = await this.prisma.carrierAccount.findFirst({
      where: { id: ctx.account.id },
    })
    if (!account) throw new Error('Compte Intigo introuvable')
    const row = await this.prisma.order.findUnique({ where: { id: order.id } })
    if (!row) throw new Error('Commande introuvable')

    const outcomes = await this.intigo.createParcelsForOrders({ account, orders: [row] })
    const outcome = outcomes.get(order.id)
    if (!outcome) throw new Error('Création du colis impossible chez Intigo')
    if (!outcome.ok) throw new Error(outcome.error)
    await this.intigo.persistCreateOutcome(order.id, account.id, outcome)

    const settings = this.intigo.settingsOf(account)
    if (settings.labelMode === 'afterlead') {
      const pdf = await this.labels.renderInternalLabel({
        order,
        trackingNumber: outcome.trackingNumber,
        sender: ctx.sender,
        labelFormat: ctx.labelFormat,
        pickupDate: ctx.pickupDate,
        qrUrl: ctx.qrUrl,
      })
      return {
        trackingNumber: outcome.trackingNumber,
        carrierRef: outcome.trackingNumber,
        label: { type: 'pdf', data: pdf, contentType: 'application/pdf' },
      }
    }
    return { trackingNumber: outcome.trackingNumber, carrierRef: outcome.trackingNumber }
  }

  async cancelShipment(
    trackingNumber: string,
    ctx: Pick<CreateShipmentContext, 'account'>,
  ): Promise<void> {
    const key = (ctx.account.credentials as { apiKey?: unknown }).apiKey
    if (typeof key !== 'string' || !key) throw new Error('Clé API Intigo manquante')
    await this.intigo.client(key).cancel(trackingNumber)
  }

  mapRawStatus(raw: string): OrderStatus | null {
    const code = Number(String(raw).trim())
    if (!Number.isFinite(code)) return null
    return mapIntigoStatus(code).status
  }
}
