import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import PDFDocument from 'pdfkit'
import bwipjs from 'bwip-js'

import { PrismaService } from '../prisma/prisma.service'

export type LocationLabelFormat = '50x30' | '50x25' | '100x50' | 'A4'

/** Étiquettes WMS : emplacements (thermique + A4) et produits. */
@Injectable()
export class WmsLabelService {
  constructor(private readonly prisma: PrismaService) {}

  private mm(n: number) {
    return (n * 72) / 25.4
  }

  private locationPageSize(format: LocationLabelFormat): [number, number] | 'A4' {
    switch (format) {
      case '50x25':
        return [this.mm(50), this.mm(25)]
      case '100x50':
        return [this.mm(100), this.mm(50)]
      case 'A4':
        return 'A4'
      case '50x30':
      default:
        return [this.mm(50), this.mm(30)]
    }
  }

  async locationLabelsPdf(
    tenantId: string,
    locationIds: string[],
    format: LocationLabelFormat = '50x30',
  ): Promise<Buffer> {
    const locs = await this.prisma.warehouseLocation.findMany({
      where: { tenantId, id: { in: locationIds } },
      orderBy: { code: 'asc' },
    })
    if (!locs.length) throw new NotFoundException('Aucun emplacement')

    if (format === 'A4') {
      return this.locationLabelsA4(locs)
    }

    const size = this.locationPageSize(format)
    if (size === 'A4') throw new BadRequestException('format invalide')
    const [w, h] = size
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
      const fontSize = format === '100x50' ? 18 : format === '50x25' ? 11 : 14
      doc
        .font('Helvetica-Bold')
        .fontSize(fontSize)
        .text(code, { align: 'center', width: w - this.mm(4) })
      const payload = loc.barcode || code
      try {
        const png = await bwipjs.toBuffer({
          bcid: 'qrcode',
          text: payload,
          scale: 2,
          includetext: false,
        })
        const qrSize = format === '100x50' ? this.mm(28) : format === '50x25' ? this.mm(10) : this.mm(14)
        const qrY = format === '50x25' ? this.mm(10) : this.mm(12)
        doc.image(png, (w - qrSize) / 2, qrY, { width: qrSize, height: qrSize })
      } catch {
        doc.font('Helvetica').fontSize(8).text(payload, { align: 'center' })
      }
    }
    doc.end()
    return done
  }

  private async locationLabelsA4(
    locs: Array<{ code: string; barcode: string | null }>,
  ): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'A4', margin: this.mm(10) })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)
    })

    const cols = 3
    const rows = 8
    const cellW = this.mm(60)
    const cellH = this.mm(32)
    const gapX = this.mm(4)
    const gapY = this.mm(4)
    const originX = this.mm(10)
    const originY = this.mm(12)

    for (let i = 0; i < locs.length; i++) {
      const pageIndex = Math.floor(i / (cols * rows))
      const indexOnPage = i % (cols * rows)
      if (i > 0 && indexOnPage === 0) doc.addPage({ size: 'A4', margin: this.mm(10) })
      if (pageIndex === 0 && i === 0) {
        /* first page already created */
      }
      const col = indexOnPage % cols
      const row = Math.floor(indexOnPage / cols)
      const x = originX + col * (cellW + gapX)
      const y = originY + row * (cellH + gapY)
      const loc = locs[i]!
      doc.rect(x, y, cellW, cellH).stroke('#cccccc')
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .text(loc.code, x + this.mm(2), y + this.mm(2), { width: cellW - this.mm(4), align: 'center' })
      try {
        const png = await bwipjs.toBuffer({
          bcid: 'qrcode',
          text: loc.barcode || loc.code,
          scale: 2,
          includetext: false,
        })
        const qr = this.mm(16)
        doc.image(png, x + (cellW - qr) / 2, y + this.mm(12), { width: qr, height: qr })
      } catch {
        /* ignore */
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
