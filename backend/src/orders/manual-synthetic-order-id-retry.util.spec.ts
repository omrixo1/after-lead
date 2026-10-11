import { Prisma } from '@prisma/client'

import {
  isManualSyntheticOrderUniqueViolation,
  runWithManualSyntheticOrderIdRetry,
} from './manual-synthetic-order-id-retry.util'

function uniqueViolation(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError(
    'Unique constraint failed on the fields: (`shopDomain`,`syntheticOrderId`)',
    { code: 'P2002', clientVersion: '6.0.0' },
  )
}

describe('isManualSyntheticOrderUniqueViolation', () => {
  it('detects Prisma P2002', () => {
    expect(isManualSyntheticOrderUniqueViolation(uniqueViolation())).toBe(true)
    expect(isManualSyntheticOrderUniqueViolation(new Error('other'))).toBe(false)
  })
})

describe('runWithManualSyntheticOrderIdRetry', () => {
  it('concurrent allocations resolve to distinct IDs after unique violation retry', async () => {
    const reserved = new Set<number>()
    let dbMin: number | null = null

    const allocate = async (): Promise<number> => {
      await new Promise((resolve) => setImmediate(resolve))
      return dbMin == null ? -1 : dbMin - 1
    }

    const run = async (syntheticOrderId: number): Promise<number> => {
      await new Promise((resolve) => setImmediate(resolve))
      if (reserved.has(syntheticOrderId)) {
        throw uniqueViolation()
      }
      reserved.add(syntheticOrderId)
      if (dbMin == null || syntheticOrderId < dbMin) {
        dbMin = syntheticOrderId
      }
      return syntheticOrderId
    }

    const [first, second] = await Promise.all([
      runWithManualSyntheticOrderIdRetry({ allocate, run }),
      runWithManualSyntheticOrderIdRetry({ allocate, run }),
    ])

    expect(first.syntheticOrderId).toBe(-1)
    expect(second.syntheticOrderId).toBe(-2)
    expect(first.syntheticOrderId).not.toBe(second.syntheticOrderId)
    expect(reserved).toEqual(new Set([-1, -2]))
  })

  it('rethrows after max attempts', async () => {
    const allocate = jest.fn(async () => -1)
    const run = jest.fn(async () => {
      throw uniqueViolation()
    })

    await expect(
      runWithManualSyntheticOrderIdRetry({
        allocate,
        run,
        maxAttempts: 3,
      }),
    ).rejects.toThrow('Unique constraint failed')

    expect(allocate).toHaveBeenCalledTimes(3)
    expect(run).toHaveBeenCalledTimes(3)
  })
})
