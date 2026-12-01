import { Injectable } from '@nestjs/common'
import type {
  LabelFormat,
  LocationLabelFormat,
  PrintLabelsPayload,
  PrintManifestPayload,
  PrintPickingPayload,
  PrintQrCoverPayload,
  ProductLabelFormat,
} from '@afterlead/shared'
import bwipjs from 'bwip-js'
import PDFDocument from 'pdfkit'

import { formatGregorianDate, formatGregorianDateTime } from '../common/gregorian-date'
import { moneyText } from '../common/money-text'

/**
 * PDF_RENDERER=legacy: the PDFKit layouts used before the HTML templates (French only, Helvetica,
 * no Arabic shaping), fed from the same payloads. Kept as a rollback switch; never used as a
 * silent fallback.
 */
@Injectable()
export class LegacyPdfService {
  async renderLabelsPdf(data: PrintLabelsPayload): Promise<Buffer> {
    const size = this.labelPageSize(data.labelFormat)
    const doc = new PDFDocument({ size: [size.w, size.h], margin: 10, autoFirstPage: false })
    const done = this.collect(doc)
    for (const label of data.labels) {
      doc.addPage({ size: [size.w, size.h], margin: 10 })
      const amount = moneyText(Number(label.totalTtc), label.currency)

      doc.fontSize(9).font('Helvetica-Bold').text(data.carrierName.toUpperCase(), { align: 'center' })
      doc.fontSize(7).font('Helvetica').text('After Lead', { align: 'center' })
      doc.moveDown(0.3)

      doc.fontSize(8).font('Helvetica-Bold').text('Expéditeur')
      doc.font('Helvetica').fontSize(7)
      doc.text(data.sender.name || '—')
      if (data.sender.phone) doc.text(data.sender.phone)
      if (data.sender.address) doc.text(data.sender.address, { width: size.w - 20 })
      doc.moveDown(0.4)

      doc.font('Helvetica-Bold').fontSize(8).text('Destinataire')
      doc.font('Helvetica-Bold').fontSize(11).text(label.customerName || '—')
      doc.font('Helvetica-Bold').fontSize(16).text(label.customerPhone || '—')
      doc.font('Helvetica').fontSize(8)
      if (label.shippingGov) doc.text(label.shippingGov)
      if (label.shippingCity) doc.text(label.shippingCity)
      doc.text(label.shippingAddress || '—', { width: size.w - 20 })
      doc.moveDown(0.5)

      doc.font('Helvetica-Bold').fontSize(18).fillColor('#b91c1c')
      doc.text(`Montant à payer : ${amount}`, { align: 'center' })
      doc.fillColor('#000000')
      doc.moveDown(0.3)

      doc.font('Helvetica').fontSize(7)
      doc.text(`Réf: ${label.ref}`)
      doc.text(`Date: ${label.dateLabel}`)
      doc.text(`Pièces: ${label.lines.reduce((s, l) => s + (l.qty || 0), 0) || 1}`)
      if (label.remark) {
        doc.moveDown(0.2)
        doc.font('Helvetica-Oblique').text(`Remarque: ${label.remark}`, { width: size.w - 20 })
        doc.font('Helvetica')
      }
      if (label.lines.length) {
        doc.moveDown(0.3)
        doc.fontSize(6)
        for (const line of label.lines.slice(0, 8)) doc.text(`• ${line.qty}× ${line.title}`.slice(0, 60))
      }

      const tracking = label.trackingNumber
      try {
        const barcode = await bwipjs.toBuffer({ bcid: 'code128', text: tracking, scale: 2, height: 10, includetext: false })
        const qr = await bwipjs.toBuffer({
          bcid: 'qrcode',
          text: label.qrUrl?.trim() || tracking,
          scale: 2,
          includetext: false,
        })
        const y = size.h - 78
        doc.image(barcode, 10, y, { width: size.w - 70, height: 28 })
        doc.image(qr, size.w - 55, y - 5, { width: 42, height: 42 })
        doc.fontSize(8).font('Helvetica-Bold')
        doc.text(tracking, 10, y + 32, { width: size.w - 70, align: 'center' })
      } catch {
        doc.fontSize(9).font('Helvetica-Bold').text(tracking, { align: 'center' })
      }
    }
    doc.end()
    return done
  }

  async renderManifestPdf(input: PrintManifestPayload): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'A4', margin: 40, bufferPages: true })
    const done = this.collect(doc)
    const parseCod = (s: string) => {
      const n = Number.parseFloat(String(s).replace(/[^\d.,-]/g, '').replace(',', '.'))
      return Number.isFinite(n) ? n : 0
    }
    let pageSubtotal = 0
    let pageIndex = 1

    const drawFooter = () => {
      const y = 800
      doc.font('Helvetica').fontSize(8)
      doc.text(`Page ${pageIndex}`, 40, y, { continued: false })
      doc.text(`Sous-total page: ${pageSubtotal.toFixed(3)} TND`, 200, y)
    }

    doc.fontSize(16).font('Helvetica-Bold').text(`Manifeste ${input.code}`)
    doc.fontSize(10).font('Helvetica')
    doc.text(`Livreur: ${input.carrierName}`)
    if (input.warehouseName) doc.text(`Entrepôt: ${input.warehouseName}`)
    if (input.pickupDate) doc.text(`Enlèvement: ${formatGregorianDate(new Date(input.pickupDate))}`)

    if (input.manifestQrUrl) {
      try {
        const mQr = await bwipjs.toBuffer({ bcid: 'qrcode', text: input.manifestQrUrl, scale: 3, includetext: false })
        doc.image(mQr, 480, 40, { width: 72, height: 72 })
        doc.fontSize(7).text('QR étiquette', 480, 114, { width: 72, align: 'center' })
      } catch {
        /* ignore */
      }
    }
    doc.moveDown(2)

    doc.font('Helvetica-Bold').fontSize(8)
    const cols = [44, 100, 90, 70, 60, 60, 40]
    const headers = ['Réf', 'Tracking', 'Client', 'Tél', 'Gouv.', 'COD', 'QR']
    let x = 40
    const headerY = doc.y
    for (let i = 0; i < headers.length; i++) {
      doc.text(headers[i]!, x, headerY, { width: cols[i] })
      x += cols[i]!
    }
    doc.moveDown(1.2)
    doc.font('Helvetica').fontSize(8)

    for (const row of input.rows) {
      if (doc.y > 700) {
        drawFooter()
        doc.addPage()
        pageIndex += 1
        pageSubtotal = 0
      }
      const y = doc.y
      const vals = [row.ref, row.tracking, row.client, row.phone, row.governorate, row.cod]
      x = 40
      for (let i = 0; i < vals.length; i++) {
        doc.text(String(vals[i]).slice(0, 20), x, y, { width: cols[i] })
        x += cols[i]!
      }
      pageSubtotal += parseCod(row.cod)
      if (row.qrUrl) {
        try {
          const qr = await bwipjs.toBuffer({ bcid: 'qrcode', text: row.qrUrl, scale: 1, includetext: false })
          doc.image(qr, x, y - 2, { width: 28, height: 28 })
        } catch {
          /* ignore */
        }
      }
      doc.moveDown(1.6)
    }

    drawFooter()
    doc.moveDown()
    doc.font('Helvetica-Bold').fontSize(11)
    doc.text(`Total colis: ${input.totalParcels}`)
    doc.text(`Total COD: ${input.totalCod}`)
    doc.moveDown(2)
    doc.font('Helvetica').fontSize(10)
    doc.text('Signature entrepôt: ______________________')
    doc.moveDown()
    doc.text('Signature livreur: ______________________')

    // Stamp final page count on every page (X/Y).
    const range = doc.bufferedPageRange()
    for (let i = 0; i < range.count; i++) {
      doc.switchToPage(range.start + i)
      doc.font('Helvetica').fontSize(8)
      doc.text(`Page ${i + 1}/${range.count}`, 480, 800, { width: 80, align: 'right' })
    }

    doc.end()
    return done
  }

  async renderPickingListPdf(input: PrintPickingPayload): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'A4', margin: 40 })
    const done = this.collect(doc)

    doc.fontSize(16).font('Helvetica-Bold').text('Liste de préparation')
    doc.fontSize(10).font('Helvetica')
    doc.text(`Entrepôt: ${input.warehouseName}`)
    doc.text(`Généré: ${formatGregorianDateTime(new Date(input.generatedAt))}`)
    doc.moveDown()

    const where = (r: { locationCode?: string | null; fifoHint?: string | null }) =>
      `${r.locationCode ? ` @ ${r.locationCode}` : ''}${r.fifoHint ? ` — ${r.fifoHint}` : ''}`

    doc.font('Helvetica-Bold').fontSize(12).text('Agrégé produits')
    doc.font('Helvetica').fontSize(9)
    for (const a of input.aggregated) {
      doc.text(`${a.qty}× ${a.title}${a.sku ? ` (${a.sku})` : ''}${where(a)}`)
    }
    doc.moveDown()
    doc.font('Helvetica-Bold').fontSize(12).text('Détail par commande')
    doc.font('Helvetica').fontSize(9)
    for (const o of input.orders) {
      if (doc.y > 700) doc.addPage()
      const blockTop = doc.y
      doc.font('Helvetica-Bold').text(`${o.ref} — ${o.customer}`, { width: 480 })
      doc.font('Helvetica')
      for (const l of o.lines) doc.text(`  ${l.qty}× ${l.title}${where(l)}`, { width: 480 })
      if (o.qrUrl) {
        try {
          const qr = await bwipjs.toBuffer({ bcid: 'qrcode', text: o.qrUrl, scale: 2, includetext: false })
          doc.image(qr, 520, blockTop, { width: 36, height: 36 })
        } catch {
          /* ignore */
        }
      }
      doc.moveDown(0.8)
    }

    doc.end()
    return done
  }

  async renderQrCoverSheet(input: PrintQrCoverPayload): Promise<Buffer> {
    const doc = new PDFDocument({ size: [283.46, 200], margin: 16 })
    const done = this.collect(doc)
    doc.fontSize(10).font('Helvetica-Bold').text('After Lead — QR scan')
    doc.fontSize(8).font('Helvetica')
    doc.text(`Réf: ${input.ref}`)
    doc.text(input.customerName)
    doc.text(input.trackingNumber)
    const payload = input.qrUrl?.trim() || input.trackingNumber
    try {
      const qr = await bwipjs.toBuffer({ bcid: 'qrcode', text: payload, scale: 3, includetext: false })
      doc.image(qr, 100, 70, { width: 80, height: 80 })
    } catch {
      doc.text(payload)
    }
    doc.end()
    return done
  }

  async renderLocationLabelsPdf(
    locs: Array<{ code: string; barcode: string | null }>,
    format: LocationLabelFormat,
  ): Promise<Buffer> {
    if (format === 'A4') return this.locationLabelsA4(locs)
    const [w, h] =
      format === '50x25' ? [mm(50), mm(25)] : format === '100x50' ? [mm(100), mm(50)] : [mm(50), mm(30)]
    const doc = new PDFDocument({ size: [w, h], margin: mm(2), autoFirstPage: false })
    const done = this.collect(doc)
    for (const loc of locs) {
      doc.addPage({ size: [w, h], margin: mm(2) })
      const fontSize = format === '100x50' ? 18 : format === '50x25' ? 11 : 14
      doc.font('Helvetica-Bold').fontSize(fontSize).text(loc.code, { align: 'center', width: w - mm(4) })
      const payload = loc.barcode || loc.code
      try {
        const png = await bwipjs.toBuffer({ bcid: 'qrcode', text: payload, scale: 2, includetext: false })
        const qrSize = format === '100x50' ? mm(28) : format === '50x25' ? mm(10) : mm(14)
        const qrY = format === '50x25' ? mm(10) : mm(12)
        doc.image(png, (w - qrSize) / 2, qrY, { width: qrSize, height: qrSize })
      } catch {
        doc.font('Helvetica').fontSize(8).text(payload, { align: 'center' })
      }
    }
    doc.end()
    return done
  }

  async renderProductLabelsPdf(
    labels: Array<{ title: string; code: string }>,
    format: ProductLabelFormat,
  ): Promise<Buffer> {
    const size: [number, number] = format === '100x150' ? [mm(100), mm(150)] : [mm(50), mm(30)]
    const doc = new PDFDocument({ size, margin: mm(3), autoFirstPage: false })
    const done = this.collect(doc)
    for (const { title, code } of labels) {
      doc.addPage({ size, margin: mm(3) })
      if (format === '100x150') {
        doc.font('Helvetica-Bold').fontSize(18).text(title, { align: 'center' })
        doc.moveDown(0.5)
        doc.font('Helvetica').fontSize(12).text(code, { align: 'center' })
        try {
          const png = await bwipjs.toBuffer({ bcid: 'code128', text: code, scale: 3, height: 12, includetext: true })
          doc.image(png, mm(10), mm(60), { width: mm(80) })
        } catch {
          /* ignore */
        }
      } else {
        doc.font('Helvetica-Bold').fontSize(9).text(title, {
          align: 'center',
          width: size[0] - mm(6),
          height: mm(10),
          ellipsis: true,
        })
        try {
          const png = await bwipjs.toBuffer({ bcid: 'code128', text: code, scale: 2, height: 8, includetext: false })
          doc.image(png, mm(4), mm(12), { width: size[0] - mm(8), height: mm(10) })
        } catch {
          doc.font('Helvetica').fontSize(8).text(code, { align: 'center' })
        }
        doc.font('Helvetica').fontSize(7).text(code, mm(2), mm(24), { align: 'center', width: size[0] - mm(4) })
      }
    }
    doc.end()
    return done
  }

  private async locationLabelsA4(locs: Array<{ code: string; barcode: string | null }>): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'A4', margin: mm(10) })
    const done = this.collect(doc)
    const cols = 3
    const rows = 8
    const cellW = mm(60)
    const cellH = mm(32)
    for (let i = 0; i < locs.length; i++) {
      const indexOnPage = i % (cols * rows)
      if (i > 0 && indexOnPage === 0) doc.addPage({ size: 'A4', margin: mm(10) })
      const x = mm(10) + (indexOnPage % cols) * (cellW + mm(4))
      const y = mm(12) + Math.floor(indexOnPage / cols) * (cellH + mm(4))
      const loc = locs[i]!
      doc.rect(x, y, cellW, cellH).stroke('#cccccc')
      doc.font('Helvetica-Bold').fontSize(10).text(loc.code, x + mm(2), y + mm(2), { width: cellW - mm(4), align: 'center' })
      try {
        const png = await bwipjs.toBuffer({ bcid: 'qrcode', text: loc.barcode || loc.code, scale: 2, includetext: false })
        doc.image(png, x + (cellW - mm(16)) / 2, y + mm(12), { width: mm(16), height: mm(16) })
      } catch {
        /* ignore */
      }
    }
    doc.end()
    return done
  }

  private labelPageSize(format: LabelFormat): { w: number; h: number } {
    return format === 'A4_1' || format === 'A4_4' ? { w: 595.28, h: 841.89 } : { w: 283.46, h: 425.2 }
  }

  private collect(doc: PDFKit.PDFDocument): Promise<Buffer> {
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    return new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)
    })
  }
}

function mm(n: number): number {
  return (n * 72) / 25.4
}
