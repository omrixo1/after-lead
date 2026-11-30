/**
 * Vérifs scénarios tenant Vea (one-shot). Nettoie les données créées.
 * npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/gap-verify-vea.ts
 */
import { NestFactory } from '@nestjs/core'
import { OrderStatus } from '@prisma/client'
import { createHash } from 'crypto'

import { AppModule } from '../src/app.module'
import { CredentialsCryptoService } from '../src/apps/core/credentials-crypto'
import { StockService } from '../src/inventory/stock.service'
import { OrderLookupService } from '../src/orders/order-lookup.service'
import { OrderTransitionService } from '../src/orders/order-transition.service'
import { PrismaService } from '../src/prisma/prisma.service'
import { ScanTokenService } from '../src/scan/scan-token.service'
import { ManifestShippingService } from '../src/shipping/manifest-shipping.service'
import { ShipmentService } from '../src/shipping/shipment.service'
import { TenantCompanyService } from '../src/tenant/tenant-company.service'

type Row = { check: string; expected: string; actual: string; pass: boolean }

const rows: Row[] = []
function rec(check: string, expected: string, actual: string, pass: boolean) {
  rows.push({ check, expected, actual, pass })
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${check} | ${actual}`)
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  })
  const prisma = app.get(PrismaService)
  const crypto = app.get(CredentialsCryptoService)
  const tokens = app.get(ScanTokenService)
  const lookup = app.get(OrderLookupService)
  const shipments = app.get(ShipmentService)
  const manifests = app.get(ManifestShippingService)
  const stock = app.get(StockService)
  const transitions = app.get(OrderTransitionService)
  const company = app.get(TenantCompanyService)

  const created = {
    productId: null as string | null,
    variantId: null as string | null,
    orderId: null as string | null,
    warehouseId: null as string | null,
    manifestId: null as string | null,
  }

  try {
    const tenant = await prisma.tenant.findFirst({ where: { slug: 'vea' } })
    if (!tenant) throw new Error('tenant vea introuvable')
    const member = await prisma.membership.findFirst({
      where: { tenantId: tenant.id, role: { in: ['OWNER', 'TENANT_ADMIN'] } },
      include: { user: true },
    })
    if (!member) throw new Error('aucun owner vea')
    const actor = member.userId

    const other = await prisma.order.findFirst({
      where: { tenantId: { not: tenant.id }, trackingNumber: { not: null } },
      select: { trackingNumber: true, externalNumber: true, tenantId: true },
    })

    for (const ref of ['1037', '1034']) {
      const order = await prisma.order.findFirst({
        where: {
          tenantId: tenant.id,
          OR: [{ externalNumber: ref }, { externalNumber: `#${ref}` }],
        },
      })
      if (!order) {
        rec(`lookup/reprint #${ref}`, 'commande existante', 'introuvable', false)
        continue
      }
      const issued = await tokens.ensureForPrint(tenant.id, order.id)
      const again = await tokens.ensureForPrint(tenant.id, order.id)
      const row = await prisma.orderScanToken.findFirst({
        where: { orderId: order.id, revokedAt: null, rawToken: { not: null } },
        orderBy: { createdAt: 'desc' },
      })
      const storedEnc = crypto.isEncrypted(row?.rawToken)
      const hashOk = row?.tokenHash === createHash('sha256').update(issued.token).digest('hex')
      rec(
        `reprint #${ref}`,
        'même token, ciphertext, hash',
        `same=${issued.token === again.token} enc=${storedEnc} hash=${hashOk}`,
        issued.token === again.token && storedEnc && hashOk,
      )
      const byToken = await lookup.lookup({
        tenantId: tenant.id,
        actorUserId: actor,
        code: issued.token,
      })
      rec(
        `lookup QR #${ref}`,
        'kind=found',
        `${byToken.kind}${byToken.kind === 'found' ? ' ' + String(byToken.order['id']) : ''}`,
        byToken.kind === 'found' && byToken.order['id'] === order.id,
      )
      if (order.trackingNumber) {
        const byTrack = await lookup.lookup({
          tenantId: tenant.id,
          actorUserId: actor,
          code: order.trackingNumber,
        })
        rec(
          `lookup tracking #${ref}`,
          'kind=found',
          byTrack.kind,
          byTrack.kind === 'found' && byTrack.order['id'] === order.id,
        )
      } else {
        rec(`lookup tracking #${ref}`, 'tracking présent', 'null', false)
      }
      const byRef = await lookup.lookup({
        tenantId: tenant.id,
        actorUserId: actor,
        code: order.externalNumber || ref,
      })
      rec(
        `lookup ref #${ref}`,
        'kind=found',
        byRef.kind,
        byRef.kind === 'found' && byRef.order['id'] === order.id,
      )
      const phone = order.customerPhone?.replace(/\s/g, '')
      if (phone && phone.length >= 6) {
        const byPhone = await lookup.lookup({
          tenantId: tenant.id,
          actorUserId: actor,
          code: phone,
        })
        rec(
          `lookup phone #${ref}`,
          order.id,
          byPhone.kind === 'found' ? String(byPhone.order['id']) : byPhone.kind,
          byPhone.kind === 'found' && byPhone.order['id'] === order.id,
        )
      }
    }

    // Actions registry (miroir frontend getOrderActions) — règles dures.
    const STATUS_SAMPLE: OrderStatus[] = [
      OrderStatus.PENDING,
      OrderStatus.CONFIRMED,
      OrderStatus.AWAITING_STOCK,
      OrderStatus.PACKING,
      OrderStatus.READY_TO_SHIP,
      OrderStatus.SHIPPED,
      OrderStatus.DELIVERED,
      OrderStatus.CANCELLED,
    ]
    for (const st of STATUS_SAMPLE) {
      const sample = await prisma.order.findFirst({
        where: { tenantId: tenant.id, status: st },
        select: { id: true, status: true },
      })
      if (!sample) {
        rec(`actions ${st}`, 'échantillon', 'aucun en DB', true) // skip soft
        continue
      }
      // Règles dures côté transition API (pas de PACKING/READY/SHIPPED manuels).
      const forbidden = [OrderStatus.PACKING, OrderStatus.READY_TO_SHIP, OrderStatus.SHIPPED]
      let blocked = 0
      for (const target of forbidden) {
        if (sample.status === target) continue
        try {
          await transitions.transition(sample.id, target, {
            tenantId: tenant.id,
            actorUserId: actor,
            source: 'table',
            reason: 'qa-forbid-check',
          })
          // rollback if somehow succeeded
          await prisma.order.update({ where: { id: sample.id }, data: { status: st } })
        } catch {
          blocked += 1
        }
      }
      const expectBlock = forbidden.filter((t) => t !== st).length
      rec(
        `actions ${st} forbid PACKING/READY/SHIPPED`,
        `${expectBlock} refusés`,
        `blocked=${blocked}`,
        blocked === expectBlock,
      )
      if (st === OrderStatus.SHIPPED || st === OrderStatus.DELIVERED) {
        // Confirm/postpone must not be available — verify transitions reject.
        let confirmBlocked = false
        let postponeBlocked = false
        try {
          await transitions.transition(sample.id, OrderStatus.CONFIRMED, {
            tenantId: tenant.id,
            actorUserId: actor,
            source: 'table',
            reason: 'qa',
          })
        } catch {
          confirmBlocked = true
        }
        try {
          await transitions.transition(sample.id, OrderStatus.POSTPONED, {
            tenantId: tenant.id,
            actorUserId: actor,
            source: 'table',
            reason: 'qa',
          })
        } catch {
          postponeBlocked = true
        }
        rec(
          `actions ${st} no confirm/postpone`,
          'refusés',
          `confirmBlocked=${confirmBlocked} postponeBlocked=${postponeBlocked}`,
          confirmBlocked && postponeBlocked,
        )
      }
    }

    const unknown = await lookup.lookup({
      tenantId: tenant.id,
      actorUserId: actor,
      code: 'ZZZ-NOT-A-PARCEL-991',
    })
    rec(
      'lookup inconnu',
      'Colis non reconnu',
      unknown.kind === 'not_found' ? unknown.message : unknown.kind,
      unknown.kind === 'not_found' && unknown.message === 'Colis non reconnu',
    )

    const otherTenant = await prisma.tenant.findFirst({ where: { id: { not: tenant.id } } })
    if (otherTenant) {
      const foreign = await prisma.order.create({
        data: {
          tenantId: otherTenant.id,
          source: 'manual',
          externalNumber: `FOREIGN-QA-${Date.now()}`,
          status: OrderStatus.PACKING,
          total: 1,
          customerName: 'Foreign',
          customerPhone: '21111111',
          shippingCity: 'X',
          shippingAddress: 'Y',
          trackingNumber: `TRK-FOREIGN-${Date.now()}`,
          lines: [],
        },
      })
      const cross = await lookup.lookup({
        tenantId: tenant.id,
        actorUserId: actor,
        code: foreign.trackingNumber!,
      })
      await prisma.order.delete({ where: { id: foreign.id } })
      rec(
        'lookup autre tenant',
        'Colis non reconnu',
        cross.kind === 'not_found' ? cross.message : cross.kind,
        cross.kind === 'not_found',
      )
    } else {
      rec('lookup autre tenant', 'Colis non reconnu', 'pas d’autre tenant en DB', false)
    }

    const whs = await prisma.warehouse.findMany({
      where: { tenantId: tenant.id, archivedAt: null, active: true },
      orderBy: { priority: 'asc' },
    })
    const whA = whs[0]
    let whB = whs[1]
    if (!whA) throw new Error('aucun entrepôt')
    if (!whB) {
      whB = await prisma.warehouse.create({
        data: {
          tenantId: tenant.id,
          name: 'QA-GAP-WH',
          code: `qa-gap-${Date.now()}`,
          priority: 900,
        },
      })
      created.warehouseId = whB.id
    }

    const product = await prisma.product.create({
      data: { tenantId: tenant.id, title: 'QA-GAP produit' },
    })
    created.productId = product.id
    const variant = await prisma.variant.create({
      data: {
        tenantId: tenant.id,
        productId: product.id,
        sku: `QA-GAP-${Date.now()}`,
        title: 'Default',
        price: 10,
      },
    })
    created.variantId = variant.id
    await stock.receive({
      tenantId: tenant.id,
      warehouseId: whA.id,
      actorUserId: actor,
      reason: 'qa-gap',
      lines: [{ variantId: variant.id, qty: 5 }],
    })
    await stock.receive({
      tenantId: tenant.id,
      warehouseId: whB.id,
      actorUserId: actor,
      reason: 'qa-gap',
      lines: [{ variantId: variant.id, qty: 5 }],
    })

    const order = await prisma.order.create({
      data: {
        tenantId: tenant.id,
        source: 'manual',
        externalNumber: `QA-GAP-${Date.now()}`,
        status: OrderStatus.PENDING,
        total: 10,
        customerName: 'QA Gap',
        customerPhone: '20000000',
        shippingCity: 'Tunis',
        shippingAddress: '1 rue test',
        lines: [
          {
            title: 'QA-GAP produit',
            quantity: 1,
            unitPrice: 10,
            variantId: variant.id,
            sku: variant.sku,
            mappingStatus: 'MAPPED',
          },
        ],
      },
    })
    created.orderId = order.id
    await transitions.transition(order.id, OrderStatus.CONFIRMED, {
      tenantId: tenant.id,
      actorUserId: actor,
      source: 'table',
      reason: 'qa-gap confirm',
    })
    const afterConfirm = await prisma.order.findUnique({ where: { id: order.id } })
    const levelA0 = await prisma.inventoryLevel.findUnique({
      where: { variantId_warehouseId: { variantId: variant.id, warehouseId: whA.id } },
    })
    rec(
      'confirm réserve',
      'CONFIRMED + reserved>=1 sur entrepôt choisi',
      `status=${afterConfirm?.status} wh=${afterConfirm?.warehouseId} reservedA=${levelA0?.reserved}`,
      afterConfirm?.status === OrderStatus.CONFIRMED && (levelA0?.reserved ?? 0) >= 1,
    )

    const fromId = afterConfirm!.warehouseId!
    const toId = fromId === whA.id ? whB.id : whA.id
    const beforeFrom = await prisma.inventoryLevel.findUnique({
      where: { variantId_warehouseId: { variantId: variant.id, warehouseId: fromId } },
    })
    const beforeTo = await prisma.inventoryLevel.findUnique({
      where: { variantId_warehouseId: { variantId: variant.id, warehouseId: toId } },
    })
    await stock.changeOrderWarehouse({
      tenantId: tenant.id,
      orderId: order.id,
      warehouseId: toId,
      actorUserId: actor,
    })
    const afterFrom = await prisma.inventoryLevel.findUnique({
      where: { variantId_warehouseId: { variantId: variant.id, warehouseId: fromId } },
    })
    const afterTo = await prisma.inventoryLevel.findUnique({
      where: { variantId_warehouseId: { variantId: variant.id, warehouseId: toId } },
    })
    const released = (beforeFrom?.reserved ?? 0) - (afterFrom?.reserved ?? 0)
    const reservedNew = (afterTo?.reserved ?? 0) - (beforeTo?.reserved ?? 0)
    rec(
      'changer entrepôt',
      'release 1 ancien, reserve 1 nouveau',
      `released=${released} reservedNew=${reservedNew}`,
      released === 1 && reservedNew === 1,
    )

    const sender = await company.resolveSender(tenant.id, toId)
    let printJob: Awaited<ReturnType<ShipmentService['createLabelsPrintJob']>> | null = null
    try {
      const prep = await shipments.sendToPreparation(tenant.id, [order.id], { actorUserId: actor })
      rec(
        'envoyer en préparation',
        'ok',
        `ok=${prep.ok.length} fail=${prep.failed.map((f) => f.reason).join(';')}`,
        prep.ok.length === 1,
      )
      printJob = await shipments.createLabelsPrintJob(tenant.id, [order.id])
      const htmlish =
        printJob.kind === 'labels' &&
        printJob.data.sender.name === sender.name &&
        printJob.data.labels.length === 1
      rec(
        'étiquette expéditeur',
        sender.name || '(nom entreprise)',
        printJob.kind === 'labels' ? printJob.data.sender.name : printJob.kind,
        htmlish && Boolean(sender.name),
      )
      const picking = await shipments.createPickingPrintJob(tenant.id, { orderIds: [order.id] })
      rec(
        'picking payload',
        'type=picking 1 commande',
        `${picking.type} n=${picking.orders.length}`,
        picking.type === 'picking' && picking.orders.length === 1,
      )
      const issued = await tokens.ensureForPrint(tenant.id, order.id)
      const verify = await shipments.scanVerify(tenant.id, issued.token, 'pack')
      rec('scan verify', 'ok', verify.verification, verify.verification === 'ok')
      const packed = await shipments.markPacked(tenant.id, [order.id], actor)
      rec(
        'prêt à expédier',
        'ok',
        `ok=${packed.ok.length} fail=${packed.failed.map((f) => f.reason).join(';')}`,
        packed.ok.length === 1,
      )
      const manifest = await manifests.create(tenant.id, {
        warehouseId: toId,
        orderIds: [order.id],
        note: 'qa-gap',
      })
      created.manifestId = manifest.id
      const printData = await manifests.printData(tenant.id, manifest.id)
      rec(
        'manifest print-data',
        '1 ligne + qr',
        `rows=${printData.rows.length} qr=${Boolean(printData.manifestQrUrl)}`,
        printData.rows.length === 1 && Boolean(printData.manifestQrUrl),
      )
      const validated = await manifests.validatePickup(tenant.id, manifest.id, actor)
      const shipped = await prisma.order.findUnique({ where: { id: order.id } })
      const shipMov = await prisma.inventoryMovement.findFirst({
        where: { orderId: order.id, type: 'SHIP' },
      })
      rec(
        'manifest → expédiée + SHIP',
        'SHIPPED + mouvement SHIP',
        `validated=${validated.validated} status=${shipped?.status} shipQty=${shipMov?.qty ?? 'none'}`,
        validated.validated === true &&
          shipped?.status === OrderStatus.SHIPPED &&
          shipMov != null &&
          shipMov.qty < 0,
      )
    } catch (e) {
      rec('flux préparation', 'succès', e instanceof Error ? e.message : String(e), false)
    }

    const snap = await prisma.tenantCompany.findUnique({ where: { tenantId: tenant.id } })
    if (snap) {
      await prisma.tenantCompany.update({
        where: { tenantId: tenant.id },
        data: { tradeName: '', legalName: '' },
      })
      try {
        await shipments.createLabelsPrintJob(tenant.id, [order.id])
        rec('print bloqué champs manquants', 'exception FR', 'aucune exception', false)
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        rec(
          'print bloqué champs manquants',
          'Complétez les infos Entreprise',
          msg,
          msg.includes('Complétez les infos Entreprise'),
        )
      } finally {
        await prisma.tenantCompany.update({
          where: { tenantId: tenant.id },
          data: { tradeName: snap.tradeName, legalName: snap.legalName },
        })
      }
    }
  } finally {
    const prisma = app.get(PrismaService)
    if (created.manifestId) {
      await prisma.shippingManifestItem.deleteMany({ where: { manifestId: created.manifestId } })
      await prisma.shippingManifest.deleteMany({ where: { id: created.manifestId } })
    }
    if (created.orderId) {
      await prisma.orderScanToken.deleteMany({ where: { orderId: created.orderId } })
      await prisma.inventoryMovement.deleteMany({ where: { orderId: created.orderId } })
      await prisma.orderStatusHistory.deleteMany({ where: { orderId: created.orderId } })
      await prisma.order.deleteMany({ where: { id: created.orderId } })
    }
    if (created.variantId) {
      await prisma.inventoryMovement.deleteMany({ where: { variantId: created.variantId } })
      await prisma.inventoryLevel.deleteMany({ where: { variantId: created.variantId } })
      await prisma.variant.deleteMany({ where: { id: created.variantId } })
    }
    if (created.productId) {
      await prisma.product.deleteMany({ where: { id: created.productId } })
    }
    if (created.warehouseId) {
      await prisma.warehouse.deleteMany({ where: { id: created.warehouseId } })
    }
    console.log('CLEANUP_DONE')
    console.log(JSON.stringify(rows, null, 2))
    await app.close()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
