import { PrismaClient } from '@prisma/client'

import { CredentialsCryptoService } from '../../apps/core/credentials-crypto'
import { IntigoService } from './intigo.service'
import type { IntigoFetch } from './intigo-client'

jest.setTimeout(60_000)

const prisma = new PrismaClient()
const stamp = `${Date.now()}`

/**
 * Mocked Intigo HTTP — no live account. Covers COD (orderCod), missing address
 * hard-block, and cid idempotency on a real local test DB.
 */
describe('Intigo createParcelsForOrders (mocked API, real DB)', () => {
  let tenantId = ''
  let accountId = ''
  let warehouseId = ''
  let svc: IntigoService

  beforeAll(async () => {
    const tenant = await prisma.tenant.create({
      data: { name: `Intigo e2e ${stamp}`, slug: `intigo-${stamp}` },
    })
    tenantId = tenant.id
    const warehouse = await prisma.warehouse.create({
      data: { tenantId, name: 'Principal', code: 'MAIN', kind: 'INTERNAL' },
    })
    warehouseId = warehouse.id
    const crypto = {
      encryptJson: (v: unknown) => `enc:${JSON.stringify(v)}`,
      decryptJson: (v: string) => JSON.parse(v.replace(/^enc:/, '')),
      encryptUtf8: (v: string) => `enc:${v}`,
      decryptUtf8: (v: string) => v.replace(/^enc:/, ''),
    } as unknown as CredentialsCryptoService
    const account = await prisma.carrierAccount.create({
      data: {
        tenantId,
        carrierKey: 'intigo',
        name: 'Intigo',
        credentialsEnc: crypto.encryptJson({ apiKey: 'test-key' }),
        settingsJson: { pickupByWarehouse: { [warehouseId]: 1 } },
        isDefault: true,
        active: true,
      },
    })
    accountId = account.id
    svc = new IntigoService(
      prisma as never,
      crypto,
      { transition: async () => ({ appliedStatus: 'SHIPPED' }) } as never,
      { resolveStageId: async () => null } as never,
      {
        applyEstimateFromTariff: async () => undefined,
        applyApiDeliveryFee: async () => undefined,
      } as never,
      {} as never,
    )
  })

  afterAll(async () => {
    await prisma.shipmentEvent.deleteMany({ where: { order: { tenantId } } }).catch(() => undefined)
    await prisma.order.deleteMany({ where: { tenantId } })
    await prisma.carrierAccount.deleteMany({ where: { tenantId } })
    await prisma.warehouse.deleteMany({ where: { tenantId } })
    await prisma.tenant.delete({ where: { id: tenantId } }).catch(() => undefined)
    await prisma.$disconnect()
  })

  function fetchStub(handler: (url: string, method: string, body?: string) => { status: number; body: unknown }) {
    const calls: Array<{ url: string; method: string; body?: string }> = []
    const fetchImpl: IntigoFetch = async (input) => {
      calls.push({ url: input.url, method: input.method, body: input.body })
      const res = handler(input.url, input.method, input.body)
      return { status: res.status, body: res.body, text: JSON.stringify(res.body), headers: {} }
    }
    return { fetchImpl, calls }
  }

  it('sends COD = order total (749.95, free shipping: no default fee added) and stores tracking', async () => {
    const order = await prisma.order.create({
      data: {
        tenantId,
        status: 'CONFIRMED',
        source: 'manual',
        total: 749.95,
        shippingFee: 0,
        isCod: true,
        externalNumber: `INT-COD-${stamp}`,
        customerName: 'Sami',
        customerPhone: '98123456',
        shippingGov: 'Tunis',
        shippingCity: 'La Marsa',
        shippingAddress: '1 rue Test',
        warehouseId,
        lines: [{ title: 'Snowboard', quantity: 1, unitPrice: 749.95 }],
      },
    })
    const { fetchImpl, calls } = fetchStub((url, method, body) => {
      if (url.includes('/parcels/?search=')) {
        return { status: 200, body: { parcels: [] } }
      }
      if (method === 'POST' && url.includes('batch-by-name')) {
        const parsed = body ? (JSON.parse(body) as { parcels: Array<{ price: number }> }) : { parcels: [] }
        expect(parsed.parcels[0]?.price).toBe(749.95)
        return {
          status: 201,
          body: {
            total: 1,
            created: 1,
            failed: 0,
            results: [{ index: 0, success: true, nid: 'NID-COD-1', district_fallback: null }],
          },
        }
      }
      if (url.includes('/parcels/NID-COD-1')) {
        return { status: 200, body: { nid: 'NID-COD-1', delivery_fee: 7 } }
      }
      return { status: 404, body: {} }
    })
    const account = await prisma.carrierAccount.findUniqueOrThrow({ where: { id: accountId } })
    const outcomes = await svc.createParcelsForOrders({
      account,
      orders: [order],
      fetchImpl,
    })
    expect(outcomes.get(order.id)).toMatchObject({ ok: true, trackingNumber: 'NID-COD-1' })
    await svc.persistCreateOutcome(order.id, accountId, outcomes.get(order.id)!)
    const updated = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(updated.trackingNumber).toBe('NID-COD-1')
    expect(updated.shipmentLastError).toBeNull()
    expect(calls.some((c) => c.url.includes('batch-by-name'))).toBe(true)
  })

  it('blocks missing governorate/city without calling Intigo', async () => {
    const order = await prisma.order.create({
      data: {
        tenantId,
        status: 'CONFIRMED',
        source: 'manual',
        total: 50,
        shippingFee: 7,
        isCod: true,
        externalNumber: `INT-ADDR-${stamp}`,
        customerName: 'Sami',
        customerPhone: '98123457',
        shippingGov: '',
        shippingCity: '',
        shippingAddress: 'somewhere',
        warehouseId,
        lines: [{ title: 'Item', quantity: 1 }],
      },
    })
    const { fetchImpl, calls } = fetchStub(() => {
      throw new Error('network must not be called')
    })
    const account = await prisma.carrierAccount.findUniqueOrThrow({ where: { id: accountId } })
    const outcomes = await svc.createParcelsForOrders({
      account,
      orders: [order],
      fetchImpl,
    })
    expect(calls).toHaveLength(0)
    expect(outcomes.get(order.id)).toMatchObject({
      ok: false,
      messageCode: 'shipping.intigoMissingGovernorate',
    })
    await svc.persistCreateOutcome(order.id, accountId, outcomes.get(order.id)!)
    const updated = await prisma.order.findUniqueOrThrow({ where: { id: order.id } })
    expect(updated.trackingNumber).toBeNull()
    expect(updated.shipmentLastError).toMatch(/gouvernorat|governorate|ولاية/i)
  })

  it('adopts existing cid without recreating (Shipper S0 parity)', async () => {
    const order = await prisma.order.create({
      data: {
        tenantId,
        status: 'CONFIRMED',
        source: 'manual',
        total: 40,
        shippingFee: 7,
        isCod: true,
        externalNumber: `INT-IDEM-${stamp}`,
        customerName: 'Sami',
        customerPhone: '98123458',
        shippingGov: 'Tunis',
        shippingCity: 'La Marsa',
        shippingAddress: '2 rue Test',
        warehouseId,
        lines: [{ title: 'Item', quantity: 1 }],
      },
    })
    const { fetchImpl, calls } = fetchStub((url) => {
      if (url.includes('/parcels/?search=')) {
        return {
          status: 200,
          body: {
            parcels: [{ nid: 'NID-EXISTING', cid: `INT-IDEM-${stamp}`, status: 1000 }],
          },
        }
      }
      throw new Error(`unexpected ${url}`)
    })
    const account = await prisma.carrierAccount.findUniqueOrThrow({ where: { id: accountId } })
    const outcomes = await svc.createParcelsForOrders({
      account,
      orders: [order],
      fetchImpl,
    })
    expect(outcomes.get(order.id)).toEqual({
      ok: true,
      trackingNumber: 'NID-EXISTING',
      districtFallback: null,
    })
    expect(calls.some((c) => c.url.includes('batch-by-name'))).toBe(false)
  })
})
