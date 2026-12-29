import { OrderStatus } from '@prisma/client'

import { confirmationRatePct } from '@afterlead/shared'

import { PrismaService } from '../prisma/prisma.service'
import { isUnprocessedLead, kpiOrderAmount } from '../orders/lead-import-kpi'
import { DashboardService, startOfZonedDay, DEFAULT_DASHBOARD_TZ } from './dashboard.service'

jest.setTimeout(60_000)

const stamp = `${Date.now()}`

describe('lead KPI helpers', () => {
  it('unprocessed leads are 0 TND and stay out of treated metrics', () => {
    expect(isUnprocessedLead({ isLead: true, confirmedAt: null, status: 'PENDING' })).toBe(true)
    expect(isUnprocessedLead({ isLead: true, confirmedAt: null, status: 'CANCELLED' })).toBe(false)
    expect(isUnprocessedLead({ isLead: true, confirmedAt: new Date(), status: 'CONFIRMED' })).toBe(false)
    expect(kpiOrderAmount({ isLead: true, confirmedAt: null, total: 7 })).toBe(0)
    expect(kpiOrderAmount({ isLead: false, confirmedAt: null, total: 50 })).toBe(50)
  })
})

describe('dashboard Commandes counts imported leads', () => {
  const prisma = new PrismaService()
  let tenantId: string
  const leadIds: string[] = []

  const filters = () => {
    const now = new Date()
    return {
      preset: 'today' as const,
      from: startOfZonedDay(now, DEFAULT_DASHBOARD_TZ),
      to: now,
      dateBase: 'created' as const,
      memberIds: [] as string[],
      connectionId: null,
      provider: null,
    }
  }

  const overview = () =>
    new DashboardService(prisma).getOverview({
      tenantId,
      filters: filters(),
      actorUserId: 'owner',
      actorRole: 'OWNER',
    }) as Promise<{
      kpis: {
        orders: { value: number; shop?: number; leads?: number }
        ordersAmount: { value: number }
        confirmationRate: number | null
        pending: number
        revenue: { value: number }
      }
      rates: { confirmation: { num: number; den: number; value: number | null } }
      series: Array<{ orders: number }>
      attention: { counts: { byStatus: Record<string, number> }; toConfirm: { count: number } }
    }>

  beforeAll(async () => {
    await prisma.$connect()
    tenantId = (await prisma.tenant.create({ data: { name: `LKPI ${stamp}`, slug: `lkpi-${stamp}` } })).id
    const shop = (status: OrderStatus, total: number, phone: string, confirmed: boolean) =>
      prisma.order.create({
        data: {
          tenantId,
          source: 'manual',
          status,
          currency: 'TND',
          total,
          shippingFee: 7,
          isCod: true,
          customerName: 'Shop',
          customerPhone: phone,
          shippingCity: 'Tunis',
          shippingAddress: 'x',
          shippingGov: 'Tunis',
          confirmedAt: confirmed ? new Date() : null,
          lines: [],
        },
      })
    await shop(OrderStatus.PENDING, 50, '21000001', false)
    await shop(OrderStatus.PENDING, 40, '21000002', false)
    await shop(OrderStatus.CONFIRMED, 60, '21000003', true)
    await shop(OrderStatus.DELIVERED, 90, '21000004', true)

    await prisma.order.createMany({
      data: Array.from({ length: 137 }, (_, i) => ({
        tenantId,
        source: 'lead_import',
        status: OrderStatus.PENDING,
        currency: 'TND',
        total: 7,
        shippingFee: 7,
        isCod: true,
        isLead: true,
        customerName: `Lead ${i}`,
        customerPhone: `22${String(100000 + i).slice(-6)}`,
        shippingCity: '',
        shippingAddress: '',
        lines: [],
      })),
    })
    const leads = await prisma.order.findMany({
      where: { tenantId, isLead: true },
      select: { id: true },
      orderBy: { customerPhone: 'asc' },
    })
    leadIds.push(...leads.map((row) => row.id))
  })

  afterAll(async () => {
    await prisma.order.deleteMany({ where: { tenantId } }).catch(() => undefined)
    await prisma.tenant.delete({ where: { id: tenantId } }).catch(() => undefined)
    await prisma.$disconnect()
  })

  it('counts 4 shop orders + 137 leads as 141 without moving the confirmation rate', async () => {
    const data = await overview()
    expect(data.kpis.orders.value).toBe(141)
    expect(data.kpis.orders.shop).toBe(4)
    expect(data.kpis.orders.leads).toBe(137)
    expect(data.series.reduce((sum, row) => sum + row.orders, 0)).toBe(141)
    expect(data.kpis.ordersAmount.value).toBe(240)
    expect(data.kpis.revenue.value).toBe(90)
    expect(data.rates.confirmation.den).toBe(2)
    expect(data.rates.confirmation.num).toBe(2)
    expect(data.kpis.confirmationRate).toBe(100)
    expect(data.kpis.pending).toBe(139)
    expect(data.attention.counts.byStatus.PENDING).toBe(139)
    expect(data.attention.toConfirm.count).toBe(139)

    const leadsOnly = (await new DashboardService(prisma).getOverview({
      tenantId,
      filters: { ...filters(), orderSource: 'leads' },
      actorUserId: 'owner',
      actorRole: 'OWNER',
    })) as { kpis: { orders: { value: number } } }
    expect(leadsOnly.kpis.orders.value).toBe(137)
  })

  it('counts 10 processed leads (3 confirmed) in the confirmation rate', async () => {
    const now = new Date()
    await prisma.order.updateMany({
      where: { id: { in: leadIds.slice(0, 3) } },
      data: { status: OrderStatus.CONFIRMED, confirmedAt: now },
    })
    await prisma.order.updateMany({
      where: { id: { in: leadIds.slice(3, 10) } },
      data: { status: OrderStatus.CANCELLED },
    })

    const data = await overview()
    expect(data.kpis.orders.value).toBe(141)
    expect(data.rates.confirmation.den).toBe(12)
    expect(data.rates.confirmation.num).toBe(5)
    expect(data.kpis.confirmationRate).toBe(confirmationRatePct(5, 12))
    expect(data.kpis.pending).toBe(129)
    expect(data.attention.toConfirm.count).toBe(129)
  })
})
