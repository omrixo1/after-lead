import { BadRequestException } from '@nestjs/common'

import { detectTnZone } from '@afterlead/shared'

import { assertDelegationInGovernorate, assertZoneComplete } from './delegation-guard'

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

describe('gouvernorat + délégation are mandatory (assertZoneComplete)', () => {
  it('refuses a missing gouvernorat, a missing délégation, a mismatch and free text', () => {
    expect(refusal(() => assertZoneComplete({ shippingGov: null, shippingCity: 'La Marsa' }))).toMatchObject({
      code: 'ZONE_GOVERNORATE_REQUIRED',
      messageCode: 'orders.confirmZoneRequired',
    })
    expect(refusal(() => assertZoneComplete({ shippingGov: 'Tunis', shippingCity: '' }))).toMatchObject({
      code: 'ZONE_DELEGATION_REQUIRED',
    })
    expect(refusal(() => assertZoneComplete({ shippingGov: 'Tunis', shippingCity: ' - ' }))).toMatchObject({
      code: 'ZONE_DELEGATION_REQUIRED',
    })
    expect(refusal(() => assertZoneComplete({ shippingGov: 'Ariana', shippingCity: 'La Marsa' }))).toMatchObject({
      code: 'DELEGATION_GOVERNORATE_MISMATCH',
    })
    expect(refusal(() => assertZoneComplete({ shippingGov: 'Ariana', shippingCity: 'Ennasr 2' }))).toMatchObject({
      code: 'DELEGATION_NOT_IN_GOVERNORATE',
    })
    expect(refusal(() => assertZoneComplete({ shippingGov: 'Atlantis', shippingCity: 'La Marsa' }))).toMatchObject({
      code: 'ZONE_GOVERNORATE_REQUIRED',
    })
  })

  it('accepts a délégation of the gouvernorat, any spelling', () => {
    for (const z of [
      { shippingGov: 'Tunis', shippingCity: 'La Marsa' },
      { shippingGov: 'tunis', shippingCity: 'la marsa' },
      { shippingGov: 'Ariana', shippingCity: 'Ariana Ville' },
    ]) {
      expect(refusal(() => assertZoneComplete(z))).toBeNull()
    }
  })
})

describe('detectTnZone: only certain matches are prefilled', () => {
  it('reads gouvernorat and délégation, accents and case ignored', () => {
    expect(detectTnZone({ city: 'la marsa', province: 'TUNIS' })).toEqual({ governorate: 'Tunis', delegation: 'La Marsa' })
    expect(detectTnZone({ city: 'Hammam Lif', province: 'Ben Arous' })).toMatchObject({ governorate: 'Ben Arous' })
    expect(detectTnZone({ city: 'La Marsa', province: 'Gouvernorat de Tunis' })).toMatchObject({ governorate: 'Tunis', delegation: 'La Marsa' })
  })

  it('finds a délégation written as a whole part of the address when the city is free text', () => {
    expect(detectTnZone({ city: 'Cité', province: 'Tunis', address1: '12 rue X, La Marsa' })).toEqual({
      governorate: 'Tunis',
      delegation: 'La Marsa',
    })
  })

  it('a délégation of another gouvernorat than the province is never guessed (#1055)', () => {
    expect(detectTnZone({ city: 'La Marsa', province: 'Ariana' })).toEqual({ governorate: 'Ariana', delegation: null })
  })

  it('free text and a gouvernorat name alone leave the délégation empty', () => {
    expect(detectTnZone({ city: 'Ennasr 2', province: 'Ariana' })).toEqual({ governorate: 'Ariana', delegation: null })
    expect(detectTnZone({ city: 'Ariana', province: 'Ariana' })).toEqual({ governorate: 'Ariana', delegation: null })
    expect(detectTnZone({ city: '', province: '' })).toEqual({ governorate: null, delegation: null })
  })

  it('an ambiguous délégation name (several gouvernorats) is not guessed without a gouvernorat', () => {
    expect(detectTnZone({ city: 'Médina', province: '' })).toEqual({ governorate: null, delegation: null })
    // A délégation name that exists once in the list identifies its gouvernorat.
    expect(detectTnZone({ city: 'La Marsa', province: '' })).toEqual({ governorate: 'Tunis', delegation: 'La Marsa' })
  })
})
