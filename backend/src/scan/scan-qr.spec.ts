import { MembershipRole, OrderStatus } from '@prisma/client'

import { InternalDeliveryAdapter } from '../shipping/carrier/adapters/internal-delivery.adapter'
import { fakeLabelPdfService, sampleLabelsPayload } from '../shipping/html-pdf.fake-spec'
import { ScanResolveService } from './scan-resolve.service'
import { ScanTokenService } from './scan-token.service'

describe('Shipping QR / scan', () => {
  const { labels, html: renderedHtml } = fakeLabelPdfService()

  describe('QR on all label formats', () => {
    const formats = ['A6_THERMAL', 'A4_1', 'A4_4'] as const
    for (const format of formats) {
      it(`QR URL embedded on ${format}`, async () => {
        const adapter = new InternalDeliveryAdapter()
        const qrUrl = 'https://app.afterlead.test/s/AbCdEfGhIjKlMnOpQrStUv'
        const result = await adapter.createShipment(
          {
            id: 'o1',
            externalNumber: '99',
            customerName: 'Test',
            customerPhone: '98',
            shippingAddress: 'a',
            shippingCity: 'Tunis',
            shippingGov: 'Tunis',
            shippingNotes: null,
            total: 10,
            currency: 'TND',
            isCod: true,
            shippingFee: 0,
            lines: [{ title: 'X', quantity: 1 }],
          },
          {
            account: { id: 'a', carrierKey: 'internal', name: 'I', credentials: {} },
            sender: { name: 'S', phone: '', address: '', city: '', gov: '' },
            labelFormat: format,
            pickupDate: new Date(),
            qrUrl,
          },
        )
        expect(result.trackingNumber.length).toBeGreaterThan(8)
        // The label is rendered at print time from the shared template, with the scan QR inline.
        const qrSvg = await labels.toSvg('qrcode', qrUrl, { scale: 4, widthMm: 25 })
        const barcodeSvg = await labels.toSvg('code128', result.trackingNumber, { height: 10 })
        expect(qrSvg).toContain('<svg')
        expect(barcodeSvg).toContain('<svg')
        const pdf = await labels.renderLabelsPdf(
          sampleLabelsPayload(
            { trackingNumber: result.trackingNumber, qrSvg, barcodeSvg, qrUrl },
            { labelFormat: format },
          ),
        )
        expect(pdf.subarray(0, 4).toString()).toBe('%PDF')
        const doc = renderedHtml.htmls.at(-1)!
        expect(doc).toContain(qrSvg)
        expect(doc).toContain(barcodeSvg)
        expect(doc).toContain(result.trackingNumber)
      })
    }
  })

  describe('ScanResolveService routing', () => {
    function makeResolve(prisma: unknown, tokens: unknown) {
      // The shared code reader finds a typed code with `findMany` (several orders can share a number): same rows.
      const p = prisma as { order?: { findFirst: (a: unknown) => Promise<unknown>; findMany?: unknown } }
      if (p.order && !p.order.findMany) {
        p.order.findMany = async (a: unknown) => {
          const r = await p.order!.findFirst(a)
          return r ? [r] : []
        }
      }
      return new ScanResolveService(prisma as never, tokens as never)
    }

    it('pack context → ship_print for READY_TO_SHIP', async () => {
      const svc = makeResolve(
        {
          order: {
            findFirst: jest.fn(async () => ({
              id: 'o1',
              status: OrderStatus.READY_TO_SHIP,
              cancelled: false,
              externalNumber: '1',
              customerName: 'A',
            })),
          },
          shippingManifest: { findFirst: jest.fn() },
          shippingManifestItem: { findFirst: jest.fn() },
        },
        {
          resolveRawToken: jest.fn(),
          hashToken: (t: string) => t,
        },
      )
      const res = await svc.resolve({
        tenantId: 't1',
        userId: 'u1',
        role: MembershipRole.AGENT,
        raw: '1',
        context: 'pack',
      })
      expect(res.kind).toBe('order')
      expect(res.suggestedAction).toBe('ship_print')
    })

    it('manifest context → add_to_manifest', async () => {
      const svc = makeResolve(
        {
          order: {
            findFirst: jest.fn(async () => ({
              id: 'o1',
              status: OrderStatus.READY_TO_SHIP,
              cancelled: false,
              externalNumber: '1',
              customerName: 'A',
            })),
          },
          shippingManifest: { findFirst: jest.fn() },
          shippingManifestItem: { findFirst: jest.fn() },
        },
        { resolveRawToken: jest.fn(), hashToken: (t: string) => t },
      )
      const res = await svc.resolve({
        tenantId: 't1',
        userId: 'u1',
        role: MembershipRole.AGENT,
        raw: 'TRACK-1',
        context: 'manifest',
        manifestId: 'm1',
      })
      expect(res.suggestedAction).toBe('add_to_manifest')
    })

    it('returns context → return_receive', async () => {
      const svc = makeResolve(
        {
          order: {
            findFirst: jest.fn(async () => ({
              id: 'o1',
              status: OrderStatus.RETURN_IN_TRANSIT,
              cancelled: false,
              externalNumber: '1',
              customerName: 'A',
            })),
          },
          shippingManifest: { findFirst: jest.fn() },
          shippingManifestItem: { findFirst: jest.fn() },
        },
        { resolveRawToken: jest.fn(), hashToken: (t: string) => t },
      )
      const res = await svc.resolve({
        tenantId: 't1',
        userId: 'u1',
        role: MembershipRole.AGENT,
        raw: '1',
        context: 'returns',
      })
      expect(res.suggestedAction).toBe('return_receive')
    })

    it('cancelled order → cancelled_block', async () => {
      const svc = makeResolve(
        {
          order: {
            findFirst: jest.fn(async () => ({
              id: 'o1',
              status: OrderStatus.CANCELLED,
              cancelled: true,
              externalNumber: '1',
              customerName: 'A',
            })),
          },
          shippingManifest: { findFirst: jest.fn() },
          shippingManifestItem: { findFirst: jest.fn() },
        },
        {
          lookupToken: jest.fn(async () => ({
            state: 'active' as const,
            tenantId: 't1',
            orderId: 'o1',
            status: OrderStatus.CANCELLED,
            cancelled: true,
          })),
          hashToken: (t: string) => t,
        },
      )
      const res = await svc.resolve({
        tenantId: 't1',
        userId: 'u1',
        role: MembershipRole.AGENT,
        raw: 'https://app/s/abcdefghijklmnopqrstuv',
        context: 'default',
      })
      expect(res.kind).toBe('cancelled')
      expect(res.suggestedAction).toBe('cancelled_block')
      expect(res.message).toMatch(/ANNULÉE/)
    })

    it('COURIER hors tournée → forbidden', async () => {
      const svc = makeResolve(
        {
          order: {
            findFirst: jest.fn(async () => ({
              id: 'o1',
              status: OrderStatus.OUT_FOR_DELIVERY,
              cancelled: false,
              externalNumber: '1',
              customerName: 'A',
            })),
          },
          shippingManifest: { findFirst: jest.fn() },
          shippingManifestItem: { findFirst: jest.fn(async () => null) },
        },
        {
          lookupToken: jest.fn(async () => ({
            state: 'active' as const,
            tenantId: 't1',
            orderId: 'o1',
            status: OrderStatus.OUT_FOR_DELIVERY,
            cancelled: false,
          })),
          hashToken: (t: string) => t,
        },
      )
      const res = await svc.resolve({
        tenantId: 't1',
        userId: 'courier1',
        role: MembershipRole.COURIER,
        raw: 'https://app/s/abcdefghijklmnopqrstuv',
        context: 'courier',
      })
      expect(res.kind).toBe('forbidden')
    })

    it('COURIER sur sa tournée → ok', async () => {
      const svc = makeResolve(
        {
          order: {
            findFirst: jest.fn(async () => ({
              id: 'o1',
              status: OrderStatus.OUT_FOR_DELIVERY,
              cancelled: false,
              externalNumber: '1',
              customerName: 'A',
            })),
          },
          shippingManifest: { findFirst: jest.fn() },
          shippingManifestItem: { findFirst: jest.fn(async () => ({ id: 'mi1' })) },
        },
        {
          lookupToken: jest.fn(async () => ({
            state: 'active' as const,
            tenantId: 't1',
            orderId: 'o1',
            status: OrderStatus.OUT_FOR_DELIVERY,
            cancelled: false,
          })),
          hashToken: (t: string) => t,
        },
      )
      const res = await svc.resolve({
        tenantId: 't1',
        userId: 'courier1',
        role: MembershipRole.COURIER,
        raw: 'https://app/s/abcdefghijklmnopqrstuv',
        context: 'courier',
      })
      expect(res.kind).toBe('order')
      expect(res.suggestedAction).toBe('courier_delivery')
    })
  })

  describe('manifest duplicate add', () => {
    it('addOrder throws on duplicate', async () => {
      const { ManifestShippingService } = await import('../shipping/manifest-shipping.service')
      const prisma = {
        shippingManifest: {
          findFirst: jest.fn(async () => ({
            id: 'm1',
            locked: false,
            status: 'OPEN',
            warehouseId: null,
            carrierAccountId: null,
          })),
        },
        order: {
          findFirst: jest.fn(async () => ({
            id: 'o1',
            status: OrderStatus.READY_TO_SHIP,
            cancelled: false,
            shipmentSyncedAt: new Date(),
            trackingNumber: 'AL1',
            warehouseId: null,
            carrierAccountId: null,
          })),
        },
        shippingManifestItem: {
          findUnique: jest.fn(async () => ({ id: 'dup' })),
          create: jest.fn(),
        },
      }
      const svc = new ManifestShippingService(
        prisma as never,
        { hashToken: (t: string) => t, issueForOrder: jest.fn() } as never,
        {} as never,
        labels,
        { getSettings: jest.fn(async () => ({ lotsVerifyRequiredOnPickup: false })) } as never,
        { assertNoFlaggedOrders: jest.fn(async () => undefined) } as never,
      )
      await expect(
        svc.addOrder({ tenantId: 't1', manifestId: 'm1', orderId: 'o1' }),
      ).rejects.toThrow(/Déjà/)
    })
  })

  describe('ScanTokenService hash', () => {
    const crypto = {
      encryptUtf8: (s: string) => `enc:gcm1:x:x:${Buffer.from(s).toString('base64')}`,
      decryptUtf8: (s: string) => s,
      isEncrypted: (s?: string | null) => Boolean(s?.startsWith('enc:gcm1:')),
    } as never

    it('hash is stable and not reversible plaintext', () => {
      const svc = new ScanTokenService(
        {} as never,
        {
          get: (key: string) =>
            key === 'PUBLIC_APP_URL' ? 'https://app.afterlead.io' : undefined,
        } as never,
        crypto,
      )
      const a = svc.hashToken('secret-token')
      const b = svc.hashToken('secret-token')
      expect(a).toBe(b)
      expect(a).not.toContain('secret')
      expect(svc.shortUrl('abc')).toBe('https://app.afterlead.io/s/abc')
    })

    it('refuse localhost dans le QR (fallback app publique)', () => {
      const svc = new ScanTokenService(
        {} as never,
        {
          get: () => 'http://localhost:3003',
        } as never,
        crypto,
      )
      expect(svc.shortUrl('abc')).toBe('https://app.afterlead.io/s/abc')
    })
  })
})

