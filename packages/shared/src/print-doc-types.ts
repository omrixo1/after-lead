import type { DocLocale } from './print-doc-i18n.js'

/** Print payloads rendered by `print-doc-html.ts` (browser print and server-side PDF). */

/**
 * Label paper. Stored values are historical: A6_THERMAL = 100×150 mm thermal roll (default), A4_1 = one A6 label
 * (105×148 mm) per page, A4_4 = four labels per A4 sheet, ZPL = raw Zebra ZPL (Intigo bordereau; After Lead PDF
 * falls back to 100×150 mm).
 */
export type LabelFormat = 'A6_THERMAL' | 'A4_1' | 'A4_4' | 'ZPL'

export type PrintLineRow = {
  qty: number
  title: string
  unitPrice: number
  lineTotal: number
}

export type PrintLabelRow = {
  orderId: string
  ref: string
  /** Long tracking number: printed as text only. */
  trackingNumber: string
  /** Short code encoded in the barcode and printed under it (« AL1055A »). Absent on older payloads. */
  barcodeCode?: string
  customerName: string
  customerPhone: string
  shippingAddress: string
  shippingCity: string
  shippingGov: string | null
  shippingLocality?: string | null
  /** Repère: printed after the street. */
  shippingLandmark?: string | null
  shippingZip?: string | null
  shippingNotes: string | null
  remark: string | null
  warehouseName?: string | null
  /** Per-order brand sender (multi-boutique); falls back to payload.sender. */
  sender?: {
    name: string
    phone: string
    address: string
    mf: string
    /** Workspace / brand logo (https or data-URL) for the sender block. */
    logo?: string | null
  }
  /** Per-order store name on the label; falls back to payload.storeName. */
  storeName?: string
  packageOpen: boolean
  /** Carrier assigned to the parcel (printed big at the top); falls back to payload.carrierName. */
  carrierName?: string
  /** Carrier logo (absolute URL or data URL) when one is available. */
  carrierLogoUrl?: string | null
  /** Bag format of the parcel (« Pack ×2 », « Unité »), printed next to the amount. */
  bagFormat?: string | null
  isCod: boolean
  currency: string
  shippingFee: number
  discount: number
  /** Channel's name for the discount (« QUANTITY DISCOUNT »…). */
  discountLabel?: string | null
  /** Units of the quantity offer that earned the discount (« Remise (offre 2 unités) »). */
  discountUnits?: number | null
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
  /** The matricule fiscal shows in the Expéditeur block only when true (absent = hidden). */
  showTaxId?: boolean
  decimals: number
  sender: {
    name: string
    phone: string
    address: string
    mf: string
    /** Workspace / brand logo (https or data-URL) for the sender block. */
    logo?: string | null
  }
  labels: PrintLabelRow[]
  createdAt: string
  /** Workspace document language (absent on older payloads = fr). */
  documentLocale?: DocLocale
}

/** WMS pick allocation (location code, oldest stock hint) when the warehouse runs the WMS. */
export type PrintPickingLocation = {
  locationCode?: string | null
  fifoHint?: string | null
}

export type PrintPickingAggregatedRow = PrintPickingLocation & { title: string; sku: string | null; qty: number }

export type PrintPickingOrderRow = {
  ref: string
  customer: string
  warehouseName?: string | null
  lines: Array<PrintPickingLocation & { title: string; qty: number }>
  qrSvg: string | null
  /** Scan URL behind the QR (server legacy renderer only). */
  qrUrl?: string | null
}

export type PrintPickingPayload = {
  type: 'picking'
  warehouseName: string
  /** Distinct warehouses (0 = none, >1 = several); the name is then labelled in the document language. */
  warehouseCount?: number
  documentLocale?: DocLocale
  storeName?: string | null
  generatedAt: string
  aggregated: PrintPickingAggregatedRow[]
  orders: PrintPickingOrderRow[]
  /** Une section par entrepôt quand plusieurs sont impliqués. */
  sections?: Array<{
    warehouseName: string
    aggregated: PrintPickingAggregatedRow[]
    orders: PrintPickingOrderRow[]
  }>
}

export type PrintManifestPayload = {
  type: 'manifest'
  code: string
  /** false = no carrier nor courier (carrierName is then a French fallback). */
  hasCarrier?: boolean
  carrierName: string
  warehouseName: string | null
  pickupDate: string | null
  manifestQrUrl: string
  /** Inline QR of the manifest itself (server-side PDF). */
  manifestQrSvg?: string | null
  rows: Array<{
    ref: string
    tracking: string
    client: string
    phone: string
    governorate: string
    city?: string
    address?: string
    /** Marque (Boutique.name) */
    brand?: string
    cod: string
    qrUrl?: string | null
    /** Inline parcel QR (server-side PDF); adds a QR column when present. */
    qrSvg?: string | null
    /** Physical parcels of the order (manifest only). */
    parcels?: number
  }>
  totalParcels: number
  totalCod: string
  generatedAt: string
  documentLocale?: DocLocale
  /** Sender block: store name, pickup address and phone (where the courier collects, who to call). */
  sender?: { name: string; address: string; phone: string; logo?: string | null }
  /** Present = manifest page (MAN-…): workspace, prepared by, parcel counts and signature boxes. */
  sheet?: {
    storeName: string
    preparedBy: string
    /** Sum of physical parcels (bags) over the rows. */
    totalPieces: number
  }
}

/** QR sheet placed before a carrier-provided label (carrier PDF unchanged). */
export type PrintQrCoverPayload = {
  qrSvg: string
  /** Scan URL behind the QR (server legacy renderer only). */
  qrUrl?: string
  ref: string
  customerName: string
  trackingNumber: string
  documentLocale?: DocLocale
}

/** Server-side rendering only: the browser uses its own time zone. */
export type PrintRenderOptions = { timeZone?: string }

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
