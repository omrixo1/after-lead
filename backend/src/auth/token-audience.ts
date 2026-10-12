/** Audience JWT — sépare tokens marchand et Super Admin. */
export const TOKEN_AUDIENCE_APP = 'app' as const
export const TOKEN_AUDIENCE_ADMIN = 'admin' as const

export type TokenAudience = typeof TOKEN_AUDIENCE_APP | typeof TOKEN_AUDIENCE_ADMIN

export function isTokenAudience(value: unknown): value is TokenAudience {
  return value === TOKEN_AUDIENCE_APP || value === TOKEN_AUDIENCE_ADMIN
}
