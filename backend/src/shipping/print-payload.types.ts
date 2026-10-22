import type { LabelFormatKey } from './carrier/carrier.types'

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
  /** Entrepôt de la commande (affiché sur le bordereau). */
  warehouseName: string | null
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
  qrUrl: string
  dateLabel: string
}

export type PrintLabelsPayload = {
  type: 'labels'
  labelFormat: LabelFormatKey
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
}

export type PrintPickingPayload = {
  type: 'picking'
  warehouseName: string
  /** Nom commercial Entreprise (en-tête). */
  storeName?: string | null
  generatedAt: string
  aggregated: Array<{ title: string; sku: string | null; qty: number }>
  orders: Array<{
    ref: string
    customer: string
    /** Entrepôt de la commande. */
    warehouseName: string | null
    lines: Array<{ title: string; qty: number }>
    qrSvg: string | null
  }>
  /** Une section par entrepôt impliqué (triées par entrepôt). */
  sections: Array<{
    warehouseName: string
    aggregated: Array<{ title: string; sku: string | null; qty: number }>
    orders: Array<{
      ref: string
      customer: string
      warehouseName: string | null
      lines: Array<{ title: string; qty: number }>
      qrSvg: string | null
    }>
  }>
}
