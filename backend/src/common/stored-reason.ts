import type { Prisma } from '@prisma/client'
import { storedReasonCodeFields } from '@afterlead/shared'

export { storedReason } from '@afterlead/shared'

/** `reason` + its `reasonCode` / `reasonParams` when it is a known system reason (free text: code null). */
export function reasonWithCode(reason: string | null | undefined): {
  reason: string | null
  reasonCode: string | null
  reasonParams?: Prisma.InputJsonValue
} {
  const { reasonCode, reasonParams } = storedReasonCodeFields(reason)
  return {
    reason: reason ?? null,
    reasonCode: reasonCode ?? null,
    ...(reasonParams ? { reasonParams } : {}),
  }
}
