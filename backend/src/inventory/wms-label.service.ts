import { Injectable, NotFoundException } from '@nestjs/common'
import PDFDocument from 'pdfkit'
import bwipjs from 'bwip-js'

import { PrismaService } from '../prisma/prisma.service'

/** Étiquettes WMS : emplacement 50×30, produit 50×30 / 100×150 (mm). */
@Injectable()
export class WmsLabelService {
  constructor(private readonly prisma: PrismaService) {}

  private mm(n: number) {
    return (n * 72) / 25.4
  }

  async locationLabelsPdf(
    tenantId: string,
    locationIds: string[],
  ): Promise<Buffer> {
    const locs = await this.prisma.warehouseLocation.findMany({
      where: { tenantId, id: { in: locationIds } },
      orderBy: { code: 'asc' },
    })
    if (!locs.length) throw new NotFoundException('Aucun emplacement')

    const w = this.mm(50)
    const h = this.mm(30)
    const doc = new PDFDocument({ size: [w, h], margin: this.mm(2) })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)
    })

    for (let i = 0; i < locs.length; i++) {
      if (i > 0) doc.addPage({ size: [w, h], margin: this.mm(2) })
      const loc = locs[i]!
      const code = loc.code
      doc.font('Helvetica-Bold').fontSize(14).text(code, { align: 'center', width: w - this.mm(4) })
      const payload = loc.barcode || code
      try {
        const png = await bwipjs.toBuffer({
          bcid: 'qrcode',
          text: payload,
          scale: 2,
          includetext: false,
        })
        const qrSize = this.mm(14)
        doc.image(png, (w - qrSize) / 2, this.mm(12), { width: qrSize, height: qrSize })
      } catch {
        doc.font('Helvetica').fontSize(8).text(payload, { align: 'center' })
      }
    }
    doc.end()
    return done
  }

  async productLabelsPdf(
    tenantId: string,
    variantIds: string[],
    format: '50x30' | '100x150' = '50x30',
  ): Promise<Buffer> {
    const variants = await this.prisma.variant.findMany({
      where: { tenantId, id: { in: variantIds } },
      include: { product: { select: { title: true } } },
    })
    if (!variants.length) throw new NotFoundException('Aucune variante')

    const size: [number, number] =
      format === '100x150' ? [this.mm(100), this.mm(150)] : [this.mm(50), this.mm(30)]
    const doc = new PDFDocument({ size, margin: this.mm(3) })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)
    })

    for (let i = 0; i < variants.length; i++) {
      if (i > 0) doc.addPage({ size, margin: this.mm(3) })
      const v = variants[i]!
      const title = v.title?.trim() || v.product.title
      const code = v.barcode || v.sku || v.id.slice(-8)
      if (format === '100x150') {
        doc.font('Helvetica-Bold').fontSize(18).text(title, { align: 'center' })
        doc.moveDown(0.5)
        doc.font('Helvetica').fontSize(12).text(code, { align: 'center' })
        try {
          const png = await bwipjs.toBuffer({
            bcid: 'code128',
            text: code,
            scale: 3,
            height: 12,
            includetext: true,
          })
          doc.image(png, this.mm(10), this.mm(60), { width: this.mm(80) })
        } catch {
          /* ignore */
        }
      } else {
        doc.font('Helvetica-Bold').fontSize(9).text(title, {
          align: 'center',
          width: size[0] - this.mm(6),
          height: this.mm(10),
          ellipsis: true,
        })
        try {
          const png = await bwipjs.toBuffer({
            bcid: 'code128',
            text: code,
            scale: 2,
            height: 8,
            includetext: false,
          })
          doc.image(png, this.mm(4), this.mm(12), { width: size[0] - this.mm(8), height: this.mm(10) })
        } catch {
          doc.font('Helvetica').fontSize(8).text(code, { align: 'center' })
        }
        doc.font('Helvetica').fontSize(7).text(code, this.mm(2), this.mm(24), {
          align: 'center',
          width: size[0] - this.mm(4),
        })
      }
    }
    doc.end()
    return done
  }
}
