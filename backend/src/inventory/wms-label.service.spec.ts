import { NotFoundException } from '@nestjs/common'

import type { PrismaService } from '../prisma/prisma.service'
import { FakeHtmlPdfService, pdfPageCount } from '../shipping/html-pdf.fake-spec'
import type { HtmlPdfService } from '../shipping/html-pdf.service'
import { LegacyPdfService } from '../shipping/legacy-pdf.service'
import { WmsLabelService } from './wms-label.service'

function setup(data: { locations?: unknown[]; variants?: unknown[] }) {
  const prisma = {
    warehouseLocation: { findMany: jest.fn().mockResolvedValue(data.locations ?? []) },
    variant: { findMany: jest.fn().mockResolvedValue(data.variants ?? []) },
  }
  const html = new FakeHtmlPdfService()
  const service = new WmsLabelService(
    prisma as unknown as PrismaService,
    html as unknown as HtmlPdfService,
    new LegacyPdfService(),
  )
  return { prisma, html, service }
}

const sheetCount = (html: string, cls: string) => html.split(`class="sheet ${cls}"`).length - 1

describe('WmsLabelService (HTML → PDF)', () => {
  it('location labels: tenant-scoped query, one thermal page per location with code + QR', async () => {
    const { prisma, html, service } = setup({
      locations: [
        { code: 'A-01-01', barcode: null },
        { code: 'A-01-02', barcode: 'LOC-XYZ' },
      ],
    })
    const pdf = await service.locationLabelsPdf('t1', ['l1', 'l2'], '100x50')
    expect(await pdfPageCount(pdf)).toBe(1)
    expect(prisma.warehouseLocation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 't1', id: { in: ['l1', 'l2'] } } }),
    )
    const doc = html.htmls[0]!
    expect(doc).toContain('@page { size: 100mm 50mm; margin: 0; }')
    expect(sheetCount(doc, 'loc')).toBe(2)
    expect(doc).toContain('A-01-01')
    expect(doc).toContain('A-01-02')
    expect(doc.split('<svg').length - 1).toBe(2)
  })

  it('location labels: unknown format falls back to 50×30', async () => {
    const { html, service } = setup({ locations: [{ code: 'B-1', barcode: null }] })
    await service.locationLabelsPdf('t1', ['l1'], 'bogus' as never)
    expect(html.htmls[0]).toContain('@page { size: 50mm 30mm; margin: 0; }')
  })

  it('location labels A4: 24 per sheet', async () => {
    const locations = Array.from({ length: 30 }, (_, i) => ({ code: `C-${String(i).padStart(2, '0')}`, barcode: null }))
    const { html, service } = setup({ locations })
    await service.locationLabelsPdf('t1', ['x'], 'A4')
    const doc = html.htmls[0]!
    expect(doc).toContain('@page { size: A4; margin: 0; }')
    expect(sheetCount(doc, 'a4')).toBe(2)
    expect(doc.split('class="cell"').length - 1).toBe(30)
  })

  it('location labels: none found → 404, nothing rendered', async () => {
    const { html, service } = setup({ locations: [] })
    await expect(service.locationLabelsPdf('t1', ['l1'])).rejects.toBeInstanceOf(NotFoundException)
    expect(html.htmls).toHaveLength(0)
  })

  it('product labels: title escaped, code = barcode → SKU → id tail, Code128 per label', async () => {
    const { html, service } = setup({
      variants: [
        { id: 'v-000000000001', title: 'Rouge <XL>', barcode: '6191234567890', sku: 'SKU-R', product: { title: 'Robe' } },
        { id: 'v-000000000002', title: null, barcode: null, sku: 'SKU-B', product: { title: 'فستان' } },
        { id: 'v-0000ABCDEFGH', title: '  ', barcode: null, sku: null, product: { title: 'Sac' } },
      ],
    })
    await service.productLabelsPdf('t1', ['v1', 'v2', 'v3'], '100x150')
    const doc = html.htmls[0]!
    expect(doc).toContain('@page { size: 100mm 150mm; margin: 0; }')
    expect(sheetCount(doc, 'prod')).toBe(3)
    expect(doc).toContain('Rouge &lt;XL&gt;')
    expect(doc).not.toContain('Rouge <XL>')
    expect(doc).toContain('6191234567890')
    expect(doc).toContain('فستان')
    expect(doc).toContain('SKU-B')
    expect(doc).toContain('ABCDEFGH')
    expect(doc.split('class="barcode svg-box"').length - 1).toBe(3)
  })

  it('product labels: default 50×30', async () => {
    const { html, service } = setup({
      variants: [{ id: 'v1', title: 'T', barcode: null, sku: 'S1', product: { title: 'P' } }],
    })
    await service.productLabelsPdf('t1', ['v1'])
    expect(html.htmls[0]).toContain('@page { size: 50mm 30mm; margin: 0; }')
  })

  it('product labels: none found → 404', async () => {
    const { service } = setup({ variants: [] })
    await expect(service.productLabelsPdf('t1', ['v1'])).rejects.toBeInstanceOf(NotFoundException)
  })

  it('large batches are rendered in chunks (100 thermal labels, 10 A4 sheets per render)', async () => {
    const locations = Array.from({ length: 250 }, (_, i) => ({ code: `L-${i}`, barcode: null }))
    const thermal = setup({ locations })
    const pdf = await thermal.service.locationLabelsPdf('t1', ['x'], '50x30')
    expect(thermal.html.htmls.map((h) => sheetCount(h, 'loc'))).toEqual([100, 100, 50])
    expect(await pdfPageCount(pdf)).toBe(3)

    const a4 = setup({ locations: [...locations, ...locations.slice(0, 50)] })
    await a4.service.locationLabelsPdf('t1', ['x'], 'A4')
    expect(a4.html.htmls.map((h) => sheetCount(h, 'a4'))).toEqual([10, 3])
  })
})
