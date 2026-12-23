import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { OrderStatus, Prisma, ShippingManifestStatus, WmsPrepackAllocationStatus } from '@prisma/client'
import { randomBytes } from 'crypto'

import { carrierAddressLine } from '@afterlead/shared'

import { apiMessage } from '../common/api-text'
import { storedReason } from '../common/stored-reason'
import { orderCod } from './cod-amount'
import { OrderTransitionService } from '../orders/order-transition.service'
import { PrismaService } from '../prisma/prisma.service'
import { ScanTokenService } from '../scan/scan-token.service'
import { readDocumentLocale } from '../tenant/document-locale'
import { TenantCompanyService } from '../tenant/tenant-company.service'
import { LabelPdfService } from './label-pdf.service'
import { moneyText } from '../common/money-text'

@Injectable()
export class ManifestShippingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: ScanTokenService,
    private readonly transitions: OrderTransitionService,
    private readonly labels: LabelPdfService,
    /** Sender block of the manifest page (store name, pickup address, phone). */
    private readonly company?: TenantCompanyService,
  ) {}

  /** Manifests are shared per carrier + warehouse + day; `boutiqueIds` only narrows what a member sees. */
  async list(tenantId: string, opts?: { boutiqueIds?: string[] }) {
    const itemsWhere = opts?.boutiqueIds ? { order: { boutiqueId: { in: opts.boutiqueIds } } } : undefined
    const rows = await this.prisma.shippingManifest.findMany({
      // A manifest without a parcel (old flow, emptied lot) is noise whatever its status: not listed.
      where: { tenantId, items: { some: itemsWhere ? itemsWhere : {} } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        _count: { select: { items: itemsWhere ? { where: itemsWhere } : true } },
        warehouse: { select: { id: true, name: true } },
        carrierAccount: { select: { id: true, name: true, carrierKey: true } },
        // A manifest without its own warehouse shows the warehouse of its orders.
        items: { take: 1, select: { order: { select: { warehouse: { select: { id: true, name: true } } } } } },
      },
    })
    return rows.map(({ items, ...m }) => ({ ...m, warehouse: m.warehouse ?? items[0]?.order.warehouse ?? null }))
  }

  /** « Prêt à expédier » orders in no manifest yet — what still has to be handed over. */
  async listUnmanifested(tenantId: string, opts?: { boutiqueIds?: string[] }) {
    return this.prisma.order.findMany({
      where: {
        tenantId,
        ...(opts?.boutiqueIds ? { boutiqueId: { in: opts.boutiqueIds } } : {}),
        status: OrderStatus.READY_TO_SHIP,
        cancelled: false,
        manifestItems: { none: {} },
      },
      orderBy: { updatedAt: 'asc' },
      take: 500,
      select: {
        id: true,
        externalNumber: true,
        customerName: true,
        shippingCity: true,
        shippingGov: true,
        carrier: true,
        trackingNumber: true,
        shipmentSyncedAt: true,
        updatedAt: true,
        warehouse: { select: { id: true, name: true } },
        carrierAccount: { select: { id: true, name: true, carrierKey: true } },
        boutique: { select: { id: true, name: true, logo: true, color: true } },
      },
    })
  }

  async create(
    tenantId: string,
    opts: {
      warehouseId?: string | null
      carrierAccountId?: string | null
      orderIds?: string[]
      note?: string
      courierLabel?: string | null
      pickupDate?: Date | null
    },
  ) {
    // One OPEN manifest per Tunis calendar day + carrier + warehouse.
    const existingToday = await this.findOpenToday(tenantId, {
      warehouseId: opts.warehouseId ?? null,
      carrierAccountId: opts.carrierAccountId ?? null,
    })
    const manifestId = existingToday?.id ?? (await this.createFresh(tenantId, opts)).id

    if (opts.orderIds?.length) {
      for (const orderId of opts.orderIds) {
        await this.addOrder({ tenantId, manifestId, orderId })
      }
    }
    return this.get(tenantId, manifestId)
  }

  /**
   * The manifest of a lot (MAN-YYYYMMDD-001, the ref of the lot), created empty: the lot keeps its parcels in sync (LotHandoverService).
   * One per lot, so it is the lot's document: its code, its QR, its PDF.
   */
  async createLotManifest(
    tenantId: string,
    args: {
      carrierAccountId: string
      scanBatchId?: string | null
      createdById?: string | null
      warehouseId?: string | null
      /** Number of the manifest: the ref of its lot (one lot = one manifest). */
      code?: string | null
    },
  ): Promise<{ id: string; code: string }> {
    const { start, end } = this.tunisDayBounds()
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date()).replace(/-/g, '')
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const count = await this.prisma.shippingManifest.count({
        where: { tenantId, code: { startsWith: `MAN-${day}-` }, createdAt: { gte: start, lt: end } },
      })
      const code =
        attempt === 0 && args.code ? args.code : `MAN-${day}-${String(count + 1 + attempt).padStart(3, '0')}`
      try {
        return await this.prisma.shippingManifest.create({
          data: {
            tenantId,
            code,
            carrierAccountId: args.carrierAccountId,
            warehouseId: args.warehouseId ?? null,
            scanBatchId: args.scanBatchId ?? `lot-${randomBytes(6).toString('hex')}`,
            createdById: args.createdById && args.createdById !== 'system' ? args.createdById : null,
            pickupDate: new Date(),
            scanTokenHash: this.tokens.hashToken(randomBytes(18).toString('base64url')),
          },
          select: { id: true, code: true },
        })
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') continue
        throw err
      }
    }
    throw new BadRequestException(apiMessage('scanDispatch.manifestBusy'))
  }

  /** Manifests (scan → send), newest first, with who prepared them and the totals. */
  async listScanManifests(tenantId: string, opts?: { boutiqueIds?: string[]; take?: number }) {
    const itemsWhere = opts?.boutiqueIds ? { order: { boutiqueId: { in: opts.boutiqueIds } } } : undefined
    const rows = await this.prisma.shippingManifest.findMany({
      where: { tenantId, scanBatchId: { not: null } },
      orderBy: { createdAt: 'desc' },
      take: Math.min(200, opts?.take ?? 100),
      include: {
        _count: { select: { items: itemsWhere ? { where: itemsWhere } : true } },
        carrierAccount: { select: { id: true, name: true, carrierKey: true } },
        items: { select: { order: { select: { total: true, shippingFee: true, isCod: true, currency: true } } } },
      },
    })
    const userIds = [...new Set(rows.map((r) => r.createdById).filter((x): x is string => Boolean(x)))]
    // tenant-scope-ignore: ids come from this tenant's manifests (User is not tenant-scoped)
    const users = userIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, fullName: true } })
      : []
    const names = new Map(users.map((u) => [u.id, u.fullName ?? '']))
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
      carrier: r.carrierAccount,
      orderCount: r._count.items,
      totalCod: r.items.reduce((sum, it) => sum + orderCod(it.order).total, 0),
      currency: r.items[0]?.order.currency ?? 'TND',
      preparedBy: r.createdById ? names.get(r.createdById) || null : null,
    }))
  }

  /** Africa/Tunis calendar bounds for “today’s” manifest (UTC+1, no DST). */
  private tunisDayBounds(now = new Date()): { start: Date; end: Date } {
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(now)
    const start = new Date(`${day}T00:00:00+01:00`)
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
    return { start, end }
  }

  private async findOpenToday(
    tenantId: string,
    opts: { warehouseId: string | null; carrierAccountId: string | null },
  ) {
    const { start, end } = this.tunisDayBounds()
    return this.prisma.shippingManifest.findFirst({
      where: {
        tenantId,
        status: ShippingManifestStatus.OPEN,
        locked: false,
        createdAt: { gte: start, lt: end },
        warehouseId: opts.warehouseId,
        carrierAccountId: opts.carrierAccountId,
        // A manifest (scan → send) is its own document: never merged with the day's shared manifest.
        scanBatchId: null,
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    })
  }

  private async createFresh(
    tenantId: string,
    opts: {
      warehouseId?: string | null
      carrierAccountId?: string | null
      note?: string
      courierLabel?: string | null
      pickupDate?: Date | null
    },
  ) {
    const code = await this.nextCode(tenantId)
    const scanRaw = randomBytes(18).toString('base64url')
    return this.prisma.shippingManifest.create({
      data: {
        tenantId,
        code,
        note: opts.note ?? null,
        courierLabel: opts.courierLabel?.trim() || null,
        warehouseId: opts.warehouseId ?? null,
        carrierAccountId: opts.carrierAccountId ?? null,
        pickupDate: opts.pickupDate ?? null,
        scanTokenHash: this.tokens.hashToken(scanRaw),
      },
    })
  }

  async patch(
    tenantId: string,
    id: string,
    body: { courierLabel?: string | null; note?: string | null },
  ) {
    const existing = await this.prisma.shippingManifest.findFirst({
      where: { id, tenantId },
    })
    if (!existing) throw new NotFoundException(apiMessage('shipping.manifestNotFound'))
    await this.prisma.shippingManifest.update({
      where: { id },
      data: {
        ...(body.courierLabel !== undefined
          ? { courierLabel: body.courierLabel?.trim() || null }
          : {}),
        ...(body.note !== undefined ? { note: body.note?.trim() || null } : {}),
      },
    })
    return this.get(tenantId, id)
  }

  async get(tenantId: string, id: string, opts?: { boutiqueIds?: string[] }) {
    const m = await this.prisma.shippingManifest.findFirst({
      where: { id, tenantId },
      include: {
        warehouse: { select: { id: true, name: true } },
        carrierAccount: { select: { id: true, name: true, carrierKey: true } },
        items: {
          ...(opts?.boutiqueIds ? { where: { order: { boutiqueId: { in: opts.boutiqueIds } } } } : {}),
          include: {
            order: {
              select: {
                id: true,
                externalNumber: true,
                status: true,
                customerName: true,
                customerPhone: true,
                total: true,
                shippingFee: true,
                currency: true,
                isCod: true,
                shippingAddress: true,
                shippingCity: true,
                shippingGov: true,
                trackingNumber: true,
                shipmentSyncedAt: true,
                lotId: true,
                lot: { select: { id: true, ref: true } },
                warehouse: { select: { name: true } },
                boutique: { select: { id: true, name: true, logo: true, color: true } },
              },
            },
          },
          orderBy: { scannedAt: 'asc' },
        },
      },
    })
    if (!m) throw new NotFoundException(apiMessage('shipping.manifestNotFound'))
    return m
  }

  async addOrder(args: {
    tenantId: string
    manifestId: string
    orderId: string
    scannedById?: string
    /** Appel interne depuis addLot — ne change pas le message de dédup. */
    viaLotRef?: string | null
  }) {
    const manifest = await this.prisma.shippingManifest.findFirst({
      where: { id: args.manifestId, tenantId: args.tenantId },
    })
    if (!manifest) throw new NotFoundException(apiMessage('shipping.manifestNotFound'))
    if (manifest.locked || manifest.status !== ShippingManifestStatus.OPEN) {
      throw new BadRequestException(apiMessage('shipping.manifestLocked'))
    }

    const order = await this.prisma.order.findFirst({
      where: { id: args.orderId, tenantId: args.tenantId },
      select: {
        id: true,
        status: true,
        cancelled: true,
        shipmentSyncedAt: true,
        trackingNumber: true,
        warehouseId: true,
        carrierAccountId: true,
        lotId: true,
        lot: { select: { id: true, ref: true, manifestId: true } },
      },
    })
    if (!order) throw new NotFoundException(apiMessage('inventory.orderNotFound'))
    if (order.cancelled || order.status === OrderStatus.CANCELLED) {
      throw new BadRequestException(apiMessage('shipping.orderCancelled'))
    }
    if (order.status !== OrderStatus.READY_TO_SHIP) {
      throw new BadRequestException(apiMessage('shipping.statusExpectedReady', { orderStatus: order.status }))
    }
    if (!order.shipmentSyncedAt || !order.trackingNumber) {
      throw new BadRequestException(apiMessage('shipping.orderNotSynced'))
    }
    if (manifest.warehouseId && order.warehouseId && manifest.warehouseId !== order.warehouseId) {
      throw new BadRequestException(apiMessage('shipping.warehouseMismatchManifest'))
    }
    if (
      manifest.carrierAccountId &&
      order.carrierAccountId &&
      manifest.carrierAccountId !== order.carrierAccountId
    ) {
      throw new BadRequestException(apiMessage('shipping.carrierMismatchManifest'))
    }

    const dup = await this.prisma.shippingManifestItem.findUnique({
      where: {
        manifestId_orderId: { manifestId: args.manifestId, orderId: args.orderId },
      },
    })
    if (dup) {
      // Déjà présent via son lot scanné sur ce manifeste.
      if (order.lot?.manifestId === args.manifestId) {
        throw new BadRequestException(apiMessage('shipping.alreadyViaLot', { ref: order.lot.ref }))
      }
      throw new BadRequestException(apiMessage('shipping.alreadyOnManifest'))
    }

    return this.prisma.shippingManifestItem.create({
      data: {
        manifestId: args.manifestId,
        orderId: args.orderId,
        scannedById: args.scannedById ?? null,
      },
    })
  }

  /** Scan QR lot → ajoute toutes les commandes du lot au manifeste. */
  async addLot(args: {
    tenantId: string
    manifestId: string
    lotId: string
    scannedById?: string
  }) {
    const manifest = await this.prisma.shippingManifest.findFirst({
      where: { id: args.manifestId, tenantId: args.tenantId },
    })
    if (!manifest) throw new NotFoundException(apiMessage('shipping.manifestNotFound'))
    if (manifest.locked || manifest.status !== ShippingManifestStatus.OPEN) {
      throw new BadRequestException(apiMessage('shipping.manifestLocked'))
    }

    const lot = await this.prisma.shipmentLot.findFirst({
      where: { id: args.lotId, tenantId: args.tenantId },
      include: {
        orders: { select: { id: true } },
        carrierAccount: { select: { name: true } },
      },
    })
    if (!lot) throw new NotFoundException(apiMessage('shipping.lotNotFound'))
    if (lot.orders.length === 0) {
      throw new BadRequestException(apiMessage('shipping.lotEmpty'))
    }
    if (
      manifest.carrierAccountId &&
      lot.carrierAccountId &&
      manifest.carrierAccountId !== lot.carrierAccountId
    ) {
      const name = lot.carrierAccount?.name || 'un autre livreur'
      throw new BadRequestException(apiMessage('shipping.carrierMismatchNamed', { name }))
    }
    if (
      manifest.warehouseId &&
      lot.warehouseId &&
      manifest.warehouseId !== lot.warehouseId
    ) {
      throw new BadRequestException(apiMessage('shipping.warehouseMismatchManifest'))
    }

    // Lier le lot avant les items pour que la dédup « via LOT-… » fonctionne.
    await this.prisma.shipmentLot.update({
      where: { id: lot.id },
      data: { manifestId: args.manifestId },
    })

    const ok: Array<{ orderId: string }> = []
    const failed: Array<{ orderId: string; reason: string }> = []
    for (const order of lot.orders) {
      try {
        await this.addOrder({
          tenantId: args.tenantId,
          manifestId: args.manifestId,
          orderId: order.id,
          scannedById: args.scannedById,
          viaLotRef: lot.ref,
        })
        ok.push({ orderId: order.id })
      } catch (err) {
        failed.push({
          orderId: order.id,
          reason: err instanceof Error ? err.message : String(err),
        })
      }
    }
    return {
      lotId: lot.id,
      ref: lot.ref,
      ok,
      failed,
      total: lot.orders.length,
    }
  }

  /**
   * Valider l’enlèvement → chaque commande READY_TO_SHIP → SHIPPED (OrderTransitionService).
   * Manifeste verrouillé (CLOSED). Lots liés → HANDED_OVER.
   */
  async validatePickup(
    tenantId: string,
    manifestId: string,
    actorUserId: string,
  ) {
    const manifest = await this.get(tenantId, manifestId)
    if (manifest.locked || manifest.status !== ShippingManifestStatus.OPEN) {
      throw new BadRequestException(apiMessage('shipping.manifestAlreadyValidated'))
    }
    if (manifest.items.length === 0) {
      throw new BadRequestException(apiMessage('shipping.manifestEmpty'))
    }

    const results: Array<{ orderId: string; ok: boolean; error?: string }> = []
    for (const item of manifest.items) {
      try {
        if (item.order.status === OrderStatus.SHIPPED) {
          results.push({ orderId: item.orderId, ok: true })
          continue
        }
        await this.transitions.transition(item.orderId, OrderStatus.SHIPPED, {
          tenantId,
          actorUserId,
          source: 'shipping',
          reason: storedReason('manifestPickupValidated', { code: manifest.code }).reason,
        })
        results.push({ orderId: item.orderId, ok: true })
      } catch (err) {
        results.push({
          orderId: item.orderId,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }

    const allOk = results.every((r) => r.ok)
    if (!allOk) {
      return { validated: false as const, results, manifest }
    }

    const updated = await this.prisma.shippingManifest.update({
      where: { id: manifestId },
      data: {
        locked: true,
        status: ShippingManifestStatus.CLOSED,
        validatedAt: new Date(),
        validatedById: actorUserId,
        closedAt: new Date(),
      },
    })

    // A lot is handed over once every one of its parcels is: a lot spanning several manifests stays open until then.
    const lots = await this.prisma.shipmentLot.findMany({
      where: {
        tenantId,
        status: { in: ['OPEN', 'CLOSED'] },
        OR: [{ manifestId }, { orders: { some: { manifestItems: { some: { manifestId } } } } }],
      },
      select: { id: true, orders: { select: { status: true, cancelled: true } } },
    })
    const gone: OrderStatus[] = [
      OrderStatus.SHIPPED,
      OrderStatus.OUT_FOR_DELIVERY,
      OrderStatus.DELIVERED,
      OrderStatus.RETURNED,
      OrderStatus.LOST,
    ]
    for (const lot of lots) {
      if (!lot.orders.length || !lot.orders.every((o) => o.cancelled || gone.includes(o.status))) continue
      await this.prisma.shipmentLot.update({
        where: { id: lot.id },
        data: { status: 'HANDED_OVER', handedOverAt: new Date(), closedAt: new Date() },
      })
    }

    return { validated: true as const, results, manifest: updated }
  }

  /** Données d’impression / aperçu HTML (même source que le PDF téléchargeable). */
  async printData(tenantId: string, manifestId: string) {
    const m = await this.get(tenantId, manifestId)
    const manifestQr = await this.issueManifestQr(tenantId, manifestId)
    let totalCod = 0
    const rows: Array<{
      ref: string
      tracking: string
      client: string
      phone: string
      governorate: string
      city: string
      address: string
      cod: string
      qrUrl?: string | null
      lotRef?: string | null
      kind: 'lot' | 'loose'
      brand: string
    }> = []
    const lotsMap = new Map<
      string,
      { ref: string; orderCount: number; totalCod: number }
    >()
    const loose: typeof rows = []
    for (const it of m.items) {
      const cod = orderCod(it.order).total
      totalCod += cod
      const issued = await this.tokens.ensureForPrint(tenantId, it.orderId)
      const lotRef = it.order.lot?.ref ?? null
      const row = {
        ref: it.order.externalNumber ?? it.order.id.slice(-8),
        tracking: it.order.trackingNumber ?? '—',
        client: it.order.customerName,
        phone: it.order.customerPhone,
        governorate: it.order.shippingGov ?? '—',
        city: it.order.shippingCity ?? '—',
        address: carrierAddressLine(it.order.shippingAddress, it.order.shippingCity, it.order.shippingGov),
        cod: moneyText(cod, it.order.currency),
        qrUrl: issued.url,
        lotRef,
        kind: (lotRef ? 'lot' : 'loose') as 'lot' | 'loose',
        brand: it.order.boutique?.name ?? '—',
      }
      rows.push(row)
      if (it.order.lotId && it.order.lot) {
        const prev = lotsMap.get(it.order.lotId)
        if (prev) {
          prev.orderCount += 1
          prev.totalCod += cod
        } else {
          lotsMap.set(it.order.lotId, {
            ref: it.order.lot.ref,
            orderCount: 1,
            totalCod: cod,
          })
        }
      } else {
        loose.push(row)
      }
    }
    const carrierName = m.carrierAccount?.name ?? (m.courierLabel?.trim() || null)
    // Sender block (store name, pickup address, phone): same resolution as the labels (store > warehouse > company).
    const sender = this.company
      ? await this.company
          .resolveSender(tenantId, m.warehouse?.id ?? null, m.items[0]?.order.boutique?.id ?? null)
          .catch(() => null)
      : null
    const sheet = m.scanBatchId ? await this.manifestInfo(tenantId, m, rows, sender) : null
    const orderWarehouses = [
      ...new Set(m.items.map((it) => it.order.warehouse?.name).filter((n): n is string => Boolean(n))),
    ]
    return {
      type: 'manifest' as const,
      code: m.code,
      hasCarrier: carrierName != null,
      carrierName: carrierName ?? 'Sans livreur',
      warehouseName: m.warehouse?.name ?? (orderWarehouses.length ? orderWarehouses.join(', ') : null),
      pickupDate: m.pickupDate?.toISOString() ?? null,
      manifestQrUrl: manifestQr.url,
      rows,
      lots: [...lotsMap.values()].map((l) => ({
        ref: l.ref,
        parcels: l.orderCount,
        totalCod: moneyText(l.totalCod),
      })),
      looseParcels: loose.map((r) => ({
        ref: r.ref,
        client: r.client,
        cod: r.cod,
      })),
      totalParcels: m.items.length,
      totalCod: moneyText(totalCod),
      generatedAt: (sheet ? m.createdAt : new Date()).toISOString(),
      documentLocale: await readDocumentLocale(this.prisma, tenantId),
      ...(sender
        ? {
            sender: {
              name: sender.name?.trim() || '',
              address: sender.address?.trim() || '',
              phone: sender.phone?.trim() || '',
              logo: sender.logo ?? null,
            },
          }
        : {}),
      ...(sheet ? { sheet } : {}),
    }
  }

  /** Workspace, preparer and physical parcels per order (bags handed over), for the manifest layout. */
  private async manifestInfo(
    tenantId: string,
    m: { items: Array<{ orderId: string; order: { externalNumber: string | null; id: string } }>; createdById: string | null },
    rows: Array<{ ref: string; parcels?: number }>,
    sender: { name: string } | null,
  ) {
    const [tenant, user, bags] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
      m.createdById
        ? this.prisma.user.findUnique({ where: { id: m.createdById }, select: { fullName: true, email: true, phone: true } })
        : null,
      this.prisma.wmsPrepackAllocation.groupBy({
        by: ['orderId'],
        where: {
          tenantId,
          orderId: { in: m.items.map((it) => it.orderId) },
          status: WmsPrepackAllocationStatus.USED,
        },
        _count: { _all: true },
      }),
    ])
    const byOrder = new Map(bags.map((b) => [b.orderId, b._count._all]))
    let totalPieces = 0
    m.items.forEach((it, i) => {
      const parcels = Math.max(1, byOrder.get(it.orderId) ?? 0)
      rows[i]!.parcels = parcels
      totalPieces += parcels
    })
    return {
      storeName: sender?.name?.trim() || tenant?.name || '—',
      preparedBy: user?.fullName?.trim() || user?.email || user?.phone || '—',
      totalPieces,
    }
  }

  async pdf(tenantId: string, manifestId: string): Promise<Buffer> {
    const data = await this.printData(tenantId, manifestId)
    const rows = []
    for (const r of data.rows) {
      rows.push({
        ...r,
        qrSvg: r.qrUrl ? await this.labels.toSvg('qrcode', r.qrUrl, { scale: 2, widthMm: 10 }) : null,
      })
    }
    return this.labels.renderManifestPdf({
      ...data,
      manifestQrSvg: await this.labels.toSvg('qrcode', data.manifestQrUrl, { scale: 3, widthMm: 25 }),
      rows,
    })
  }

  /** Several manifests (one per carrier) as ONE document, in the order given. */
  async pdfMany(tenantId: string, manifestIds: string[]): Promise<Buffer> {
    const ids = [...new Set(manifestIds.filter(Boolean))]
    const parts: Buffer[] = []
    for (const id of ids) parts.push(await this.pdf(tenantId, id))
    return parts.length === 1 ? parts[0]! : this.labels.mergePdfs(parts)
  }

  async issueManifestQr(tenantId: string, manifestId: string) {
    const m = await this.get(tenantId, manifestId)
    const raw = randomBytes(18).toString('base64url')
    await this.prisma.shippingManifest.update({
      where: { id: m.id },
      data: { scanTokenHash: this.tokens.hashToken(`m_${raw}`) },
    })
    return {
      token: `m_${raw}`,
      url: this.tokens.shortUrl(`m_${raw}`),
      code: m.code,
    }
  }

  async issueCourierAccess(tenantId: string, manifestId: string, courierUserId?: string) {
    const m = await this.get(tenantId, manifestId)
    const raw = randomBytes(24).toString('base64url')
    const { createHash } = await import('crypto')
    const hash = createHash('sha256').update(raw).digest('hex')
    await this.prisma.shippingManifest.update({
      where: { id: m.id },
      data: {
        courierAccessHash: hash,
        ...(courierUserId ? { courierUserId } : {}),
      },
    })
    return {
      token: raw,
      url: `${this.tokens.appBaseUrl()}/courier/m/${raw}`,
    }
  }

  private async nextCode(tenantId: string): Promise<string> {
    const count = await this.prisma.shippingManifest.count({ where: { tenantId } })
    const n = String(count + 1).padStart(4, '0')
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    return `M-${day}-${n}`
  }
}
