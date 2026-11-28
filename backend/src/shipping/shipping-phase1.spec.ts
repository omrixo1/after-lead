import { BadRequestException } from '@nestjs/common'
import { LabelFormat, OrderStatus } from '@prisma/client'

import { apiMessage } from '../common/api-text'
import { InternalDeliveryAdapter } from './carrier/adapters/internal-delivery.adapter'
import { CarrierRegistry } from './carrier/carrier-registry'
import { fakeLabelPdfService, pdfPageCount, sampleLabelsPayload } from './html-pdf.fake-spec'
import { ManifestShippingService } from './manifest-shipping.service'
import { ShipmentService } from './shipment.service'
import { ShippingSettingsService } from './shipping-settings.service'

describe('Shipping Phase 1', () => {
  const { labels, html: renderedHtml } = fakeLabelPdfService()

  describe('cutoff', () => {
    const settings = new ShippingSettingsService({} as never)

    it('avant cutoff → pickup aujourd’hui', () => {
      const now = new Date(2026, 9, 16, 10, 0, 0)
      const pickup = settings.computePickupDate('16:00', now)
      expect(pickup.getFullYear()).toBe(2026)
      expect(pickup.getMonth()).toBe(9)
      expect(pickup.getDate()).toBe(16)
    })

    it('après cutoff → pickup lendemain', () => {
      const now = new Date(2026, 9, 16, 17, 30, 0)
      const pickup = settings.computePickupDate('16:00', now)
      expect(pickup.getFullYear()).toBe(2026)
      expect(pickup.getMonth()).toBe(9)
      expect(pickup.getDate()).toBe(17)
    })
  })

  describe('Livraison interne end-to-end', () => {
    it('createShipment génère le tracking ; le bordereau est rendu à l’impression', async () => {
      const adapter = new InternalDeliveryAdapter()
      const result = await adapter.createShipment(
        {
          id: 'ord1',
          externalNumber: '1001',
          customerName: 'Ali Ben',
          customerPhone: '98 123 456',
          shippingAddress: '12 rue Habib',
          shippingCity: 'Tunis',
          shippingGov: 'Tunis',
          shippingNotes: 'Sonner 2 fois',
          total: 147,
          currency: 'TND',
          isCod: true,
          shippingFee: 7,
          lines: [{ title: 'Produit A', quantity: 2, sku: 'SKU-A' }],
          warehouse: null,
        },
        {
          account: { id: 'acc1', carrierKey: 'internal', name: 'Interne', credentials: {} },
          sender: {
            name: 'Ma Boutique',
            phone: '71 000 000',
            address: 'Entrepôt 1',
            city: 'Tunis',
            gov: 'Tunis',
          },
          labelFormat: 'A6_THERMAL',
          pickupDate: new Date('2026-10-16'),
        },
      )
      expect(result.trackingNumber).toMatch(/^AL/)
      expect(result.carrierRef).toBe(`INT-${result.trackingNumber}`)
      // No PDF stored with the shipment: labels come from the shared template at print time.
      expect(result.label).toBeUndefined()
    })

    it('mapRawStatus normalise', () => {
      const adapter = new InternalDeliveryAdapter()
      expect(adapter.mapRawStatus('livré')).toBe(OrderStatus.DELIVERED)
      expect(adapter.mapRawStatus('OUT_FOR_DELIVERY')).toBe(OrderStatus.OUT_FOR_DELIVERY)
    })
  })

  describe('label merge', () => {
    it('merge plusieurs PDF de bordereaux (template partagé)', async () => {
      const a = await labels.renderLabelsPdf(sampleLabelsPayload({ trackingNumber: 'ALA1' }))
      const b = await labels.renderLabelsPdf(sampleLabelsPayload({ trackingNumber: 'ALB2' }))
      expect(renderedHtml.htmls.at(-2)).toContain('<div class="bc-code" dir="ltr">ALA1</div>')
      expect(renderedHtml.htmls.at(-1)).toContain('<div class="bc-code" dir="ltr">ALB2</div>')
      const merged = await labels.mergePdfs([a, b])
      expect(merged.subarray(0, 4).toString()).toBe('%PDF')
      expect(await pdfPageCount(merged)).toBe(2)
    })

    it('bordereau serveur en arabe : RTL + gouvernorat arabe', async () => {
      await labels.renderLabelsPdf(
        sampleLabelsPayload({ trackingNumber: 'ALAR1' }, { documentLocale: 'ar' }),
      )
      const doc = renderedHtml.htmls.at(-1)!
      expect(doc).toContain('<html lang="ar" dir="rtl">')
      expect(doc).toContain('<div class="bc-code" dir="ltr">ALAR1</div>')
      expect(doc).toContain('المبلغ المطلوب')
      expect(doc).toContain('باجة')
    })

    it('large batch: 50 labels per Chromium render, merged in order', async () => {
      const one = sampleLabelsPayload({ trackingNumber: 'ALX' })
      const row = one.labels[0]!
      const batch = {
        ...one,
        labels: Array.from({ length: 120 }, (_, i) => ({ ...row, orderId: `o${i}`, trackingNumber: `ALX${i}` })),
      }
      const before = renderedHtml.htmls.length
      const pdf = await labels.renderLabelsPdf(batch)
      const renders = renderedHtml.htmls.slice(before)
      expect(renders.map((h) => h.split('<article class="label">').length - 1)).toEqual([50, 50, 20])
      expect(renders[0]).toContain('dir="ltr">ALX0<')
      expect(renders[2]).toContain('dir="ltr">ALX119<')
      expect(await pdfPageCount(pdf)).toBe(3)
    })
  })

  describe('bulk sync partial failure', () => {
    it('50 commandes avec échecs partiels', async () => {
      const orderIds = Array.from({ length: 50 }, (_, i) => `o${i}`)
      const failSet = new Set(['o3', 'o17', 'o42'])
      const prisma = {
        order: {
          findFirst: jest.fn(async ({ where }: { where: { id: string } }) => {
            if (failSet.has(where.id)) {
              return {
                id: where.id,
                tenantId: 't1',
                status: OrderStatus.PENDING,
                cancelled: false,
                warehouseId: null,
                shipmentSyncedAt: null,
                trackingNumber: null,
                externalNumber: where.id,
                customerName: 'X',
                customerPhone: '1',
                shippingAddress: 'a',
                shippingCity: 'c',
                shippingGov: null,
                shippingNotes: null,
                total: 10,
                currency: 'TND',
                isCod: true,
                shippingFee: 0,
                lines: [],
                warehouse: null,
              }
            }
            return {
              id: where.id,
              tenantId: 't1',
              status: OrderStatus.READY_TO_SHIP,
              cancelled: false,
              warehouseId: null,
              shipmentSyncedAt: null,
              trackingNumber: null,
              externalNumber: where.id,
              customerName: 'Client',
              customerPhone: '98 000 000',
              shippingAddress: 'Adr',
              shippingCity: 'Tunis',
              shippingGov: 'Tunis',
              shippingNotes: null,
              total: 50,
              currency: 'TND',
              isCod: true,
              shippingFee: 0,
              lines: [{ title: 'P', quantity: 1 }],
              warehouse: null,
            }
          }),
          update: jest.fn(async () => ({})),
        },
        carrierAccount: {},
        tenantShippingSettings: {},
        shippingManifestItem: { findFirst: jest.fn() },
      }

      const accounts = {
        resolveForOrder: jest.fn(async () => ({
          id: 'acc',
          carrierKey: 'internal',
          name: 'Interne',
          credentialsEnc: '',
        })),
        decryptCredentials: () => ({}),
        ensureInternalDefault: jest.fn(),
      }
      const settingsSvc = {
        getSettings: jest.fn(async () => ({
          dailyCutoffTime: '16:00',
          labelFormat: LabelFormat.A6_THERMAL,
          defaultCarrierAccountId: null,
          senderName: 'Shop',
          senderPhone: '',
          senderAddress: '',
          senderCity: '',
          senderGov: '',
        })),
        computePickupDate: (hm: string, now?: Date) =>
          new ShippingSettingsService({} as never).computePickupDate(hm, now),
      }
      const prevFlag = process.env.FEATURE_INTERNAL_DELIVERY
      process.env.FEATURE_INTERNAL_DELIVERY = 'true'
      const internal = new InternalDeliveryAdapter()
      const registry = new CarrierRegistry(internal)
      registry.onModuleInit()
      process.env.FEATURE_INTERNAL_DELIVERY = prevFlag

      const scanTokens = {
        ensureForPrint: jest.fn(async (_t: string, orderId: string) => ({
          token: `tok${orderId}`,
          url: `https://app.test/s/tok${orderId}`,
          orderId,
          tokenPrefix: 'tok',
        })),
        revokeAllForOrder: jest.fn(async () => 0),
        issueForOrder: jest.fn(async (_t: string, orderId: string) => ({
          token: 'tok',
          url: `https://app.test/s/tok${orderId}`,
          orderId,
          tokenPrefix: 'tok',
        })),
      }
      const transitions = { transition: jest.fn(async () => ({ appliedStatus: OrderStatus.READY_TO_SHIP })) }
      const company = {
        resolveSender: jest.fn(async () => ({
          name: 'Shop',
          phone: '98',
          address: 'Adr',
          city: 'Tunis',
          gov: 'Tunis',
          mf: '1234567/A/M/000',
          vatRate: 19,
          logo: null,
        })),
        assertSenderReady: jest.fn(),
        get: jest.fn(async () => ({ tradeName: 'Shop', vatRate: 19 })),
      }
      const svc = new ShipmentService(prisma as never,
        accounts as never,
        settingsSvc as never,
        registry,
        labels,
        scanTokens as never,
        transitions as never,
        company as never,
      {} as never,
        { applyEstimateFromTariff: jest.fn(async () => undefined) } as never,
      )
      const result = await svc.syncBulk('t1', orderIds)
      expect(result.total).toBe(50)
      expect(result.failed).toHaveLength(3)
      expect(result.ok).toHaveLength(47)
      expect(result.failed.map((f) => f.orderId).sort()).toEqual(['o17', 'o3', 'o42'])
    }, 60_000)
  })

  describe('cancel before pickup', () => {
    it('refuse si déjà sur manifeste verrouillé', async () => {
      const prisma = {
        order: {
          findFirst: jest.fn(async () => ({
            id: 'o1',
            status: OrderStatus.READY_TO_SHIP,
            trackingNumber: 'AL123',
            shipmentSyncedAt: new Date(),
            carrierAccount: {
              id: 'a',
              carrierKey: 'internal',
              name: 'I',
              credentialsEnc: '',
            },
          })),
          update: jest.fn(),
        },
        shippingManifestItem: {
          findFirst: jest.fn(async () => ({ id: 'mi1' })),
        },
      }
      const svc = new ShipmentService(
        prisma as never,
        { decryptCredentials: () => ({}) } as never,
        {} as never,
        { require: () => ({ cancelShipment: jest.fn() }) } as never,
        labels,
        { issueForOrder: jest.fn(), ensureForPrint: jest.fn(), revokeAllForOrder: jest.fn(async () => 0) } as never,
        { transition: jest.fn() } as never,
        {
          resolveSender: jest.fn(),
          assertSenderReady: jest.fn(),
          get: jest.fn(async () => ({ tradeName: 'Shop', vatRate: 19 })),
        } as never,
        {} as never,
        { applyEstimateFromTariff: jest.fn(async () => undefined) } as never,
      )
      await expect(svc.cancelShipment('t1', 'o1')).rejects.toThrow(/manifeste validé/)
    })

    it('annule tracking si READY_TO_SHIP sync', async () => {
      const update = jest.fn(async () => ({}))
      const cancelShipment = jest.fn(async () => undefined)
      const transition = jest.fn(async () => ({ appliedStatus: OrderStatus.CONFIRMED }))
      const prisma = {
        order: {
          findFirst: jest.fn(async () => ({
            id: 'o1',
            status: OrderStatus.READY_TO_SHIP,
            trackingNumber: 'AL123',
            shipmentSyncedAt: new Date(),
            carrierAccount: {
              id: 'a',
              carrierKey: 'internal',
              name: 'I',
              credentialsEnc: '',
            },
          })),
          update,
        },
        shippingManifestItem: { findFirst: jest.fn(async () => null) },
      }
      const svc = (new ShipmentService(
        prisma as never,
        { decryptCredentials: () => ({}) } as never,
        {} as never,
        { require: () => ({ cancelShipment }) } as never,
        labels,
        { issueForOrder: jest.fn(), ensureForPrint: jest.fn(), revokeAllForOrder: jest.fn(async () => 0) } as never,
        { transition } as never,
        { resolveSender: jest.fn(), assertSenderReady: jest.fn(), get: jest.fn(async () => ({ tradeName: "Shop", vatRate: 19 })) } as never,
        {} as never,
        { applyEstimateFromTariff: jest.fn(async () => undefined) } as never,
      ))
      await svc.cancelShipment('t1', 'o1', { actorUserId: 'u1' })
      expect(cancelShipment).toHaveBeenCalled()
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ trackingNumber: null, shipmentSyncedAt: null }),
        }),
      )
      expect(transition).toHaveBeenCalledWith(
        'o1',
        OrderStatus.CONFIRMED,
        expect.objectContaining({ reason: 'Annuler l’envoi' }),
      )
    })
  })

  describe('sendToPreparation', () => {
    function makePrepareSvc(opts?: { failIds?: Set<string> }) {
      const failIds = opts?.failIds ?? new Set<string>()
      const transition = jest.fn(async (_id: string, to: OrderStatus) => ({
        appliedStatus: to,
      }))
      const prisma = {
        order: {
          findFirst: jest.fn(async ({ where }: { where: { id: string } }) => {
            if (failIds.has(where.id)) {
              return {
                id: where.id,
                tenantId: 't1',
                status: OrderStatus.PENDING,
                cancelled: false,
                externalNumber: where.id,
                warehouseId: null,
                shipmentSyncedAt: null,
                trackingNumber: null,
                customerName: 'X',
                customerPhone: '1',
                shippingAddress: 'a',
                shippingCity: 'c',
                shippingGov: null,
                shippingNotes: null,
                total: 10,
                currency: 'TND',
                isCod: true,
                shippingFee: 0,
                lines: [],
                warehouse: null,
              }
            }
            return {
              id: where.id,
              tenantId: 't1',
              status: OrderStatus.CONFIRMED,
              cancelled: false,
              externalNumber: `#${where.id}`,
              warehouseId: null,
              shipmentSyncedAt: null,
              trackingNumber: null,
              customerName: 'Client',
              customerPhone: '98 000 000',
              shippingAddress: 'Adr',
              shippingCity: 'Tunis',
              shippingGov: 'Tunis',
              shippingNotes: null,
              total: 50,
              currency: 'TND',
              isCod: true,
              shippingFee: 0,
              lines: [{ title: 'P', quantity: 1 }],
              warehouse: null,
            }
          }),
          update: jest.fn(async () => ({})),
          updateMany: jest.fn(async () => ({ count: 1 })),
          // Prepare loads the batch at once; same rows as findFirst (tests may swap findFirst).
          findMany: jest.fn(
            async ({ where }: { where: { id: { in: string[] } } }): Promise<unknown[]> =>
              Promise.all(
                where.id.in.map((id): Promise<unknown> => prisma.order.findFirst({ where: { id } })),
              ),
          ),
        },
        shippingManifestItem: { findFirst: jest.fn() },
      }
      const accounts = {
        resolveForOrder: jest.fn(async () => ({
          id: 'acc',
          carrierKey: 'internal',
          name: 'Interne',
          credentialsEnc: '',
        })),
        decryptCredentials: () => ({}),
      }
      const settingsSvc = {
        getSettings: jest.fn(async () => ({
          dailyCutoffTime: '16:00',
          labelFormat: LabelFormat.A6_THERMAL,
          defaultCarrierAccountId: null,
          senderName: 'Shop',
          senderPhone: '',
          senderAddress: '',
          senderCity: '',
          senderGov: '',
        })),
        computePickupDate: (hm: string, now?: Date) =>
          new ShippingSettingsService({} as never).computePickupDate(hm, now),
      }
      const prevFlag = process.env.FEATURE_INTERNAL_DELIVERY
      process.env.FEATURE_INTERNAL_DELIVERY = 'true'
      const internal = new InternalDeliveryAdapter()
      const registry = new CarrierRegistry(internal)
      registry.onModuleInit()
      process.env.FEATURE_INTERNAL_DELIVERY = prevFlag
      const scanTokens = {
        ensureForPrint: jest.fn(async (_t: string, orderId: string) => ({
          token: `tok${orderId}`,
          url: `https://app.test/s/tok${orderId}`,
          orderId,
          tokenPrefix: 'tok',
        })),
        revokeAllForOrder: jest.fn(async () => 0),
        issueForOrder: jest.fn(async (_t: string, orderId: string) => ({
          token: 'tok',
          url: `https://app.test/s/tok${orderId}`,
          orderId,
          tokenPrefix: 'tok',
        })),
      }
      const company = {
        resolveSender: jest.fn(async () => ({
          name: 'Shop',
          phone: '98',
          address: 'Adr',
          city: 'Tunis',
          gov: 'Tunis',
          mf: '1234567/A/M/000',
          vatRate: 19,
          logo: null,
        })),
        assertSenderReady: jest.fn(),
        get: jest.fn(async () => ({
          tradeName: 'Shop',
          vatRate: 19,
          senderReady: true,
          missingSenderFields: [] as string[],
          missingSenderFieldKeys: [],
        })),
      }
      ;(prisma as { warehouse?: unknown }).warehouse = {
        count: jest.fn(async () => 1),
        findFirst: jest.fn(async () => ({ id: 'wh1' })),
      }
      ;(prisma as { carrierAccount?: unknown }).carrierAccount = {
        findFirst: jest.fn(async () => ({ id: 'acc', active: true, name: 'Interne' })),
        findUnique: jest.fn(async () => null),
      }
      const svc = new ShipmentService(prisma as never,
        accounts as never,
        settingsSvc as never,
        registry,
        labels,
        scanTokens as never,
        { transition } as never,
        company as never,
        { getSettings: jest.fn(async () => ({ stockSourceMode: 'LOCAL', allowConfirmUnmapped: false })) } as never,
        { applyEstimateFromTariff: jest.fn(async () => undefined) } as never,
      )
      return { svc, transition, prisma, accounts }
    }

    it('carrierAccountId « none » explicite → After Lead, jamais le transporteur par défaut', async () => {
      const { svc, accounts } = makePrepareSvc()
      const res = await svc.sendToPreparation('t1', ['o1'], {
        actorUserId: 'u1',
        carrierAccountId: 'none',
      })
      expect(accounts.resolveForOrder).not.toHaveBeenCalled()
      expect(res.ok).toHaveLength(1)
      expect(res.ok[0]!.carrier).toBe('none')
    })

    it('Transmettre à l’entrepôt → PACKING when WMS off ; partial failures stay out of ok', async () => {
      const { svc, transition } = makePrepareSvc({
        failIds: new Set(['bad1']),
      })
      const res = await svc.sendToPreparation('t1', ['ok1', 'bad1', 'ok2'], {
        actorUserId: 'u1',
      })
      expect(res.targetStatus).toBe('PACKING')
      expect(res.ok).toHaveLength(2)
      expect(res.failed).toHaveLength(1)
      expect(res.failed[0]!.orderId).toBe('bad1')
      expect(transition).toHaveBeenCalledWith(
        'ok1',
        OrderStatus.PACKING,
        expect.objectContaining({ reason: 'Transmettre à l’entrepôt' }),
      )
      expect(transition).toHaveBeenCalledWith(
        'ok2',
        OrderStatus.PACKING,
        expect.any(Object),
      )
      expect(transition).not.toHaveBeenCalledWith(
        expect.anything(),
        OrderStatus.READY_TO_SHIP,
        expect.anything(),
      )
    })

    it('warehouseId → déplacement via StockService.changeOrderWarehouse avant la sync ; échec = reste hors préparation', async () => {
      const { svc, transition } = makePrepareSvc()
      const changeOrderWarehouse = jest.fn(async ({ orderId }: { orderId: string }) => {
        if (orderId === 'noStock') throw new BadRequestException(apiMessage('inventory.orderChangedRetry'))
        return { ok: true, warehouseId: 'wh2' }
      })
      ;(svc as unknown as { stock: Record<string, unknown> }).stock.changeOrderWarehouse = changeOrderWarehouse
      const res = await svc.sendToPreparation('t1', ['o1', 'noStock'], {
        actorUserId: 'u1',
        warehouseId: 'wh2',
      })
      expect(changeOrderWarehouse).toHaveBeenCalledTimes(2)
      expect(changeOrderWarehouse).toHaveBeenCalledWith(
        expect.objectContaining({ tenantId: 't1', orderId: 'o1', warehouseId: 'wh2', actorUserId: 'u1' }),
      )
      expect(res.ok.map((o) => o.orderId)).toEqual(['o1'])
      expect(res.failed).toEqual([
        expect.objectContaining({ orderId: 'noStock', reason: expect.stringMatching(/\S/) }),
      ])
      expect(transition).not.toHaveBeenCalledWith('noStock', expect.anything(), expect.anything())
    })

    function withDefaultWarehouse(
      svc: unknown,
      prisma: Record<string, unknown>,
      movements: Array<{ orderId: string; type: string; warehouseId: string }> = [],
    ) {
      const stock = (svc as { stock: Record<string, unknown> }).stock
      stock.getSettings = jest.fn(async () => ({
        stockSourceMode: 'LOCAL',
        allowConfirmUnmapped: false,
        defaultWarehouse: { id: 'whDefault', name: 'Entrepôt principal' },
      }))
      prisma.inventoryMovement = { findMany: jest.fn(async () => movements) }
      return stock
    }

    it('« Entrepôt assigné » : une commande sans entrepôt ni réserve va dans l’entrepôt par défaut', async () => {
      const { svc, transition, prisma } = makePrepareSvc()
      const stock = withDefaultWarehouse(svc, prisma as never)
      const changeOrderWarehouse = jest.fn(async () => ({ ok: true, warehouseId: 'whDefault' }))
      stock.changeOrderWarehouse = changeOrderWarehouse

      const res = await svc.sendToPreparation('t1', ['o1'], { actorUserId: 'u1' })

      expect(prisma.order.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            warehouseId: null,
            fulfillmentAccountId: null,
            status: { in: [OrderStatus.CONFIRMED, OrderStatus.AWAITING_STOCK] },
          }),
        }),
      )
      expect(changeOrderWarehouse).toHaveBeenCalledWith(
        expect.objectContaining({ tenantId: 't1', orderId: 'o1', warehouseId: 'whDefault', actorUserId: 'u1' }),
      )
      expect(res.ok.map((o) => o.orderId)).toEqual(['o1'])
      expect(transition).toHaveBeenCalledWith('o1', OrderStatus.PACKING, expect.any(Object))
    })

    it('« Entrepôt assigné » : stock déjà réservé → la commande prend l’entrepôt de sa réserve, sans mouvement', async () => {
      const { svc, transition, prisma } = makePrepareSvc()
      const stock = withDefaultWarehouse(svc, prisma as never, [
        { orderId: 'o1', type: 'RESERVE', warehouseId: 'whReserved' },
      ])
      const changeOrderWarehouse = jest.fn()
      stock.changeOrderWarehouse = changeOrderWarehouse

      const res = await svc.sendToPreparation('t1', ['o1'], { actorUserId: 'u1' })

      expect(prisma.order.updateMany).toHaveBeenCalledWith({
        where: { id: 'o1', tenantId: 't1', warehouseId: null },
        data: { warehouseId: 'whReserved' },
      })
      expect(changeOrderWarehouse).not.toHaveBeenCalled()
      expect(res.ok.map((o) => o.orderId)).toEqual(['o1'])
      expect(transition).toHaveBeenCalledWith('o1', OrderStatus.PACKING, expect.any(Object))
    })

    it('« Entrepôt assigné » : échec d’assignation = la commande reste hors préparation', async () => {
      const { svc, transition, prisma } = makePrepareSvc()
      const stock = withDefaultWarehouse(svc, prisma as never, [
        { orderId: 'o1', type: 'RESERVE', warehouseId: 'whOld' },
        { orderId: 'o1', type: 'RELEASE', warehouseId: 'whOld' },
      ])
      stock.changeOrderWarehouse = jest.fn(async () => {
        throw new BadRequestException(apiMessage('inventory.orderChangedRetry'))
      })

      const res = await svc.sendToPreparation('t1', ['o1'], { actorUserId: 'u1' })

      expect(res.ok).toHaveLength(0)
      expect(res.failed).toEqual([expect.objectContaining({ orderId: 'o1', reason: expect.stringMatching(/\S/) })])
      expect(transition).not.toHaveBeenCalledWith('o1', expect.anything(), expect.anything())
    })

    it('Attente stock → PACKING when WMS off (reserve via transition)', async () => {
      const { svc, transition, prisma } = makePrepareSvc()
      prisma.order.findFirst = jest.fn(async ({ where }: { where: { id: string } }) => ({
        id: where.id,
        tenantId: 't1',
        status: OrderStatus.AWAITING_STOCK as OrderStatus,
        cancelled: false,
        externalNumber: `#${where.id}`,
        warehouseId: null,
        shipmentSyncedAt: null,
        trackingNumber: null,
        customerName: 'Client',
        customerPhone: '98 000 000',
        shippingAddress: 'Adr',
        shippingCity: 'Tunis',
        shippingGov: 'Tunis',
        shippingNotes: null,
        total: 50,
        currency: 'TND',
        isCod: true,
        shippingFee: 0,
        lines: [{ title: 'P', quantity: 1 }],
        warehouse: null,
      })) as typeof prisma.order.findFirst
      const res = await svc.sendToPreparation('t1', ['o-await'], { actorUserId: 'u1' })
      expect(res.ok).toHaveLength(1)
      expect(transition).toHaveBeenCalledWith(
        'o-await',
        OrderStatus.PACKING,
        expect.objectContaining({ source: 'shipping' }),
      )
    })

    it('Transmettre → PACKING when WMS off (never READY_TO_SHIP direct)', async () => {
      const { svc, transition } = makePrepareSvc()
      const res = await svc.sendToPreparation('t1', ['o1'], { actorUserId: 'u1' })
      expect(res.targetStatus).toBe('PACKING')
      expect(res.ok).toHaveLength(1)
      expect(transition).toHaveBeenCalledWith(
        'o1',
        OrderStatus.PACKING,
        expect.any(Object),
      )
      expect(transition).not.toHaveBeenCalledWith(
        'o1',
        OrderStatus.READY_TO_SHIP,
        expect.anything(),
      )
    })

    it('WMS on → stay CONFIRMED + releasedToWarehouseAt', async () => {
      const { svc, transition, prisma } = makePrepareSvc()
      const stock = (svc as unknown as { stock: Record<string, unknown> }).stock
      stock.getSettings = jest.fn(async () => ({
        stockSourceMode: 'LOCAL',
        allowConfirmUnmapped: false,
        reservationMode: 'SHELF',
        wmsEnabled: true,
        wmsWavePicking: true,
      }))
      const res = await svc.sendToPreparation('t1', ['o1'], { actorUserId: 'u1' })
      expect(res.targetStatus).toBe('CONFIRMED')
      expect(res.ok).toHaveLength(1)
      expect(transition).not.toHaveBeenCalled()
      expect(prisma.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'o1' },
          data: expect.objectContaining({
            shipmentLastError: null,
            releasedToWarehouseAt: expect.any(Date),
          }),
        }),
      )
    })

    it('WMS off + wave picking explicitly on → stay CONFIRMED (the wave picks, then packs)', async () => {
      const { svc, transition, prisma } = makePrepareSvc()
      const stock = (svc as unknown as { stock: Record<string, unknown> }).stock
      stock.getSettings = jest.fn(async () => ({
        stockSourceMode: 'LOCAL',
        allowConfirmUnmapped: false,
        reservationMode: 'SHELF',
        wmsEnabled: false,
        wmsWavePicking: true,
      }))
      const res = await svc.sendToPreparation('t1', ['o1'], { actorUserId: 'u1' })
      expect(res.targetStatus).toBe('CONFIRMED')
      expect(transition).not.toHaveBeenCalled()
      expect(prisma.order.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'o1' },
          data: expect.objectContaining({ releasedToWarehouseAt: expect.any(Date) }),
        }),
      )
    })

    it('PDF fusionné : picking puis labels', async () => {
      const picking = await labels.renderPickingListPdf({
        type: 'picking',
        warehouseName: 'WH',
        warehouseCount: 1,
        documentLocale: 'fr',
        generatedAt: new Date().toISOString(),
        aggregated: [{ title: 'P', sku: null, qty: 2, locationCode: 'A-01-02', fifoHint: 'FIFO 01/11/26' }],
        orders: [
          {
            ref: '1',
            customer: 'A',
            warehouseName: 'WH',
            lines: [{ title: 'P', qty: 2, locationCode: 'A-01-02' }],
            qrSvg: null,
          },
        ],
        sections: [],
      })
      expect(renderedHtml.htmls.at(-1)).toContain('2× P @ A-01-02 — FIFO 01/11/26')
      // French documents carry no invisible bidi controls (isolation is CSS-only, and only where Arabic is mixed in).
      expect(renderedHtml.htmls.at(-1)).not.toMatch(/[\u2066\u2069]/)
      const label = await labels.renderLabelsPdf(sampleLabelsPayload({ trackingNumber: 'AL1' }))
      const merged = await labels.mergePdfs([picking, label])
      expect(merged.subarray(0, 4).toString()).toBe('%PDF')
      expect(await pdfPageCount(merged)).toBe(2)
    })

    it('cancel depuis PACKING → CONFIRMED', async () => {
      const transition = jest.fn(async () => ({ appliedStatus: OrderStatus.CONFIRMED }))
      const cancelShipment = jest.fn(async () => undefined)
      const prisma = {
        order: {
          findFirst: jest.fn(async () => ({
            id: 'o1',
            status: OrderStatus.PACKING,
            trackingNumber: 'AL9',
            shipmentSyncedAt: new Date(),
            carrierAccount: {
              id: 'a',
              carrierKey: 'internal',
              name: 'I',
              credentialsEnc: '',
            },
          })),
          update: jest.fn(async () => ({})),
        },
        shippingManifestItem: { findFirst: jest.fn(async () => null) },
      }
      const svc = (new ShipmentService(
        prisma as never,
        { decryptCredentials: () => ({}) } as never,
        {} as never,
        { require: () => ({ cancelShipment }) } as never,
        labels,
        { issueForOrder: jest.fn(), ensureForPrint: jest.fn(), revokeAllForOrder: jest.fn(async () => 0) } as never,
        { transition } as never,
        { resolveSender: jest.fn(), assertSenderReady: jest.fn(), get: jest.fn(async () => ({ tradeName: "Shop", vatRate: 19 })) } as never,
        {} as never,
        { applyEstimateFromTariff: jest.fn(async () => undefined) } as never,
      ))
      await svc.cancelShipment('t1', 'o1', { actorUserId: 'u1' })
      expect(cancelShipment).toHaveBeenCalled()
      expect(transition).toHaveBeenCalledWith(
        'o1',
        OrderStatus.CONFIRMED,
        expect.any(Object),
      )
    })
  })

  describe('manifest → SHIPPED', () => {
    it('validatePickup appelle OrderTransitionService pour chaque item', async () => {
      const transition = jest.fn(async () => ({
        appliedStatus: OrderStatus.SHIPPED,
      }))
      const prisma = {
        shippingManifest: {
          findFirst: jest.fn(async () => ({
            id: 'm1',
            code: 'M-1',
            locked: false,
            status: 'OPEN',
            warehouse: null,
            carrierAccount: { name: 'Interne', carrierKey: 'internal' },
            pickupDate: null,
            items: [
              {
                orderId: 'o1',
                order: {
                  id: 'o1',
                  status: OrderStatus.READY_TO_SHIP,
                  externalNumber: '1',
                  customerName: 'A',
                  customerPhone: '1',
                  total: 10,
                  currency: 'TND',
                  isCod: true,
                  shippingGov: 'Tunis',
                  shippingCity: 'Tunis',
                  trackingNumber: 'AL1',
                },
              },
              {
                orderId: 'o2',
                order: {
                  id: 'o2',
                  status: OrderStatus.READY_TO_SHIP,
                  externalNumber: '2',
                  customerName: 'B',
                  customerPhone: '2',
                  total: 20,
                  currency: 'TND',
                  isCod: false,
                  shippingGov: 'Sfax',
                  shippingCity: 'Sfax',
                  trackingNumber: 'AL2',
                },
              },
            ],
          })),
          update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
            id: 'm1',
            ...data,
          })),
          count: jest.fn(async () => 0),
        },
        shippingManifestItem: {},
        shipmentLot: {
          findMany: jest.fn(async () => []),
          updateMany: jest.fn(async () => ({ count: 0 })),
        },
      }
      const svc = new ManifestShippingService(
        prisma as never,
        { hashToken: (t: string) => t } as never,
        { transition } as never,
        labels,
        { getSettings: jest.fn(async () => ({ lotsVerifyRequiredOnPickup: false })) } as never,
        { assertNoFlaggedOrders: jest.fn(async () => undefined) } as never,
      )
      const res = await svc.validatePickup('t1', 'm1', 'user1')
      expect(res.validated).toBe(true)
      expect(transition).toHaveBeenCalledTimes(2)
      expect(transition).toHaveBeenCalledWith(
        'o1',
        OrderStatus.SHIPPED,
        expect.objectContaining({ tenantId: 't1', source: 'shipping' }),
      )
      expect(prisma.shippingManifest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ locked: true }),
        }),
      )
    })
  })
})
