import { isApiMessageCode } from '@afterlead/shared'

import { ApiError } from '@/lib/api'
import type { ApiMessageSource } from '@/lib/api-text'

export function isOrderChangedByOtherError(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.status !== 409) return false
  const body = err.body as ApiMessageSource | null | undefined
  return isApiMessageCode(body?.messageCode) && body.messageCode === 'confirmation.orderChangedByOther'
}

export function isLockConflictError(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.status !== 409 || isOrderChangedByOtherError(err)) return false
  const body = err.body as { messageCode?: unknown } | null | undefined
  return (
    body?.messageCode === 'confirmation.orderTakenBy' ||
    body?.messageCode === 'confirmation.orderTakenByOther' ||
    body?.messageCode === 'confirmation.orderReleasedBy'
  )
}

const PINNED_LOCK_REJECT_CODES = new Set([
  'confirmation.orderTakenBy',
  'confirmation.orderTakenByOther',
  'confirmation.orderReleasedBy',
  'confirmation.notLockedByYou',
  'confirmation.orderLockedByOther',
])

/** Lock-conflict 409 on a pinned search card. Match the error code, never the message text. */
export function isPinnedLockRejectError(err: unknown): boolean {
  if (!(err instanceof ApiError) || err.status !== 409) return false
  const body = err.body as { messageCode?: unknown } | null | undefined
  return typeof body?.messageCode === 'string' && PINNED_LOCK_REJECT_CODES.has(body.messageCode)
}

export function lockTakenNameFromError(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null
  const body = err.body as { messageParams?: { name?: unknown }; message?: unknown } | null | undefined
  const named = body?.messageParams?.name
  if (typeof named === 'string' && named.trim()) return named.trim()
  const message = typeof body?.message === 'string' ? body.message : err.message
  const match = /(?:reprise par|libérée par|taken by|released by|استلم(?: الطلب)?|حرّر)\s+(.+?)(?:\s+à|\s+at|\s+—|$)/i.exec(message)
  return match?.[1]?.trim() || null
}

export function missingPermissionFromError(err: unknown): string | null {
  if (!(err instanceof ApiError) || err.status !== 403) return null
  const body = err.body as { messageParams?: { key?: unknown }; message?: unknown } | null | undefined
  const keyed = body?.messageParams?.key
  if (typeof keyed === 'string' && keyed.trim()) return keyed.trim()
  const message = typeof body?.message === 'string' ? body.message : err.message
  const match = /\(([^)]+)\)/.exec(message)
  return match?.[1]?.trim() || null
}
