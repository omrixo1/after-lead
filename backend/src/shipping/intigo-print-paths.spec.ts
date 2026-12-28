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
  shipmentLastError: string | null
  carrierAccount: { id: string; carrierKey: string } | null
  status: string
  cancelled: boolean
  labelPrintedAt: Date | null
  labelVersion: number
}

function makePrintSvc(opts?: { nid?: string | null; lastError?: string | null; labelFails?: boolean }) {
  const nid = opts?.nid === undefined ? 'NID9001' : opts.nid
  const order: OrderRow = {
    id: 'o-intigo',
    externalNumber: '#9001',
    assignedCarrierAccountId: 'acc-intigo',
    carrierAccountId: nid ? 'acc-intigo' : null,
    carrier: nid ? 'intigo' : null,
    trackingNumber: nid,
    shipmentSyncedAt: nid ? new Date() : null,
    shipmentLastError: opts?.lastError ?? null,
    carrierAccount: nid ? { id: 'acc-intigo', carrierKey: 'intigo' } : null,
    status: 'CONFIRMED',
    cancelled: false,
    labelPrintedAt: null,
    labelVersion: 1,
  }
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
      throw new Error('print must not create the Intigo parcel')
    }),
    persistCreateOutcome: jest.fn(async () => undefined),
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
  return { svc, labels, intigo, intigoActions, order, prisma }
}

describe('Intigo print paths use the signed bordereau', () => {
  it('createLabelsPrintJob requests the bordereau and does not create or render an After Lead label', async () => {
    const { svc, labels, intigo, intigoActions } = makePrintSvc()
    const job = await svc.createLabelsPrintJob('t1', ['o-intigo'])
    expect(job).toMatchObject({ kind: 'carrier_html', html: '<html>bordereau</html>', count: 1 })
    expect(intigo.createParcelsForOrders).not.toHaveBeenCalled()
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

  it('prints nothing when the order has no NID yet (create still running or failed)', async () => {
    const { svc, labels, intigo, intigoActions } = makePrintSvc({ nid: null, lastError: 'solde insuffisant' })
    await expect(svc.printLabelsPdf('t1', ['o-intigo'], 'u1')).rejects.toBeInstanceOf(BadRequestException)
    expect(intigo.createParcelsForOrders).not.toHaveBeenCalled()
    expect(intigoActions.labelHtml).not.toHaveBeenCalled()
    expect(labels.renderLabelsPdf).not.toHaveBeenCalled()
    expect(labels.renderCarrierHtmlPdf).not.toHaveBeenCalled()
    expect(svc.markPrinted).not.toHaveBeenCalled()
  })

  it('prints nothing and does not mark printed when the signed bordereau cannot be fetched', async () => {
    const { svc, labels, prisma } = makePrintSvc({ labelFails: true })
    await expect(svc.printLabelsPdf('t1', ['o-intigo'], 'u1')).rejects.toBeInstanceOf(BadRequestException)
    expect(labels.renderLabelsPdf).not.toHaveBeenCalled()
    expect(svc.markPrinted).not.toHaveBeenCalled()
    expect(prisma.order.updateMany).toHaveBeenCalled()
  })

  it('does not mark an Intigo order printed without a NID', async () => {
    const { svc, prisma } = makePrintSvc({ nid: 'AL202612281018D5AC8F' })
    ;(svc.markPrinted as jest.Mock).mockRestore()
    prisma.order.findMany = jest.fn(async () => [
      {
        id: 'o-intigo',
        externalNumber: '#9001',
        status: 'CONFIRMED',
        stageId: null,
        total: 10,
        shippingGov: 'Tunis',
        source: 'manual',
        connectionId: null,
        lines: [],
        carrier: 'none',
        carrierAccountId: null,
        trackingNumber: 'AL202612281018D5AC8F',
        shipmentSyncedAt: new Date(),
        shipmentLastError: null,
        assignedCarrierAccountId: 'acc-intigo',
        carrierAccount: null,
        cancelled: false,
        labelPrintedAt: null,
        labelVersion: 1,
      },
    ]) as never
    const marked = await svc.markPrinted('t1', ['o-intigo'], 'u1')
    expect(marked.updated).toBe(0)
  })
})
