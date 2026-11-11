import { Injectable, NotFoundException } from '@nestjs/common'
import {
  buildLocationLabelsHtml,
  buildProductLabelsHtml,
  type LocationLabelFormat,
  type ProductLabelFormat,
} from '@afterlead/shared'

import { PrismaService } from '../prisma/prisma.service'
import { barcodeSvg } from '../shipping/barcode-svg'
import { HtmlPdfService } from '../shipping/html-pdf.service'

export type { LocationLabelFormat } from '@afterlead/shared'

/** One QR or Code128 per page: lighter than shipping labels. A4 chunks are whole sheets (24 per sheet). */
const THERMAL_LABELS_PER_RENDER = 100
const A4_LOCATIONS_PER_RENDER = 24 * 10

/** Étiquettes WMS : emplacements (thermique + A4) et produits — templates HTML partagés rendus par Chromium. */
@Injectable()
export class WmsLabelService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly htmlPdf: HtmlPdfService,
  ) {}

  async locationLabelsPdf(
    tenantId: string,
    locationIds: string[],
    format: LocationLabelFormat = '50x30',
  ): Promise<Buffer> {
    const locs = await this.prisma.warehouseLocation.findMany({
      where: { tenantId, id: { in: locationIds } },
      orderBy: { code: 'asc' },
      select: { code: true, barcode: true },
    })
    if (!locs.length) throw new NotFoundException('Aucun emplacement')
    const labels = await Promise.all(
      locs.map(async (loc) => {
        const payload = loc.barcode || loc.code
        return { code: loc.code, payload, qrSvg: await barcodeSvg('qrcode', payload) }
      }),
    )
    return this.htmlPdf.htmlToPdfChunked(
      labels,
      format === 'A4' ? A4_LOCATIONS_PER_RENDER : THERMAL_LABELS_PER_RENDER,
      (chunk) => buildLocationLabelsHtml({ format, labels: chunk }),
      { marginMm: 0 },
    )
  }

  async productLabelsPdf(
    tenantId: string,
    variantIds: string[],
    format: ProductLabelFormat = '50x30',
  ): Promise<Buffer> {
    const variants = await this.prisma.variant.findMany({
      where: { tenantId, id: { in: variantIds } },
      include: { product: { select: { title: true } } },
    })
    if (!variants.length) throw new NotFoundException('Aucune variante')
    const large = format === '100x150'
    const labels = await Promise.all(
      variants.map(async (v) => {
        const code = v.barcode || v.sku || v.id.slice(-8)
        return {
          title: v.title?.trim() || v.product.title,
          code,
          barcodeSvg: await barcodeSvg('code128', code, large ? { scale: 3, height: 12 } : { scale: 2, height: 8 }),
        }
      }),
    )
    return this.htmlPdf.htmlToPdfChunked(
      labels,
      THERMAL_LABELS_PER_RENDER,
      (chunk) => buildProductLabelsHtml({ format: large ? '100x150' : '50x30', labels: chunk }),
      { marginMm: 0 },
    )
  }
}
