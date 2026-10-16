import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import { OrderStatus, Prisma } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { ScanTokenService } from '../scan/scan-token.service'
import type { CarrierOrderInput } from './carrier/carrier.types'
import { CarrierRegistry } from './carrier/carrier-registry'
import { CarrierAccountsService } from './carrier-accounts.service'
import { LabelPdfService } from './label-pdf.service'
import { ShippingSettingsService } from './shipping-settings.service'

export type SyncFailure = { orderId: string; reason: string }
export type SyncResult = {
  ok: Array<{
    orderId: string
    trackingNumber: string
    carrier: string
    pickupDate: string
    printedByCarrier: boolean
  }>
  failed: SyncFailure[]
  total: number
  done: number
}

@Injectable()
export class ShipmentService {
  private readonly logger = new Logger(ShipmentService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: CarrierAccountsService,
    private readonly settings: ShippingSettingsService,
    private readonly registry: CarrierRegistry,
    private readonly labels: LabelPdfService,
    private readonly scanTokens: ScanTokenService,
  ) {}

  /**
   * Envoie au livreur (createShipment) — commandes READY_TO_SHIP non encore sync.
   * Partial failures listées ; pas de changement de statut commande.
   */
  async syncBulk(
    tenantId: string,
    orderIds: string[],
    opts?: { carrierAccountId?: string },
  ): Promise<SyncResult> {
    const settings = await this.settings.getSettings(tenantId)
    const pickupDate = this.settings.computePickupDate(settings.dailyCutoffTime)
    const ok: SyncResult['ok'] = []
    const failed: SyncFailure[] = []

    for (const orderId of orderIds) {
      try {
        const result = await this.syncOne(tenantId, orderId, {
          carrierAccountId: opts?.carrierAccountId,
          pickupDate,
          settings,
        })
        ok.push(result)
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err)
        this.logger.warn(`sync ${orderId}: ${reason}`)
        failed.push({ orderId, reason })
      }
    }
    return { ok, failed, total: orderIds.length, done: ok.length + failed.length }
  }

  async cancelShipment(tenantId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: { carrierAccount: true },
    })
    if (!order) throw new NotFoundException('Commande introuvable')
    if (order.status !== OrderStatus.READY_TO_SHIP) {
      throw new BadRequestException('Annulation possible uniquement avant enlèvement (Prêt à expédier)')
    }
    if (!order.trackingNumber || !order.shipmentSyncedAt) {
      throw new BadRequestException('Commande non synchronisée')
    }
    const onManifest = await this.prisma.shippingManifestItem.findFirst({
      where: {
        orderId,
        manifest: { tenantId, locked: true },
      },
    })
    if (onManifest) {
      throw new BadRequestException('Déjà sur un manifeste validé')
    }
    if (order.carrierAccount) {
      const adapter = this.registry.require(order.carrierAccount.carrierKey)
      const creds = this.accounts.decryptCredentials(order.carrierAccount.credentialsEnc)
      await adapter.cancelShipment(order.trackingNumber, {
        account: {
          id: order.carrierAccount.id,
          carrierKey: order.carrierAccount.carrierKey,
          name: order.carrierAccount.name,
          credentials: creds,
        },
      })
    }
    await this.prisma.order.update({
      where: { id: orderId },
      data: {
        trackingNumber: null,
        carrierRef: null,
        carrier: null,
        carrierAccountId: null,
        shipmentSyncedAt: null,
        labelUrl: null,
        labelPdf: null,
        labelPrintedAt: null,
        printCount: 0,
        pickupDate: null,
      },
    })
    return { ok: true as const }
  }

  async markPrinted(tenantId: string, orderIds: string[]) {
    const now = new Date()
    const result = await this.prisma.order.updateMany({
      where: {
        tenantId,
        id: { in: orderIds },
        shipmentSyncedAt: { not: null },
      },
      data: {
        labelPrintedAt: now,
        printCount: { increment: 1 },
      },
    })
    return { updated: result.count }
  }

  async getMergedLabelsPdf(tenantId: string, orderIds: string[]): Promise<{
    pdf: Buffer | null
    printedByCarrier: boolean
    orderIds: string[]
    skipped: string[]
  }> {
    const orders = await this.prisma.order.findMany({
      where: { tenantId, id: { in: orderIds }, shipmentSyncedAt: { not: null } },
      include: { carrierAccount: true },
    })
    if (orders.length === 0) {
      throw new BadRequestException('Aucune commande synchronisée')
    }
    const anyPrintedByCarrier = orders.some((o) => {
      if (!o.carrierAccount) return false
      const adapter = this.registry.get(o.carrierAccount.carrierKey)
      return adapter?.capabilities.labels.printedByCarrier === true
    })
    if (anyPrintedByCarrier) {
      return {
        pdf: null,
        printedByCarrier: true,
        orderIds: orders.map((o) => o.id),
        skipped: [],
      }
    }
    const pdfs: Buffer[] = []
    const used: string[] = []
    const skipped: string[] = []
    for (const o of orders) {
      if (o.labelPdf) {
        pdfs.push(Buffer.from(o.labelPdf))
        used.push(o.id)
      } else {
        skipped.push(o.id)
      }
    }
    if (pdfs.length === 0) {
      throw new BadRequestException('Aucun bordereau PDF disponible')
    }
    const merged = await this.labels.mergePdfs(pdfs)
    await this.markPrinted(tenantId, used)
    return { pdf: merged, printedByCarrier: false, orderIds: used, skipped }
  }

  async pickingListPdf(
    tenantId: string,
    opts: { warehouseId?: string | null; statuses?: OrderStatus[]; orderIds?: string[] },
  ): Promise<Buffer> {
    const statuses = opts.statuses ?? [OrderStatus.CONFIRMED, OrderStatus.READY_TO_SHIP]
    const where: Prisma.OrderWhereInput = {
      tenantId,
      cancelled: false,
      status: { in: statuses },
      ...(opts.warehouseId ? { warehouseId: opts.warehouseId } : {}),
      ...(opts.orderIds?.length ? { id: { in: opts.orderIds } } : {}),
    }
    const orders = await this.prisma.order.findMany({
      where,
      include: { warehouse: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'asc' },
      take: 500,
    })
    const agg = new Map<string, { title: string; sku: string | null; qty: number }>()
    const detail: Array<{
      ref: string
      customer: string
      lines: Array<{ title: string; qty: number }>
      qrUrl?: string | null
    }> = []
    for (const o of orders) {
      const lines = this.parseLines(o.lines)
      const issued = await this.scanTokens.issueForOrder(tenantId, o.id)
      detail.push({
        ref: o.externalNumber ?? o.id.slice(-8),
        customer: o.customerName,
        lines: lines.map((l) => ({ title: l.title, qty: l.quantity })),
        qrUrl: issued.url,
      })
      for (const l of lines) {
        const key = `${l.sku ?? ''}|${l.title}`
        const prev = agg.get(key)
        if (prev) prev.qty += l.quantity
        else agg.set(key, { title: l.title, sku: l.sku ?? null, qty: l.quantity })
      }
    }
    const warehouseName =
      orders[0]?.warehouse?.name ??
      (opts.warehouseId ? 'Entrepôt' : 'Tous entrepôts')
    return this.labels.renderPickingListPdf({
      warehouseName,
      generatedAt: new Date(),
      aggregated: [...agg.values()].sort((a, b) => a.title.localeCompare(b.title)),
      orders: detail,
    })
  }

  async readyChipOrderIds(
    tenantId: string,
    chip: 'unsynced' | 'synced' | 'printed',
  ): Promise<string[]> {
    const base = {
      tenantId,
      status: OrderStatus.READY_TO_SHIP,
      cancelled: false,
    }
    const where =
      chip === 'unsynced'
        ? { ...base, shipmentSyncedAt: null }
        : chip === 'synced'
          ? { ...base, shipmentSyncedAt: { not: null }, labelPrintedAt: null }
          : { ...base, labelPrintedAt: { not: null } }
    const rows = await this.prisma.order.findMany({
      where,
      select: { id: true },
      take: 2000,
    })
    return rows.map((o) => o.id)
  }

  private async syncOne(
    tenantId: string,
    orderId: string,
    ctx: {
      carrierAccountId?: string
      pickupDate: Date
      settings: Awaited<ReturnType<ShippingSettingsService['getSettings']>>
    },
  ) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: {
        warehouse: {
          select: {
            name: true,
            address: true,
            city: true,
            governorate: true,
            phone: true,
          },
        },
      },
    })
    if (!order) throw new Error('Commande introuvable')
    if (order.cancelled || order.status === OrderStatus.CANCELLED) {
      throw new Error('Commande annulée')
    }
    if (order.status !== OrderStatus.READY_TO_SHIP) {
      throw new Error(`Statut ${order.status} — attendu READY_TO_SHIP`)
    }
    if (order.shipmentSyncedAt && order.trackingNumber) {
      return {
        orderId: order.id,
        trackingNumber: order.trackingNumber,
        carrier: order.carrier ?? 'unknown',
        pickupDate: (order.pickupDate ?? ctx.pickupDate).toISOString(),
        printedByCarrier: false,
      }
    }

    const account = await this.accounts.resolveForOrder(
      tenantId,
      order.warehouseId,
      ctx.carrierAccountId,
    )
    const adapter = this.registry.require(account.carrierKey)
    const creds = this.accounts.decryptCredentials(account.credentialsEnc)
    const sender = {
      name: ctx.settings.senderName || order.warehouse?.name || 'Expéditeur',
      phone: ctx.settings.senderPhone || order.warehouse?.phone || '',
      address: ctx.settings.senderAddress || order.warehouse?.address || '',
      city: ctx.settings.senderCity || order.warehouse?.city || '',
      gov: ctx.settings.senderGov || order.warehouse?.governorate || '',
    }
    const issued = await this.scanTokens.issueForOrder(tenantId, order.id)
    const input = this.toCarrierInput(order)
    const created = await adapter.createShipment(input, {
      account: {
        id: account.id,
        carrierKey: account.carrierKey,
        name: account.name,
        credentials: creds,
      },
      sender,
      labelFormat: ctx.settings.labelFormat,
      pickupDate: ctx.pickupDate,
      qrUrl: issued.url,
    })

    let labelPdf: Buffer | null = null
    let labelUrl: string | null = null
    if (created.label?.type === 'pdf' && Buffer.isBuffer(created.label.data)) {
      labelPdf = created.label.data
    } else if (created.label?.type === 'url' && typeof created.label.data === 'string') {
      // Carrier URL — prepend QR cover sheet for our scan flow.
      const cover = await this.labels.renderQrCoverSheet({
        qrUrl: issued.url,
        trackingNumber: created.trackingNumber,
        ref: order.externalNumber ?? order.id.slice(-8),
        customerName: order.customerName,
      })
      labelPdf = await this.labels.mergePdfs([cover])
      labelUrl = created.label.data
    }

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        carrier: account.carrierKey,
        carrierAccountId: account.id,
        trackingNumber: created.trackingNumber,
        carrierRef: created.carrierRef ?? null,
        shipmentSyncedAt: new Date(),
        pickupDate: ctx.pickupDate,
        ...(labelPdf ? { labelPdf: new Uint8Array(labelPdf) } : {}),
        labelUrl,
      },
    })

    return {
      orderId: order.id,
      trackingNumber: created.trackingNumber,
      carrier: account.carrierKey,
      pickupDate: ctx.pickupDate.toISOString(),
      printedByCarrier: adapter.capabilities.labels.printedByCarrier,
    }
  }

  private toCarrierInput(order: {
    id: string
    externalNumber: string | null
    customerName: string
    customerPhone: string
    shippingAddress: string
    shippingCity: string
    shippingGov: string | null
    shippingNotes: string | null
    total: Prisma.Decimal | number
    currency: string
    isCod: boolean
    shippingFee: Prisma.Decimal | number
    lines: unknown
    warehouse?: CarrierOrderInput['warehouse']
  }): CarrierOrderInput {
    return {
      id: order.id,
      externalNumber: order.externalNumber,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      shippingAddress: order.shippingAddress,
      shippingCity: order.shippingCity,
      shippingGov: order.shippingGov,
      shippingNotes: order.shippingNotes,
      total: Number(order.total),
      currency: order.currency,
      isCod: order.isCod,
      shippingFee: Number(order.shippingFee),
      lines: this.parseLines(order.lines),
      warehouse: order.warehouse ?? null,
    }
  }

  private parseLines(raw: unknown): Array<{ title: string; quantity: number; sku?: string | null }> {
    if (!Array.isArray(raw)) return []
    return raw.map((l) => {
      const row = l as Record<string, unknown>
      return {
        title: String(row.title ?? row.name ?? 'Article'),
        quantity: Number(row.quantity ?? row.qty ?? 1) || 1,
        sku: (row.sku as string) ?? null,
      }
    })
  }
}
