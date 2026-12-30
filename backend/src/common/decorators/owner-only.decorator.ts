import { SetMetadata } from '@nestjs/common'

export const OWNER_ONLY_KEY = 'owner_only'

/** Owner-only tenant action. `reason` is required so the lint can explain the exception. */
export const OwnerOnly = (reason: string) => SetMetadata(OWNER_ONLY_KEY, reason)
