import { SetMetadata } from '@nestjs/common'

export const IS_PUBLIC_KEY = 'isPublic'

/** Ignore JWT guard et ApiKeyGuard (ex. POST /auth/login). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true)
