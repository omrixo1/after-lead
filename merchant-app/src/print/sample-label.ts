// i18n-ignore-file — fixture payload for print tests, never shown in the app.

import type { PrintLabelsPayload } from '@afterlead/shared'
import { appDateLocale } from '@/lib/date-format'

const SAMPLE_QR = `<svg width="25mm" height="25mm" viewBox="0 0 150 150" xmlns="http://www.w3.org/2000/svg"><path fill="#000" d="M0 0h150v150H0z"/><path fill="#fff" d="M10 10h50v50H10zm10 10h30v30H20zm60 0h50v50H80zm10 10h30v30H90zM10 80h50v50H10zm10 10h30v30H20zm70 10h10v10H90zm20 0h20v10h-20zm-10 20h10v20H90zm20 0h20v10h-20zm0 20h10v10h-10z"/></svg>`

const SAMPLE_BARCODE = `<svg width="58mm" height="12mm" viewBox="0 0 200 40" xmlns="http://www.w3.org/2000/svg"><rect width="200" height="40" fill="#fff"/><g fill="#000">${Array.from({ length: 40 }, (_, i) => `<rect x="${4 + i * 4.8}" y="2" width="${i % 3 === 0 ? 2.5 : 1.2}" height="36"/>`).join('')}</g></svg>`

export function buildSampleLabelPayload(opts: {
  labelFormat?: PrintLabelsPayload['labelFormat']
  senderName: string | null
  senderPhone: string | null
  senderAddress: string | null
  senderCity?: string | null
  senderGov?: string | null
  senderMf: string | null
  carrierName?: string
  storeName?: string
  vatRate?: number
  showHtVat?: boolean
  showTaxId?: boolean
  labelDecimals?: number
  packageOpenDefault?: boolean
  /** Remarque d’exemple (par commande en prod). */
  sampleRemark?: string | null
}): PrintLabelsPayload {
  const decimals = opts.labelDecimals === 2 ? 2 : 3
  const vatRate = opts.vatRate ?? 19
  const totalTtc = 79
  const totalHt = totalTtc / (1 + vatRate / 100)
  const addr = [opts.senderAddress, opts.senderCity, opts.senderGov]
    .map((x) => x?.trim())
    .filter(Boolean)
    .join(', ')
  const name = opts.senderName?.trim() || 'Votre boutique'
  return {
    type: 'labels',
    labelFormat: opts.labelFormat || 'A6_THERMAL',
    carrierName: opts.carrierName || 'Livraison interne',
    storeName: opts.storeName?.trim() || name,
    showHtVat: opts.showHtVat !== false,
    showTaxId: opts.showTaxId === true,
    decimals,
    sender: {
      name,
      phone: opts.senderPhone?.trim() || '98 000 000',
      address: addr || '12 rue Example, Tunis',
      mf: opts.senderMf?.trim() || '',
    },
    labels: [
      {
        orderId: 'sample',
        ref: '#1042',
        trackingNumber: 'AL79TN1042',
        customerName: 'Sara Ben Ali',
        customerPhone: '58561947',
        shippingAddress: '15 avenue Habib Bourguiba',
        shippingCity: 'Sousse',
        shippingGov: 'Sousse',
        shippingNotes: null,
        remark: opts.sampleRemark?.trim() || 'livraison sauf week-end',
        packageOpen: opts.packageOpenDefault !== false,
        isCod: true,
        currency: 'TND',
        shippingFee: 7,
        discount: 0,
        totalTtc,
        totalHt,
        vatAmount: totalTtc - totalHt,
        vatRate,
        lines: [
          {
            qty: 1,
            title: 'Spray capillaire pour hommes 150 ml | بخاخ لتساقط الشعر',
            unitPrice: 36,
            lineTotal: 36,
          },
          { qty: 2, title: 'كريم مرطب — 50ml', unitPrice: 18, lineTotal: 36 },
        ],
        linesOmitted: 0,
        qrSvg: SAMPLE_QR,
        barcodeSvg: SAMPLE_BARCODE,
        dateLabel: new Date().toLocaleDateString(appDateLocale('fr')),
      },
    ],
    createdAt: new Date().toISOString(),
  }
}
