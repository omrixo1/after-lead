import { NotFoundException } from '@nestjs/common'

import { assertInternalDeliveryOn, isInternalDeliveryEnabled } from './feature-flags'

describe('FEATURE_INTERNAL_DELIVERY', () => {
  const prev = process.env.FEATURE_INTERNAL_DELIVERY

  afterEach(() => {
    if (prev === undefined) delete process.env.FEATURE_INTERNAL_DELIVERY
    else process.env.FEATURE_INTERNAL_DELIVERY = prev
  })

  it('defaults to false when unset', () => {
    delete process.env.FEATURE_INTERNAL_DELIVERY
    expect(isInternalDeliveryEnabled()).toBe(false)
  })

  it.each(['false', '0', 'off', 'no', ''])('disabled for %j', (v) => {
    process.env.FEATURE_INTERNAL_DELIVERY = v
    expect(isInternalDeliveryEnabled()).toBe(false)
  })

  it.each(['true', '1', 'yes', 'on', 'TRUE'])('enabled for %j', (v) => {
    process.env.FEATURE_INTERNAL_DELIVERY = v
    expect(isInternalDeliveryEnabled()).toBe(true)
  })

  it('assertInternalDeliveryOn → 404 when off', () => {
    process.env.FEATURE_INTERNAL_DELIVERY = 'false'
    expect(() => assertInternalDeliveryOn()).toThrow(NotFoundException)
  })
})
