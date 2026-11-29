import { BadRequestException } from '@nestjs/common'

import { assertDelegationInGovernorate } from './delegation-guard'

function refusal(fn: () => void) {
  try {
    fn()
  } catch (e) {
    expect(e).toBeInstanceOf(BadRequestException)
    return (e as BadRequestException).getResponse() as { code: string; message: string; messageCode: string }
  }
  return null
}

describe('délégation must belong to the gouvernorat', () => {
  it('refuses a délégation of another gouvernorat (#1055: La Marsa under Ariana)', () => {
    const r = refusal(() => assertDelegationInGovernorate({ shippingGov: 'Ariana', shippingCity: 'La Marsa' }))
    expect(r).toMatchObject({ code: 'DELEGATION_GOVERNORATE_MISMATCH', messageCode: 'orders.delegationOtherGovernorate' })
    expect(r!.message).toContain('Tunis')
  })

  it('refuses free text that is not a délégation of the gouvernorat', () => {
    const r = refusal(() => assertDelegationInGovernorate({ shippingGov: 'Ariana', shippingCity: 'Ennasr 2' }))
    expect(r).toMatchObject({ code: 'DELEGATION_NOT_IN_GOVERNORATE' })
  })

  it('accepts the list, any spelling, a blank délégation or an unknown gouvernorat', () => {
    for (const next of [
      { shippingGov: 'Tunis', shippingCity: 'La Marsa' },
      { shippingGov: 'tunis', shippingCity: 'la marsa' },
      { shippingGov: 'Ariana', shippingCity: 'Ariana Ville' },
      { shippingGov: 'Ariana', shippingCity: '' },
      { shippingGov: null, shippingCity: 'La Marsa' },
    ]) {
      expect(refusal(() => assertDelegationInGovernorate(next))).toBeNull()
    }
  })

  it('an unchanged zone is never re-checked (old imported free text stays editable)', () => {
    const before = { shippingGov: 'Ariana', shippingCity: 'La Marsa' }
    expect(refusal(() => assertDelegationInGovernorate({ ...before }, before))).toBeNull()
    expect(refusal(() => assertDelegationInGovernorate({ shippingGov: 'Ariana', shippingCity: 'La Marsa ' }, before))).toBeNull()
    expect(refusal(() => assertDelegationInGovernorate({ shippingGov: 'Tunis', shippingCity: 'La Marsa' }, before))).toBeNull()
    expect(refusal(() => assertDelegationInGovernorate({ shippingGov: 'Ben Arous', shippingCity: 'La Marsa' }, before))).not.toBeNull()
  })
})
