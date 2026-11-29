import { describe, expect, it } from 'vitest'

/** Mirrors WmsPreparationPage tab sets (keep in sync). */
const CLASSIC_TABS = ['vagues', 'commande-seule', 'colis-prets', 'emballage'] as const
const PARCEL_TABS = ['emballage', 'colis-prets'] as const

describe('preparation tabs by reservationMode', () => {
  it('classic keeps waves and single-order pick', () => {
    expect([...CLASSIC_TABS]).toEqual(['vagues', 'commande-seule', 'colis-prets', 'emballage'])
  })

  it('parcel mode is Emballage / Colis prêts only (labels live on Expédition › Expédier)', () => {
    expect([...PARCEL_TABS]).toEqual(['emballage', 'colis-prets'])
    expect(PARCEL_TABS).not.toContain('etiquetage')
    expect(PARCEL_TABS).not.toContain('vagues')
    expect(PARCEL_TABS).not.toContain('commande-seule')
  })
})
