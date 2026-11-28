/**
 * Renders sample shipping labels to PDF (no database): `npx ts-node --compiler-options '{"module":"CommonJS"}'
 * scripts/label-sample-pdf.ts [A6_THERMAL|A4_1|A4_4] [count] [out.pdf]`. Prints the page count.
 */
import { writeFileSync } from 'fs'
import { buildLabelsPrintHtml, type PrintLabelRow, type PrintLabelsPayload } from '@afterlead/shared'
import { PDFDocument } from 'pdf-lib'

import { barcodeSvg, code128LabelSvg } from '../src/shipping/barcode-svg'
import { HtmlPdfService } from '../src/shipping/html-pdf.service'
import { LabelPdfService } from '../src/shipping/label-pdf.service'

async function main() {
  const format = (process.argv[2] ?? 'A6_THERMAL') as PrintLabelsPayload['labelFormat']
  const count = Number(process.argv[3] ?? 2)
  const out = process.argv[4] ?? '/tmp/label-sample.pdf'
  const labels: PrintLabelRow[] = []
  for (let i = 0; i < count; i += 1) {
    const code = `AL${1055 + i}${i % 2 ? 'B' : 'A'}`
    labels.push({
      orderId: `o${i}`,
      ref: `#${1055 + i}`,
      trackingNumber: 'AL2026112810554F2A9C1B',
      barcodeCode: code,
      customerName: i % 2 ? 'Mohamed Ben Salah Trabelsi' : 'Sarra Jlassi',
      customerPhone: '+21698123456',
      shippingAddress: '12 rue Ibn Khaldoun, résidence Les Jasmins, appartement B4, près du lycée',
      shippingCity: 'La Marsa',
      shippingGov: 'Tunis',
      shippingNotes: null,
      remark: i % 2 ? 'Appeler avant de passer, portail bleu' : null,
      warehouseName: 'Dépôt Tunis',
      sender: { name: 'Vea Store', phone: '71234567', address: '5 rue du Lac, Tunis', mf: '1234567/A/M/000' },
      packageOpen: true,
      carrierName: 'Intigo',
      bagFormat: i % 2 ? 'Pack ×3' : 'Unité',
      isCod: true,
      currency: 'TND',
      shippingFee: 7,
      discount: 0,
      totalTtc: 468,
      totalHt: 393.3,
      vatAmount: 74.7,
      vatRate: 19,
      lines: [
        { qty: 3, title: 'Selling Plans Ski Wax — format voyage', unitPrice: 24.95, lineTotal: 74.85 },
        { qty: 1, title: 'Gants thermiques taille M', unitPrice: 39, lineTotal: 39 },
        ...(i % 2
          ? [
              { qty: 2, title: 'Bonnet laine mérinos noir', unitPrice: 29, lineTotal: 58 },
              { qty: 1, title: 'Lunettes de ski anti-buée', unitPrice: 89, lineTotal: 89 },
            ]
          : []),
      ],
      linesOmitted: 0,
      qrSvg: await barcodeSvg('qrcode', 'https://app.afterlead.io/s/abcdef123456', { scale: 4, widthMm: 25 }),
      barcodeSvg: await code128LabelSvg(code),
      dateLabel: '28/11/2026',
    })
  }
  const data: PrintLabelsPayload = {
    type: 'labels',
    labelFormat: format,
    carrierName: 'Intigo',
    storeName: 'Vea Store',
    showHtVat: false,
    decimals: 3,
    sender: { name: 'Vea Store', phone: '71234567', address: '5 rue du Lac, Tunis', mf: '' },
    labels,
    createdAt: new Date().toISOString(),
    documentLocale: (process.argv[5] as 'fr' | 'ar' | 'en' | undefined) ?? 'fr',
  }
  const html = buildLabelsPrintHtml(data)
  writeFileSync(out.replace(/\.pdf$/, '.html'), html)
  const svc = new HtmlPdfService()
  const pdf = await new LabelPdfService(svc, {} as never).renderLabelsPdf(data)
  writeFileSync(out, pdf)
  const doc = await PDFDocument.load(pdf)
  const sizes = doc.getPages().map((p) => `${(p.getWidth() / 2.8346).toFixed(1)}x${(p.getHeight() / 2.8346).toFixed(1)}mm`)
  console.log(`${out}: ${doc.getPageCount()} page(s) for ${count} label(s) [${sizes.join(', ')}]`)
  await svc.onModuleDestroy()
  process.exit(0)
}
void main()
