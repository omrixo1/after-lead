import { Injectable, Logger } from '@nestjs/common'
import { formatGregorianDate, formatGregorianDateTime } from '../common/gregorian-date'
import PDFDocument from 'pdfkit'
import bwipjs from 'bwip-js'

import type {
  CarrierOrderInput,
  CarrierSenderInfo,
  LabelFormatKey,
} from './carrier/carrier.types'

export type InternalLabelInput = {
  order: CarrierOrderInput
  trackingNumber: string
  sender: CarrierSenderInfo
  labelFormat: LabelFormatKey
  pickupDate: Date
  includeProducts?: boolean
  /** QR = URL /s/{token} ; Code128 reste le tracking (carriers). */
  qrUrl?: string
}

/** Bordereaux PDF (Livraison interne) — A6 thermique 100×150 mm par défaut. */
@Injectable()
export class LabelPdfService {
  private readonly logger = new Logger(LabelPdfService.name)

  async renderInternalLabel(input: InternalLabelInput): Promise<Buffer> {
    const size = this.pageSize(input.labelFormat)
    const doc = new PDFDocument({
      size: [size.w, size.h],
      margin: 10,
      autoFirstPage: true,
    })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)
    })

    const { order, trackingNumber, sender } = input
    const amount = `${Number(order.total).toFixed(3)} ${order.currency || 'TND'}`
    const payLabel = `Montant à payer : ${amount}`

    doc.fontSize(9).font('Helvetica-Bold').text('LIVRAISON INTERNE', { align: 'center' })
    doc.fontSize(7).font('Helvetica').text('After Lead', { align: 'center' })
    doc.moveDown(0.3)

    doc.fontSize(8).font('Helvetica-Bold').text('Expéditeur')
    doc.font('Helvetica').fontSize(7)
    doc.text(sender.name || '—')
    if (sender.phone) doc.text(sender.phone)
    const senderLoc = [sender.address, sender.city, sender.gov].filter(Boolean).join(', ')
    if (senderLoc) doc.text(senderLoc, { width: size.w - 20 })
    doc.moveDown(0.4)

    doc.font('Helvetica-Bold').fontSize(8).text('Destinataire')
    doc.font('Helvetica-Bold').fontSize(11).text(order.customerName || '—')
    doc.font('Helvetica-Bold').fontSize(16).text(order.customerPhone || '—')
    doc.font('Helvetica').fontSize(8)
    if (order.shippingGov) doc.text(order.shippingGov)
    if (order.shippingCity) doc.text(order.shippingCity)
    doc.text(order.shippingAddress || '—', { width: size.w - 20 })
    doc.moveDown(0.5)

    doc.font('Helvetica-Bold').fontSize(18).fillColor('#b91c1c')
    doc.text(payLabel, { align: 'center' })
    doc.fillColor('#000000')
    doc.moveDown(0.3)

    doc.font('Helvetica').fontSize(7)
    const ref = order.externalNumber ?? order.id.slice(-8)
    doc.text(`Réf: ${ref}`)
    doc.text(`Date: ${formatGregorianDate(new Date())}`)
    const pieces = order.lines.reduce((s, l) => s + (l.quantity || 0), 0) || 1
    doc.text(`Pièces: ${pieces}`)
    {
      const remark =
        (order as { deliveryNote?: string | null }).deliveryNote?.trim() ||
        order.shippingNotes?.trim() ||
        ''
      if (remark) {
        doc.moveDown(0.2)
        doc.font('Helvetica-Oblique').text(`Remarque: ${remark}`, { width: size.w - 20 })
        doc.font('Helvetica')
      }
    }

    if (input.includeProducts !== false && order.lines.length > 0) {
      doc.moveDown(0.3)
      doc.fontSize(6)
      for (const line of order.lines.slice(0, 8)) {
        doc.text(`• ${line.quantity}× ${line.title}`.slice(0, 60))
      }
    }

    try {
      const barcode = await bwipjs.toBuffer({
        bcid: 'code128',
        text: trackingNumber,
        scale: 2,
        height: 10,
        includetext: false,
      })
      const qrPayload = input.qrUrl?.trim() || trackingNumber
      const qr = await bwipjs.toBuffer({
        bcid: 'qrcode',
        text: qrPayload,
        scale: 2,
        includetext: false,
      })
      const y = size.h - 78
      doc.image(barcode, 10, y, { width: size.w - 70, height: 28 })
      doc.image(qr, size.w - 55, y - 5, { width: 42, height: 42 })
      doc.fontSize(8).font('Helvetica-Bold')
      doc.text(trackingNumber, 10, y + 32, { width: size.w - 70, align: 'center' })
    } catch {
      doc.fontSize(9).font('Helvetica-Bold').text(trackingNumber, { align: 'center' })
    }

    doc.end()
    return done
  }

  /** Fusionne plusieurs PDF label en un seul document (pages séparées). */
  async mergePdfs(pdfs: Buffer[]): Promise<Buffer> {
    if (pdfs.length === 0) return Buffer.alloc(0)
    if (pdfs.length === 1) return pdfs[0]

    // pdfkit ne merge pas nativement — on ré-émet page par page via raw embed.
    // Pour Phase 1 : concaténation simple via pdf-lib serait idéale ; fallback = premier PDF
    // si pdf-lib absent. On utilise une approche pages séparées en ré-créant un doc A6
    // et en collant chaque buffer comme image n'est pas viable. Installons pdf-lib inline.
    const { PDFDocument } = await import('pdf-lib')
    const merged = await PDFDocument.create()
    for (const buf of pdfs) {
      const src = await PDFDocument.load(buf)
      const pages = await merged.copyPages(src, src.getPageIndices())
      for (const p of pages) merged.addPage(p)
    }
    const out = await merged.save()
    return Buffer.from(out)
  }

  async renderManifestPdf(input: {
    code: string
    carrierName: string
    warehouseName: string | null
    pickupDate: Date | null
    /** QR du manifeste lui-même (/s/m_{token}). */
    manifestQrUrl?: string | null
    rows: Array<{
      ref: string
      tracking: string
      client: string
      phone: string
      governorate: string
      cod: string
      qrUrl?: string | null
    }>
    totalParcels: number
    totalCod: string
  }): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'A4', margin: 40 })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)
    })

    doc.fontSize(16).font('Helvetica-Bold').text(`Manifeste ${input.code}`)
    doc.fontSize(10).font('Helvetica')
    doc.text(`Transporteur: ${input.carrierName}`)
    if (input.warehouseName) doc.text(`Entrepôt: ${input.warehouseName}`)
    if (input.pickupDate) {
      doc.text(`Enlèvement: ${formatGregorianDate(input.pickupDate)}`)
    }

    if (input.manifestQrUrl) {
      try {
        const mQr = await bwipjs.toBuffer({
          bcid: 'qrcode',
          text: input.manifestQrUrl,
          scale: 3,
          includetext: false,
        })
        doc.image(mQr, 480, 40, { width: 72, height: 72 })
        doc.fontSize(7).text('QR manifeste', 480, 114, { width: 72, align: 'center' })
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
      doc.text(headers[i], x, headerY, { width: cols[i] })
      x += cols[i]
    }
    doc.moveDown(1.2)
    doc.font('Helvetica').fontSize(8)

    for (const row of input.rows) {
      if (doc.y > 700) doc.addPage()
      const y = doc.y
      const vals = [row.ref, row.tracking, row.client, row.phone, row.governorate, row.cod]
      x = 40
      for (let i = 0; i < vals.length; i++) {
        doc.text(String(vals[i]).slice(0, 20), x, y, { width: cols[i] })
        x += cols[i]
      }
      if (row.qrUrl) {
        try {
          const qr = await bwipjs.toBuffer({
            bcid: 'qrcode',
            text: row.qrUrl,
            scale: 1,
            includetext: false,
          })
          doc.image(qr, x, y - 2, { width: 28, height: 28 })
        } catch {
          /* ignore */
        }
      }
      doc.moveDown(1.6)
    }

    doc.moveDown()
    doc.font('Helvetica-Bold').fontSize(11)
    doc.text(`Total colis: ${input.totalParcels}`)
    doc.text(`Total COD: ${input.totalCod}`)
    doc.moveDown(2)
    doc.font('Helvetica').fontSize(10)
    doc.text('Signature entrepôt: ______________________')
    doc.moveDown()
    doc.text('Signature livreur: ______________________')

    doc.end()
    return done
  }

  async renderPickingListPdf(input: {
    warehouseName: string
    generatedAt: Date
    aggregated: Array<{
      title: string
      sku: string | null
      qty: number
      locationCode?: string | null
      fifoHint?: string | null
    }>
    orders: Array<{
      ref: string
      customer: string
      lines: Array<{
        title: string
        qty: number
        locationCode?: string | null
        fifoHint?: string | null
      }>
      qrUrl?: string | null
    }>
  }): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'A4', margin: 40 })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)
    })

    doc.fontSize(16).font('Helvetica-Bold').text('Liste de préparation')
    doc.fontSize(10).font('Helvetica')
    doc.text(`Entrepôt: ${input.warehouseName}`)
    doc.text(`Généré: ${formatGregorianDateTime(input.generatedAt)}`)
    doc.moveDown()

    doc.font('Helvetica-Bold').fontSize(12).text('Agrégé produits')
    doc.font('Helvetica').fontSize(9)
    for (const a of input.aggregated) {
      const loc = a.locationCode ? ` @ ${a.locationCode}` : ''
      const fifo = a.fifoHint ? ` — ${a.fifoHint}` : ''
      doc.text(`${a.qty}× ${a.title}${a.sku ? ` (${a.sku})` : ''}${loc}${fifo}`)
    }
    doc.moveDown()
    doc.font('Helvetica-Bold').fontSize(12).text('Détail par commande')
    doc.font('Helvetica').fontSize(9)
    for (const o of input.orders) {
      if (doc.y > 700) doc.addPage()
      const blockTop = doc.y
      doc.font('Helvetica-Bold').text(`${o.ref} — ${o.customer}`, { width: 480 })
      doc.font('Helvetica')
      for (const l of o.lines) {
        const loc = l.locationCode ? ` @ ${l.locationCode}` : ''
        const fifo = l.fifoHint ? ` — ${l.fifoHint}` : ''
        doc.text(`  ${l.qty}× ${l.title}${loc}${fifo}`, { width: 480 })
      }
      if (o.qrUrl) {
        try {
          const qr = await bwipjs.toBuffer({
            bcid: 'qrcode',
            text: o.qrUrl,
            scale: 2,
            includetext: false,
          })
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

  /** Couverture QR collée devant un bordereau carrier (PDF carrier inchangé). */
  async renderQrCoverSheet(input: {
    qrUrl: string
    trackingNumber: string
    ref: string
    customerName: string
  }): Promise<Buffer> {
    const doc = new PDFDocument({ size: [283.46, 200], margin: 16 })
    const chunks: Buffer[] = []
    doc.on('data', (c: Buffer) => chunks.push(c))
    const done = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)
    })
    doc.fontSize(10).font('Helvetica-Bold').text('After Lead — QR scan')
    doc.fontSize(8).font('Helvetica')
    doc.text(`Réf: ${input.ref}`)
    doc.text(input.customerName)
    doc.text(input.trackingNumber)
    try {
      const qr = await bwipjs.toBuffer({
        bcid: 'qrcode',
        text: input.qrUrl,
        scale: 3,
        includetext: false,
      })
      doc.image(qr, 100, 70, { width: 80, height: 80 })
    } catch {
      doc.text(input.qrUrl)
    }
    doc.end()
    return done
  }

  private pageSize(format: LabelFormatKey): { w: number; h: number } {
    // pdfkit uses points (1/72"). 100mm×150mm ≈ 283×425
    if (format === 'A4_1' || format === 'A4_4') {
      return { w: 595.28, h: 841.89 }
    }
    return { w: 283.46, h: 425.2 }
  }

  /** SVG inline pour impression HTML (QR / Code128). */
  async toSvg(
    bcid: 'qrcode' | 'code128',
    text: string,
    opts?: { scale?: number; height?: number; widthMm?: number },
  ): Promise<string> {
    const raw = text?.trim()
    if (!raw) return ''
    try {
      const height =
        typeof opts?.height === 'number'
          ? opts.height
          : bcid === 'code128'
            ? 10
            : undefined
      const svg = await bwipjs.toSVG({
        bcid,
        text: raw,
        scale: opts?.scale ?? (bcid === 'qrcode' ? 4 : 2),
        ...(height != null ? { height } : {}),
        includetext: false,
      })
      let out = typeof svg === 'string' ? svg : String(svg)
      if (bcid === 'qrcode' && !/\swidth=/.test(out)) {
        const mm = opts?.widthMm ?? 30
        out = out.replace(
          '<svg ',
          `<svg width="${mm}mm" height="${mm}mm" `,
        )
      }
      if (bcid === 'code128' && !/\swidth=/.test(out)) {
        out = out.replace('<svg ', '<svg width="58mm" height="12mm" ')
      }
      return out
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      this.logger.warn(`bwip ${bcid} a échoué (${raw.length} car.) : ${reason}`)
      return ''
    }
  }
}
