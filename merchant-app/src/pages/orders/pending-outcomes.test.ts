import { describe, expect, it } from 'vitest'

import { ApiError, NETWORK_ERROR_STATUS } from '@/lib/api'
import type { PendingOutcomeItem } from '@/lib/confirmation-api'

import {
  abandonPendingOutcome,
  classifyOutcomeError,
  nextPendingOutcome,
  recordOutcomeAttemptError,
  retryPendingOutcome,
} from './pending-outcomes'

const item = (id: string, over: Partial<PendingOutcomeItem> = {}): PendingOutcomeItem => ({
  id,
  clientMutationId: `m-${id}`,
  orderId: `o-${id}`,
  body: { outcome: 'confirmed', skipNext: true, clientMutationId: `m-${id}` },
  savedAt: '2026-12-07T00:00:00.000Z',
  ...over,
})

describe('classifyOutcomeError', () => {
  it('no answer / unreachable / 408 / 429 → network (kept, retried on demand)', () => {
    expect(classifyOutcomeError(new ApiError(NETWORK_ERROR_STATUS, 'down'))).toBe('network')
    expect(classifyOutcomeError(new ApiError(503, 'unavailable'))).toBe('network')
    expect(classifyOutcomeError(new ApiError(408, 'timeout'))).toBe('network')
    expect(classifyOutcomeError(new ApiError(429, 'slow down'))).toBe('network')
    expect(classifyOutcomeError(new TypeError('Failed to fetch'))).toBe('network')
  })

  it('4xx (noReadyParcel, validation, conflict) → rejected; 500 → server', () => {
    expect(classifyOutcomeError(new ApiError(400, 'noReadyParcel'))).toBe('rejected')
    expect(classifyOutcomeError(new ApiError(422, 'validation'))).toBe('rejected')
    expect(classifyOutcomeError(new ApiError(409, 'conflict'))).toBe('rejected')
    expect(classifyOutcomeError(new ApiError(500, 'boom'))).toBe('server')
  })
})

describe('pending outcome queue', () => {
  it('a 4xx leaves the item in the queue as failed, with the reason, and the sync moves on to the next one', () => {
    const queue = [item('a'), item('b')]
    const after = recordOutcomeAttemptError(queue, 'a', 'rejected', 'Aucun colis prêt (x1)')
    expect(after[0]).toMatchObject({ status: 'failed', lastError: 'Aucun colis prêt (x1)', retryCount: 1 })
    expect(after).toHaveLength(2)
    expect(nextPendingOutcome(after)?.id).toBe('b')
  })

  it('a failed item is never picked again by itself: only « Réessayer » sends it once more', () => {
    let queue = recordOutcomeAttemptError([item('a')], 'a', 'rejected', 'validation')
    expect(nextPendingOutcome(queue)).toBeUndefined()
    queue = retryPendingOutcome(queue, 'a')
    expect(nextPendingOutcome(queue)?.id).toBe('a')
    queue = recordOutcomeAttemptError(queue, 'a', 'rejected', 'validation')
    expect(queue[0]).toMatchObject({ status: 'failed', retryCount: 2 })
    expect(nextPendingOutcome(queue)).toBeUndefined()
  })

  it('a network error keeps the item pending and counts the attempt', () => {
    const queue = recordOutcomeAttemptError([item('a', { retryCount: 2 })], 'a', 'network', 'Réseau indisponible')
    expect(queue[0]).toMatchObject({ status: 'pending', retryCount: 3, lastError: 'Réseau indisponible' })
    expect(nextPendingOutcome(queue)?.id).toBe('a')
  })

  it('« Abandonner » removes only that item', () => {
    expect(abandonPendingOutcome([item('a'), item('b')], 'a').map((i) => i.id)).toEqual(['b'])
  })
})
