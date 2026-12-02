import type { DocumentLocale } from '../tenant/document-locale'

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
  shippingLocality?: string | null
  shippingLandmark?: string | null
  shippingZip?: string | null
  shippingNotes: string | null
  remark: string | null
  /** Entrepôt de la commande (affiché sur l'étiquette). */
  warehouseName: string | null
  sender?: {
    name: string
    phone: string
    address: string
    mf: string
    logo?: string | null
  }
  packageOpen: boolean
  isCod: boolean
  currency: string
  shippingFee: number
  discount: number
  /** Channel's name for the discount (« QUANTITY DISCOUNT »…). */
  discountLabel?: string | null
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
  /** The matricule fiscal shows in the Expéditeur block only when true. */
  showTaxId?: boolean
  decimals: number
  sender: {
    name: string
    phone: string
    address: string
    mf: string
    logo?: string | null
  }
  labels: PrintLabelRow[]
  createdAt: string
  documentLocale: DocumentLocale
}

/** WMS pick allocation (emplacement + indice FIFO) quand l’entrepôt utilise le WMS. */
type PickingLocation = { locationCode?: string | null; fifoHint?: string | null }

type PickingOrderRow = {
  ref: string
  customer: string
  /** Entrepôt de la commande. */
  warehouseName: string | null
  lines: Array<PickingLocation & { title: string; qty: number }>
  qrSvg: string | null
}

export type PrintPickingPayload = {
  type: 'picking'
  warehouseName: string
  /** Entrepôts distincts (0 = aucun, >1 = plusieurs) ; le client libelle selon documentLocale. */
  warehouseCount: number
  documentLocale: DocumentLocale
  /** Nom commercial Entreprise (en-tête). */
  storeName?: string | null
  generatedAt: string
  aggregated: Array<PickingLocation & { title: string; sku: string | null; qty: number }>
  orders: PickingOrderRow[]
  /** Une section par entrepôt impliqué (triées par entrepôt). */
  sections: Array<{
    warehouseName: string
    aggregated: Array<PickingLocation & { title: string; sku: string | null; qty: number }>
    orders: PickingOrderRow[]
  }>
}
