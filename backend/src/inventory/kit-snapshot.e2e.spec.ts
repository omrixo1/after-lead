process.env.E2E_SKIP_WEBHOOK_BOOT = '1'

import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import {
  InventoryMovementType,
  MembershipRole,
  OrderStatus,
  PrismaClient,
  StockLayerSourceType,
  UserStatus,
} from '@prisma/client'
import * as bcrypt from 'bcrypt'

import { AppModule } from '../app.module'
import { TurnstileService } from '../auth/turnstile.service'
import { OrderTransitionService } from '../orders/order-transition.service'
import type { StoredOrderLine } from './inventory.types'
import { PacksService } from './packs.service'
import { ProductsService } from './products.service'
import { StockService } from './stock.service'
import { WmsLocationService } from './wms-location.service'
import { WmsPickService } from './wms-pick.service'

jest.setTimeout(180_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`
const password = 'KitSnap!2026Aa'

describe('Kit snapshot / reserve / pick / return', () => {
  let app: INestApplication
  let tenantId = ''
  let warehouseId = ''
  let locationId = ''
  let ownerId = ''
  let waxId = ''
  let gripId = ''
  let packId = ''
  let todoPackId = ''
  let seq = 0

  const transitions = () => app.get(OrderTransitionService)

  async function stockIn(variantId: string, qty: number) {
    await app.get(StockService).applyOnHandDelta({
      tenantId,
      variantId,
      delta: qty,
      reason: 'Inventaire',
      type: 'ADJUST',
      warehouseId,
    })
  }

  async function makeOrder(variantId: string, title: string) {
    seq += 1
    return prisma.order.create({
      data: {
        tenantId,
        warehouseId,
        source: 'manual',
        externalId: `kit-${seq}-${stamp}`,
        externalNumber: `#KIT${seq}`,
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 40,
        shippingFee: 0,
        isCod: true,
        customerName: 'Client Kit',
        customerPhone: '+21690111000',
        shippingCity: 'La Marsa',
        shippingAddress: '10 rue Kit',
        shippingGov: 'Tunis',
        lines: [{ variantId, quantity: 1, unitPrice: 40, title, mappingStatus: 'MAPPED' }],
      },
    })
  }

  const reservedOf = async (variantId: string) =>
    (
      await prisma.inventoryLevel.findFirst({
        where: { variantId, warehouseId, locationId },
      })
    )?.reserved ?? 0

  const onHandOf = async (variantId: string) =>
    (
      await prisma.inventoryLevel.aggregate({
        where: { variantId, warehouseId },
        _sum: { onHand: true },
      })
    )._sum.onHand ?? 0

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TurnstileService)
      .useValue({ verifyTurnstileToken: async () => true })
      .compile()
    app = moduleRef.createNestApplication()
    await app.init()

    tenantId = (await prisma.tenant.create({ data: { name: `KIT ${stamp}`, slug: `kit-${stamp}` } })).id
    await prisma.tenantInventorySettings.create({
      data: { tenantId, wmsEnabled: true, reservationMode: 'SHELF' },
    })
    const owner = await prisma.user.create({
      data: {
        email: `kit.owner.${stamp}@example.com`,
        passwordHash: await bcrypt.hash(password, 4),
        status: UserStatus.ACTIVE,
        tenantId,
        fullName: 'Kit Owner',
      },
    })
    ownerId = owner.id
    await prisma.membership.create({ data: { userId: ownerId, tenantId, role: MembershipRole.OWNER } })
    warehouseId = (
      await prisma.warehouse.create({ data: { tenantId, name: 'Entrepôt Kit', code: `KIT-${stamp}`, isDefault: true } })
    ).id
    await app.get(WmsLocationService).seedWarehouse(tenantId, warehouseId)
    locationId = await app.get(WmsLocationService).defaultLocationId(tenantId, warehouseId)

    const waxProduct = await prisma.product.create({ data: { tenantId, title: 'Cire' } })
    waxId = (
      await prisma.variant.create({
        data: { tenantId, productId: waxProduct.id, title: 'Default', sku: `WAX-${stamp}`, costPrice: 4 },
      })
    ).id
    const gripProduct = await prisma.product.create({ data: { tenantId, title: 'Grip' } })
    gripId = (
      await prisma.variant.create({
        data: { tenantId, productId: gripProduct.id, title: 'Default', sku: `GRP-${stamp}`, costPrice: 3 },
      })
    ).id
    const packProduct = await prisma.product.create({ data: { tenantId, title: 'Pack 2' } })
    packId = (
      await prisma.variant.create({
        data: {
          tenantId,
          productId: packProduct.id,
          title: 'Default',
          sku: `P2-${stamp}`,
          price: 40,
          isBundle: true,
          inventoryTracked: false,
        },
      })
    ).id
    await app.get(ProductsService).setBundleComponents({
      tenantId,
      bundleVariantId: packId,
      components: [{ componentVariantId: waxId, qty: 2 }],
      source: 'MANUAL',
    })

    const todoProduct = await prisma.product.create({ data: { tenantId, title: 'Pack Découverte' } })
    todoPackId = (
      await prisma.variant.create({
        data: {
          tenantId,
          productId: todoProduct.id,
          title: 'Default',
          sku: `TODO-${stamp}`,
          price: 30,
          isBundle: true,
          inventoryTracked: false,
        },
      })
    ).id

    await stockIn(waxId, 20)
    await stockIn(gripId, 20)
    await prisma.stockLayer.create({
      data: {
        tenantId,
        variantId: waxId,
        warehouseId,
        locationId,
        receivedAt: new Date('2026-10-01T08:00:00Z'),
        sourceType: StockLayerSourceType.MIGRATION,
        qtyReceived: 20,
        qtyRemaining: 20,
      },
    })
  })

  afterAll(async () => {
    await app.close()
    await prisma.$disconnect()
  })

  it('rejects kit-in-kit and zero qty', async () => {
    await expect(
      app.get(ProductsService).setBundleComponents({
        tenantId,
        bundleVariantId: packId,
        components: [{ componentVariantId: packId, qty: 1 }],
        source: 'MANUAL',
      }),
    ).rejects.toMatchObject({ response: { messageCode: 'inventory.bundleSelf' } })

    const otherPackProduct = await prisma.product.create({ data: { tenantId, title: 'Pack 3' } })
    const otherPack = (
      await prisma.variant.create({
        data: { tenantId, productId: otherPackProduct.id, title: '', isBundle: true, inventoryTracked: false },
      })
    ).id
    await app.get(ProductsService).setBundleComponents({
      tenantId,
      bundleVariantId: otherPack,
      components: [{ componentVariantId: gripId, qty: 1 }],
      source: 'MANUAL',
    })
    await expect(
      app.get(ProductsService).setBundleComponents({
        tenantId,
        bundleVariantId: packId,
        components: [{ componentVariantId: otherPack, qty: 1 }],
        source: 'MANUAL',
      }),
    ).rejects.toMatchObject({ response: { messageCode: 'inventory.bundleNested' } })

    await expect(
      app.get(ProductsService).setBundleComponents({
        tenantId,
        bundleVariantId: packId,
        components: [{ componentVariantId: waxId, qty: 0 }],
        source: 'MANUAL',
      }),
    ).rejects.toMatchObject({ response: { messageCode: 'inventory.bundleZeroQty' } })
  })

  it('Pack 2 expands, reserves and picks the components', async () => {
    const order = await makeOrder(packId, 'Pack 2')
    await transitions().transition(order.id, OrderStatus.CONFIRMED, {
      tenantId,
      actorUserId: ownerId,
      source: 'system',
    })
    const confirmed = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    const lines = confirmed.lines as StoredOrderLine[]
    expect(lines[0]?.isBundle).toBe(true)
    expect(lines[0]?.bundleComponents).toEqual([
      expect.objectContaining({
        variantId: waxId,
        componentVariantId: waxId,
        qty: 2,
        unitCost: 4,
      }),
    ])
    expect(await reservedOf(waxId)).toBe(2)
    expect(await reservedOf(packId)).toBe(0)

    const demand = await app.get(StockService).expandDemand(tenantId, lines)
    expect(demand.get(waxId)?.qty).toBe(2)
    expect(demand.has(packId)).toBe(false)

    await transitions().transition(order.id, OrderStatus.PACKING, {
      tenantId,
      actorUserId: ownerId,
      source: 'wms',
    })
    await app.get(WmsPickService).createPickTasksForOrders(tenantId, [order.id], { actorUserId: ownerId })
    const pickLines = await prisma.pickTaskLine.findMany({
      where: { task: { orderId: order.id } },
    })
    expect(pickLines.some((l) => l.variantId === waxId && l.qtyExpected === 2)).toBe(true)
    expect(pickLines.some((l) => l.variantId === packId)).toBe(false)
  })

  it('keeps the confirmation snapshot after a later composition edit', async () => {
    const order = await makeOrder(packId, 'Pack 2')
    await transitions().transition(order.id, OrderStatus.CONFIRMED, {
      tenantId,
      actorUserId: ownerId,
      source: 'system',
    })
    await app.get(PacksService).update(tenantId, packId, ownerId, {
      components: [
        { componentVariantId: waxId, qty: 1 },
        { componentVariantId: gripId, qty: 1 },
      ],
      applyToOpenOrders: false,
    })
    const kept = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    const lines = kept.lines as StoredOrderLine[]
    expect(lines[0]?.bundleComponents).toEqual([
      expect.objectContaining({ componentVariantId: waxId, qty: 2 }),
    ])
    const demand = await app.get(StockService).expandDemand(tenantId, lines)
    expect(demand.get(waxId)?.qty).toBe(2)
    expect(demand.has(gripId)).toBe(false)

    await app.get(PacksService).update(tenantId, packId, ownerId, {
      components: [{ componentVariantId: waxId, qty: 2 }],
      applyToOpenOrders: false,
    })
  })

  it('blocks an unconfigured pack from confirmation and preparation', async () => {
    const order = await makeOrder(todoPackId, 'Pack Découverte')
    await expect(
      transitions().transition(order.id, OrderStatus.CONFIRMED, {
        tenantId,
        actorUserId: ownerId,
        source: 'system',
      }),
    ).rejects.toMatchObject({ response: { messageCode: 'inventory.undefinedKit' } })

    await prisma.order.update({
      where: { id: order.id },
      data: { status: OrderStatus.CONFIRMED },
    })
    await expect(
      transitions().transition(order.id, OrderStatus.PACKING, {
        tenantId,
        actorUserId: ownerId,
        source: 'wms',
      }),
    ).rejects.toMatchObject({ response: { messageCode: 'inventory.undefinedKit' } })
  })

  it('return restocks the snapshotted components', async () => {
    const before = await onHandOf(waxId)
    const order = await makeOrder(packId, 'Pack 2')
    await transitions().transition(order.id, OrderStatus.CONFIRMED, {
      tenantId,
      actorUserId: ownerId,
      source: 'system',
    })
    await transitions().transition(order.id, OrderStatus.PACKING, {
      tenantId,
      actorUserId: ownerId,
      source: 'wms',
    })
    await transitions().transition(order.id, OrderStatus.READY_TO_SHIP, {
      tenantId,
      actorUserId: ownerId,
      source: 'shipping',
    })
    await transitions().transition(order.id, OrderStatus.SHIPPED, {
      tenantId,
      actorUserId: ownerId,
      source: 'shipping',
    })
    expect(await onHandOf(waxId)).toBe(before - 2)

    await transitions().transition(order.id, OrderStatus.RETURN_IN_TRANSIT, {
      tenantId,
      actorUserId: ownerId,
      source: 'courier',
    })
    await transitions().transition(order.id, OrderStatus.RETURNED, {
      tenantId,
      actorUserId: ownerId,
      source: 'courier',
      returnDecisions: [{ lineIndex: 0, variantId: packId, mode: 'RETURN_IN', packMode: 'whole' }],
    })
    expect(await onHandOf(waxId)).toBe(before)

    const shipMoves = await prisma.inventoryMovement.count({
      where: { orderId: order.id, variantId: waxId, type: InventoryMovementType.SHIP },
    })
    expect(shipMoves).toBeGreaterThan(0)
  })
})
