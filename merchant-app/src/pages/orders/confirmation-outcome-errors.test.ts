import { describe, expect, it } from 'vitest'

import { ApiError } from '@/lib/api'

import {
  isLockConflictError,
  isOrderChangedByOtherError,
  isPinnedLockRejectError,
  lockTakenNameFromError,
  missingPermissionFromError,
} from './confirmation-outcome-errors'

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

describe('call-screen outcome failures', () => {
  it('reads the holder name from a lock 409', () => {
    const err = new ApiError(409, 'Commande reprise par Tasnim', {
      message: 'Commande reprise par Tasnim',
      messageCode: 'confirmation.orderTakenBy',
      messageParams: { name: 'Tasnim' },
    })
    expect(isLockConflictError(err)).toBe(true)
    expect(lockTakenNameFromError(err)).toBe('Tasnim')
  })

  it('treats a supervisor release as a lock conflict with the same server text', () => {
    const err = new ApiError(409, 'Commande libérée par Samir — passez à la suivante', {
      message: 'Commande libérée par Samir — passez à la suivante',
      messageCode: 'confirmation.orderReleasedBy',
      messageParams: { name: 'Samir' },
    })
    expect(isLockConflictError(err)).toBe(true)
    expect(lockTakenNameFromError(err)).toBe('Samir')
  })

  it('does not treat the agent’s own missing lock as a takeover', () => {
    const err = new ApiError(409, 'Commande non verrouillée par vous', {
      message: 'Commande non verrouillée par vous',
      messageCode: 'confirmation.notLockedByYou',
    })
    expect(isLockConflictError(err)).toBe(false)
    expect(isPinnedLockRejectError(err)).toBe(true)
  })

  it('treats only lock 409 codes as a pinned lock reject', () => {
    expect(
      isPinnedLockRejectError(
        new ApiError(409, 'Commande reprise par Sami', {
          messageCode: 'confirmation.orderTakenBy',
          messageParams: { name: 'Sami' },
        }),
      ),
    ).toBe(true)
    expect(
      isPinnedLockRejectError(
        new ApiError(409, 'Commande verrouillée par un autre agent', {
          messageCode: 'confirmation.orderLockedByOther',
        }),
      ),
    ).toBe(true)
    expect(
      isPinnedLockRejectError(
        new ApiError(409, 'Commande modifiée — rechargée', {
          messageCode: 'confirmation.orderChangedByOther',
        }),
      ),
    ).toBe(false)
    expect(
      isPinnedLockRejectError(new ApiError(409, 'Commande reprise par Sami', { message: 'Commande reprise par Sami' })),
    ).toBe(false)
  })

  it('reads the missing permission key from a 403', () => {
    const err = new ApiError(403, 'Vous n’avez pas la permission requise (confirmation.act).', {
      message: 'Vous n’avez pas la permission requise (confirmation.act).',
      messageParams: { key: 'confirmation.act' },
    })
    expect(missingPermissionFromError(err)).toBe('confirmation.act')
  })
})
