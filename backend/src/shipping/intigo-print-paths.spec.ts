import { BadRequestException } from '@nestjs/common'

import { ShipmentService } from './shipment.service'

type OrderRow = {
  id: string
  externalNumber: string
  assignedCarrierAccountId: string | null
  carrierAccountId: string | null
  carrier: string | null
  trackingNumber: string | null
  shipmentSyncedAt: Date | null
  carrierAccount: { id: string; carrierKey: string } | null
  status: string
  cancelled: boolean
  labelPrintedAt: Date | null
  labelVersion: number
}

function makePrintSvc(opts?: { createOk?: boolean; labelFails?: boolean }) {
  const order: OrderRow = {
    id: 'o-intigo',
    externalNumber: '#9001',
    assignedCarrierAccountId: 'acc-intigo',
    carrierAccountId: null,
    carrier: null,
    trackingNumber: null,
    shipmentSyncedAt: null,
    carrierAccount: null,
    status: 'CONFIRMED',
    cancelled: false,
    labelPrintedAt: null,
    labelVersion: 1,
  }
  const createOk = opts?.createOk !== false
  const prisma = {
    order: {
      findMany: jest.fn(async () => [{ ...order }]),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    carrierAccount: {
      findMany: jest.fn(async () => [{ id: 'acc-intigo', carrierKey: 'intigo' }]),
      findFirst: jest.fn(async () => ({ id: 'acc-intigo', carrierKey: 'intigo', tenantId: 't1' })),
    },
  }
  const labels = {
    renderLabelsPdf: jest.fn(async () => {
      throw new Error('After Lead label must not be generated')
    }),
    renderCarrierHtmlPdf: jest.fn(async () => Buffer.from('%PDF-intigo')),
    mergePdfs: jest.fn(async (parts: Buffer[]) => Buffer.concat(parts)),
  }
  const intigo = {
    createParcelsForOrders: jest.fn(async () => {
      const outcomes = new Map()
      outcomes.set(order.id, createOk ? { ok: true, trackingNumber: 'NID9001' } : { ok: false, error: 'solde insuffisant' })
      return outcomes
    }),
    persistCreateOutcome: jest.fn(async () => {
      if (!createOk) return
      order.trackingNumber = 'NID9001'
      order.carrier = 'intigo'
      order.carrierAccountId = 'acc-intigo'
      order.carrierAccount = { id: 'acc-intigo', carrierKey: 'intigo' }
      order.shipmentSyncedAt = new Date()
    }),
  }
  const intigoActions = {
    labelHtml: jest.fn(async () => {
      if (opts?.labelFails) throw new Error('bordereau down')
      return { kind: 'html' as const, body: '<html>bordereau</html>' }
    }),
  }
  const orderCarriers = { ensureAssigned: jest.fn(async () => new Map()) }
  const svc = new ShipmentService(
    prisma as never,
    {} as never,
    { getSettings: jest.fn(async () => ({})), computePickupDate: () => new Date() } as never,
    { get: () => null } as never,
    labels as never,
    {} as never,
    {} as never,
    {} as never,
    { getSettings: jest.fn(async () => ({ reservationMode: 'PARCEL_ONLY' })) } as never,
    {} as never,
    intigo as never,
    intigoActions as never,
    undefined,
    undefined,
    undefined,
    undefined,
    orderCarriers as never,
  )
  jest.spyOn(svc, 'markPrinted').mockResolvedValue({ updated: 1, batch: null })
  jest.spyOn(svc, 'pickingListPdf').mockResolvedValue(Buffer.from('%PDF-pick'))
  return { svc, labels, intigo, intigoActions, order }
}

describe('Intigo print paths use the signed bordereau', () => {
  it('createLabelsPrintJob requests the bordereau and does not render an After Lead label', async () => {
    const { svc, labels, intigo, intigoActions } = makePrintSvc()
    const job = await svc.createLabelsPrintJob('t1', ['o-intigo'])
    expect(job).toMatchObject({ kind: 'carrier_html', html: '<html>bordereau</html>', count: 1 })
    expect(intigo.createParcelsForOrders).toHaveBeenCalled()
    expect(intigoActions.labelHtml).toHaveBeenCalledWith('t1', ['o-intigo'])
    expect(labels.renderLabelsPdf).not.toHaveBeenCalled()
  })

  it('printLabelsPdf (À étiqueter, drawer, bulk, labels/print) renders the Intigo bordereau', async () => {
    const { svc, labels, intigoActions } = makePrintSvc()
    const result = await svc.printLabelsPdf('t1', ['o-intigo'], 'u1')
    expect(result.kind).toBe('pdf')
    expect(intigoActions.labelHtml).toHaveBeenCalled()
    expect(labels.renderCarrierHtmlPdf).toHaveBeenCalledWith('<html>bordereau</html>')
    expect(labels.renderLabelsPdf).not.toHaveBeenCalled()
  })

  it('getMergedLabelsPdf (manifests / lots) requests the Intigo bordereau', async () => {
    const { svc, labels, intigoActions } = makePrintSvc()
    const result = await svc.getMergedLabelsPdf('t1', ['o-intigo'], 'u1')
    expect(result.pdf?.toString()).toBe('%PDF-intigo')
    expect(intigoActions.labelHtml).toHaveBeenCalled()
    expect(labels.renderLabelsPdf).not.toHaveBeenCalled()
  })

  it('mergePreparePdf (Préparation) includes the Intigo bordereau, not an After Lead label', async () => {
    const { svc, labels, intigoActions } = makePrintSvc()
    const result = await svc.mergePreparePdf('t1', ['o-intigo'], { includePickingList: true, includeLabels: true })
    expect(result.pdf).toBeTruthy()
    expect(intigoActions.labelHtml).toHaveBeenCalled()
    expect(labels.renderLabelsPdf).not.toHaveBeenCalled()
    expect(labels.mergePdfs).toHaveBeenCalled()
  })

  it('scan-batch reprint asks the client to print the Intigo bordereau', async () => {
    const { svc, labels, intigoActions } = makePrintSvc()
    const result = await svc.scanBatch('t1', { action: 'reprint', orderIds: ['o-intigo'], actorUserId: 'u1' })
    expect(result.printCarrierBordereau).toEqual(['o-intigo'])
    expect(result.printLabels).toBeUndefined()
    expect(intigoActions.labelHtml).toHaveBeenCalled()
    expect(labels.renderLabelsPdf).not.toHaveBeenCalled()
  })

  it('prints nothing and does not fall back when Intigo create fails', async () => {
    const { svc, labels, intigoActions } = makePrintSvc({ createOk: false })
    await expect(svc.printLabelsPdf('t1', ['o-intigo'], 'u1')).rejects.toBeInstanceOf(BadRequestException)
    expect(intigoActions.labelHtml).not.toHaveBeenCalled()
    expect(labels.renderLabelsPdf).not.toHaveBeenCalled()
    expect(labels.renderCarrierHtmlPdf).not.toHaveBeenCalled()
  })

  it('prints nothing when the signed bordereau cannot be fetched', async () => {
    const { svc, labels } = makePrintSvc({ labelFails: true })
    await expect(svc.createLabelsPrintJob('t1', ['o-intigo'])).rejects.toBeInstanceOf(BadRequestException)
    expect(labels.renderLabelsPdf).not.toHaveBeenCalled()
  })
})
