import type { DocLocale } from './print-doc-i18n.js'

/** Print payloads rendered by `print-doc-html.ts` (browser print and server-side PDF). */

export type LabelFormat = 'A6_THERMAL' | 'A4_1' | 'A4_4'

export type PrintLineRow = {
  qty: number
  title: string
  unitPrice: number
  lineTotal: number
}

export type PrintLabelRow = {
  orderId: string
  ref: string
  trackingNumber: string
  customerName: string
  customerPhone: string
  shippingAddress: string
  shippingCity: string
  shippingGov: string | null
  shippingNotes: string | null
  remark: string | null
  warehouseName?: string | null
  packageOpen: boolean
  isCod: boolean
  currency: string
  shippingFee: number
  discount: number
  totalTtc: number
  totalHt: number
  vatAmount: number
  vatRate: number
  lines: PrintLineRow[]
  linesOmitted: number
  qrSvg: string
  barcodeSvg: string
  qrUrl?: string
  dateLabel: string
}

export type PrintLabelsPayload = {
  type: 'labels'
  labelFormat: LabelFormat
  carrierName: string
  storeName: string
  showHtVat: boolean
  decimals: number
  sender: {
    name: string
    phone: string
    address: string
    mf: string
  }
  labels: PrintLabelRow[]
  createdAt: string
  /** Workspace document language (absent on older payloads = fr). */
  documentLocale?: DocLocale
}

export type PrintPickingOrderRow = {
  ref: string
  customer: string
  warehouseName?: string | null
  lines: Array<{ title: string; qty: number }>
  qrSvg: string | null
}

export type PrintPickingPayload = {
  type: 'picking'
  warehouseName: string
  /** Distinct warehouses (0 = none, >1 = several); the name is then labelled in the document language. */
  warehouseCount?: number
  documentLocale?: DocLocale
  storeName?: string | null
  generatedAt: string
  aggregated: Array<{ title: string; sku: string | null; qty: number }>
  orders: PrintPickingOrderRow[]
  /** Une section par entrepôt quand plusieurs sont impliqués. */
  sections?: Array<{
    warehouseName: string
    aggregated: Array<{ title: string; sku: string | null; qty: number }>
    orders: PrintPickingOrderRow[]
  }>
}

export type PrintManifestPayload = {
  type: 'manifest'
  code: string
  carrierName: string
  warehouseName: string | null
  pickupDate: string | null
  manifestQrUrl: string
  rows: Array<{
    ref: string
    tracking: string
    client: string
    phone: string
    governorate: string
    city?: string
    address?: string
    cod: string
    qrUrl?: string | null
  }>
  totalParcels: number
  totalCod: string
  generatedAt: string
  documentLocale?: DocLocale
}

export type PrintLotLabelPayload = {
  type: 'lot_label'
  lotId: string
  /** false = no carrier yet (carrierName is then a French fallback). */
  hasCarrier?: boolean
  documentLocale?: DocLocale
  ref: string
  status: string
  carrierName: string
  warehouseName: string | null
  dateLabel: string
  parcelsCount: number
  totalCod: number
  currency: string
  qrUrl: string
  /** SVG QR inline — obligatoire pour impression sans réseau. */
  qrSvg?: string
  pages: Array<{
    boxIndex: number
    boxCount: number
    continuation: number
    continuationTotal: number
    orders: Array<{
      ref: string
      customerName: string
      shippingGov: string | null
      total: number
    }>
  }>
}
