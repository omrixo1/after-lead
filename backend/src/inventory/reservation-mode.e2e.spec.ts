/**
 * Parcel-only reservation is a per-tenant setting (default SHELF).
 */
import { config as loadDotenv } from 'dotenv'
import { resolve } from 'path'

loadDotenv({ path: resolve(__dirname, '../../.env.test'), override: true })
loadDotenv({ path: resolve(__dirname, '../../.env'), override: false })

import { OrderStatus, PrismaClient, ReservationMode } from '@prisma/client'

import { canTransition } from '../apps/core/lifecycle'

jest.setTimeout(30_000)

describe('Reservation mode schema + lifecycle', () => {
  const prisma = new PrismaClient()

  afterAll(async () => {
    await prisma.$disconnect()
  })

  it('persists reservationMode SHELF by default and accepts PARCEL_ONLY', async () => {
    const tenant = await prisma.tenant.create({
      data: { name: `rm-${Date.now()}`, slug: `rm-${Date.now()}` },
    })
    const created = await prisma.tenantInventorySettings.create({
      data: { tenantId: tenant.id },
    })
    expect(created.reservationMode).toBe(ReservationMode.SHELF)

    const updated = await prisma.tenantInventorySettings.update({
      where: { tenantId: tenant.id },
      data: { reservationMode: ReservationMode.PARCEL_ONLY, wmsEnabled: true },
    })
    expect(updated.reservationMode).toBe(ReservationMode.PARCEL_ONLY)

    await prisma.tenantInventorySettings.delete({ where: { tenantId: tenant.id } })
    await prisma.tenant.delete({ where: { id: tenant.id } })
  })

  it('allows PENDING → AWAITING_PARCEL and AWAITING_PARCEL → CONFIRMED', () => {
    expect(canTransition(OrderStatus.PENDING, OrderStatus.AWAITING_PARCEL)).toBe(true)
    expect(canTransition(OrderStatus.AWAITING_PARCEL, OrderStatus.CONFIRMED)).toBe(true)
  })

  it('stores parcelWaitJson on Order', async () => {
    const tenant = await prisma.tenant.create({
      data: { name: `pw-${Date.now()}`, slug: `pw-${Date.now()}` },
    })
    const order = await prisma.order.create({
      data: {
        tenantId: tenant.id,
        source: 'manual',
        status: OrderStatus.AWAITING_PARCEL,
        currency: 'TND',
        total: 10,
        lines: [],
        customerName: 'Test',
        customerPhone: '+21620000000',
        shippingAddress: 'Tunis',
        shippingCity: 'La Marsa',
        shippingGov: 'Tunis',
        parcelWaitJson: [{ name: 'Pack Éclat', qty: 1, reason: 'NO_FREE' }],
      },
    })
    expect(order.parcelWaitJson).toEqual([{ name: 'Pack Éclat', qty: 1, reason: 'NO_FREE' }])
    await prisma.order.delete({ where: { id: order.id } })
    await prisma.tenant.delete({ where: { id: tenant.id } })
  })
})
