import { OrderStatus } from '@prisma/client'

import {
  isCallScreenLockKeepable,
  isStatusDueNow,
  isStillInConfirmationStage,
  scheduledLaterWhere,
} from './confirmation-claimable'

describe('confirmation-claimable', () => {
  const now = new Date('2026-06-15T12:00:00.000Z')

  it('POSTPONED + null callbackAt is due now', () => {
    expect(
      isStatusDueNow({ status: OrderStatus.POSTPONED, callbackAt: null }, now),
    ).toBe(true)
  })

  it('POSTPONED + past callbackAt is due now', () => {
    expect(
      isStatusDueNow(
        { status: OrderStatus.POSTPONED, callbackAt: new Date('2026-06-15T11:00:00.000Z') },
        now,
      ),
    ).toBe(true)
  })

  it('POSTPONED + future callbackAt is not due', () => {
    expect(
      isStatusDueNow(
        { status: OrderStatus.POSTPONED, callbackAt: new Date('2026-06-15T14:00:00.000Z') },
        now,
      ),
    ).toBe(false)
  })

  it('PENDING + null callbackAt is due now', () => {
    expect(isStatusDueNow({ status: OrderStatus.PENDING, callbackAt: null }, now)).toBe(true)
  })

  it('needsReview blocks due', () => {
    expect(
      isStatusDueNow(
        {
          status: OrderStatus.POSTPONED,
          callbackAt: null,
          needsReviewAt: new Date(),
        },
        now,
      ),
    ).toBe(false)
  })

  it('confirmation stage ignores a future callback', () => {
    expect(isStillInConfirmationStage({ status: OrderStatus.POSTPONED })).toBe(true)
    expect(isStillInConfirmationStage({ status: OrderStatus.PENDING })).toBe(true)
    expect(isStillInConfirmationStage({ status: OrderStatus.UNREACHABLE })).toBe(true)
    expect(isStillInConfirmationStage({ status: OrderStatus.CONFIRMED })).toBe(false)
    expect(isStillInConfirmationStage({ status: OrderStatus.CANCELLED })).toBe(false)
  })

  it('call-screen lock stays on a future callback and on a held recall-before-ship', () => {
    expect(
      isCallScreenLockKeepable({
        status: OrderStatus.POSTPONED,
      }),
    ).toBe(true)
    expect(
      isCallScreenLockKeepable({
        status: OrderStatus.CONFIRMED,
        deliveryNotBefore: new Date('2026-06-20T12:00:00.000Z'),
        scheduleReleasedAt: null,
        recallBeforeShip: true,
      }),
    ).toBe(true)
    expect(isCallScreenLockKeepable({ status: OrderStatus.CONFIRMED })).toBe(false)
  })

  it('scheduledLaterWhere requires future callbackAt', () => {
    const where = scheduledLaterWhere(now)
    expect(where).toMatchObject({
      status: { in: [OrderStatus.PENDING, OrderStatus.POSTPONED] },
      callbackAt: { gt: now },
    })
  })
})
