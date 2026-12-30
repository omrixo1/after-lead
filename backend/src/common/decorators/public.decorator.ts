import { SetMetadata } from '@nestjs/common'

export const IS_PUBLIC_KEY = 'isPublic'

/** Ignore JWT guard et ApiKeyGuard (ex. POST /auth/login). `reason` is optional for existing call sites. */
export const Public = (_reason?: string) => SetMetadata(IS_PUBLIC_KEY, true)
