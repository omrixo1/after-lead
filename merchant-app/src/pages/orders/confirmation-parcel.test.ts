import { describe, expect, it } from 'vitest'

import type { StockLinePreview, StockPreviewResult } from '@/lib/inventory-api'

import { parcelCheckPending, parcelConfirmState } from './confirmation-parcel'

const line = (over: Partial<StockLinePreview>): StockLinePreview => ({
  index: 0,
  variantId: 'v1',
  mappingStatus: 'MAPPED',
  tone: 'green',
  available: 1,
  need: 1,
  reorderPoint: null,
  label: 'Colis prêts',
  ...over,
})
const preview = (over: Partial<StockPreviewResult>): StockPreviewResult => ({
  lines: [line({})],
  willAwaitStock: false,
  allowConfirmUnmapped: false,
  reservationMode: 'PARCEL_ONLY',
  allowConfirmWithoutParcel: false,
  ...over,
})

describe('parcelConfirmState', () => {
  it('is null outside parcel mode and while the preview is loading', () => {
    expect(parcelConfirmState(null)).toBeNull()
    expect(parcelConfirmState(preview({ reservationMode: 'SHELF' }))).toBeNull()
  })

  it('a ready bag: green « Colis prêt », nothing blocked', () => {
    expect(parcelConfirmState(preview({}))).toEqual({ ready: true, formats: '', blocked: false })
  })

  it('no ready bag, setting OFF: blocked, and the format is the units asked (x2)', () => {
    const state = parcelConfirmState(preview({ lines: [line({ tone: 'red', available: 0, units: 2 })], willAwaitStock: true }))
    expect(state).toEqual({ ready: false, formats: 'x2', blocked: true })
  })

  it('no ready bag, setting ON: the badge says so but Confirmer stays enabled', () => {
    const state = parcelConfirmState(
      preview({ allowConfirmWithoutParcel: true, lines: [line({ tone: 'red', available: 0, units: 3 })] }),
    )
    expect(state).toEqual({ ready: false, formats: 'x3', blocked: false })
  })

  it('lists each missing format once, and ignores unlinked lines', () => {
    const state = parcelConfirmState(
      preview({
        lines: [
          line({ index: 0, tone: 'red', units: 1 }),
          line({ index: 1, tone: 'red', units: 2 }),
          line({ index: 2, tone: 'red', units: 2 }),
          line({ index: 3, tone: 'red', mappingStatus: 'UNMAPPED', label: 'Non lié' }),
          line({ index: 4, tone: 'green', units: 3 }),
        ],
      }),
    )
    expect(state?.formats).toBe('x1, x2')
  })

  it('falls back to the line quantity when the API sends no units', () => {
    expect(parcelConfirmState(preview({ lines: [line({ tone: 'red', need: 4 })] }))?.formats).toBe('x4')
  })
})

describe('parcelCheckPending (Confirmer never enabled for a moment)', () => {
  const base = { hasLines: true, previewFor: 'o1|a', currentKey: 'o2|a', strictParcel: true as boolean | null }

  it('pending while the preview belongs to another card, in strict parcel mode or before any preview', () => {
    expect(parcelCheckPending(base)).toBe(true)
    expect(parcelCheckPending({ ...base, strictParcel: null, previewFor: null })).toBe(true)
  })

  it('done once the preview matches the card; never pending in a non-strict workspace or without lines', () => {
    expect(parcelCheckPending({ ...base, previewFor: 'o2|a' })).toBe(false)
    expect(parcelCheckPending({ ...base, strictParcel: false })).toBe(false)
    expect(parcelCheckPending({ ...base, hasLines: false })).toBe(false)
  })
})
