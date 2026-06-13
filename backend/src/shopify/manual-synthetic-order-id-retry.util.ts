import { Prisma } from '@prisma/client'

export const MANUAL_SYNTHETIC_ORDER_ID_MAX_ATTEMPTS = 3

export function isManualSyntheticOrderUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  )
}

/**
 * Allocate a negative synthetic order id, run the create transaction, and retry on
 * `@@unique([shopDomain, syntheticOrderId])` races (storefront / manual COD).
 */
export async function runWithManualSyntheticOrderIdRetry<T>(args: {
  allocate: () => Promise<number>
  run: (syntheticOrderId: number) => Promise<T>
  maxAttempts?: number
}): Promise<{ syntheticOrderId: number; result: T }> {
  const maxAttempts = args.maxAttempts ?? MANUAL_SYNTHETIC_ORDER_ID_MAX_ATTEMPTS
  let lastError: unknown

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const syntheticOrderId = await args.allocate()
    try {
      const result = await args.run(syntheticOrderId)
      return { syntheticOrderId, result }
    } catch (error) {
      lastError = error
      if (
        !isManualSyntheticOrderUniqueViolation(error) ||
        attempt >= maxAttempts - 1
      ) {
        throw error
      }
    }
  }

  throw lastError
}
