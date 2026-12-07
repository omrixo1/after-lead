import { describe, expect, it } from 'vitest'

import { ApiError } from '@/lib/api'

import { isOrderChangedByOtherError } from './confirmation-outcome-errors'

describe('isOrderChangedByOtherError', () => {
  it('detects confirmation.orderChangedByOther on 409', () => {
    expect(
      isOrderChangedByOtherError(
        new ApiError(409, 'conflict', { messageCode: 'confirmation.orderChangedByOther' }),
      ),
    ).toBe(true)
  })

  it('ignores other 409 codes', () => {
    expect(isOrderChangedByOtherError(new ApiError(409, 'x', { messageCode: 'orders.statusChanged' }))).toBe(
      false,
    )
  })
})