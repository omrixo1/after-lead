import { NotFoundException } from '@nestjs/common'

import { assertInternalDeliveryOn } from '../common/feature-flags'

describe('courier routes gated by FEATURE_INTERNAL_DELIVERY', () => {
  const prev = process.env.FEATURE_INTERNAL_DELIVERY

  afterEach(() => {
    if (prev === undefined) delete process.env.FEATURE_INTERNAL_DELIVERY
    else process.env.FEATURE_INTERNAL_DELIVERY = prev
  })

  it('throws NotFoundException when flag off (default)', () => {
    process.env.FEATURE_INTERNAL_DELIVERY = 'false'
    expect(() => assertInternalDeliveryOn()).toThrow(NotFoundException)
  })

  it('allows when flag on', () => {
    process.env.FEATURE_INTERNAL_DELIVERY = 'true'
    expect(() => assertInternalDeliveryOn()).not.toThrow()
  })
})
