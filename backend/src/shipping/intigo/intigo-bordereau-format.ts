/**
 * Map After Lead « Format d’étiquette » → Intigo Partner V3 `format` on
 * POST /api/v3/parcels/bordereau/signed (API 3.4.0).
 *
 *   100×150 thermique (A6_THERMAL) → zebra
 *   A6 / 100×100 (A4_1)           → zebra_100x100
 *   A4 4-up (A4_4)                → a4
 *   ZPL brut (ZPL)                → zpl
 */
export type IntigoBordereauFormat = 'zebra' | 'zebra_100x100' | 'a4' | 'zpl'

export function intigoBordereauFormat(labelFormat: string | null | undefined): IntigoBordereauFormat {
  switch (labelFormat) {
    case 'A4_1':
      return 'zebra_100x100'
    case 'A4_4':
      return 'a4'
    case 'ZPL':
      return 'zpl'
    case 'A6_THERMAL':
    default:
      return 'zebra'
  }
}
