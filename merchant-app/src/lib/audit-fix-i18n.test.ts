import { describe, expect, it } from 'vitest'

import { AUDIT_FIX_I18N } from './audit-fix-messages'

describe('AUDIT_FIX_I18N', () => {
  it('keeps FR / EN / AR key parity', () => {
    const fr = Object.keys(AUDIT_FIX_I18N.fr).sort()
    expect(Object.keys(AUDIT_FIX_I18N.en).sort()).toEqual(fr)
    expect(Object.keys(AUDIT_FIX_I18N.ar).sort()).toEqual(fr)
  })

  it('covers sender, unreleased, receiving and kit copy', () => {
    expect(AUDIT_FIX_I18N.fr['sender.missing']).toBe('Adresse d’expédition manquante')
    expect(AUDIT_FIX_I18N.fr['sender.banner']).toBe(
      'Adresse d’expédition manquante — nécessaire pour les étiquettes',
    )
    expect(AUDIT_FIX_I18N.fr['prep.toTransmit']).toBe('À transmettre')
    expect(AUDIT_FIX_I18N.fr['orders.unreleased.chip']).toBe('Non transmises')
    expect(AUDIT_FIX_I18N.fr['addProduct.kit']).toContain('{n}')
  })
})
