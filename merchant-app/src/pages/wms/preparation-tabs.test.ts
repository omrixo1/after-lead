import { describe, expect, it } from 'vitest'

import { PREP_CLASSIC_TABS, PREP_PARCEL_TABS } from '@/lib/nav-config'

describe('preparation tabs by reservationMode', () => {
  it('classic keeps waves and single-order pick', () => {
    expect(PREP_CLASSIC_TABS.map((tab) => tab.id)).toEqual(['vagues', 'commande-seule', 'colis-prets', 'emballage'])
  })

  it('parcel mode is Emballage / Colis prêts only (labels live on Expédition › Expédier)', () => {
    const ids = PREP_PARCEL_TABS.map((tab) => tab.id)
    expect(ids).toEqual(['emballage', 'colis-prets'])
    expect(ids).not.toContain('etiquetage')
    expect(ids).not.toContain('vagues')
    expect(ids).not.toContain('commande-seule')
  })
})
