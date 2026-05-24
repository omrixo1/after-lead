import type { Request } from 'express'

export function getClientIp(req: Request): string | undefined {
  const fwd = req.headers['x-forwarded-for']
  const ipFromFwd =
    typeof fwd === 'string'
      ? fwd.split(',')[0]?.trim()
      : Array.isArray(fwd)
        ? fwd[0]
        : undefined
  return ipFromFwd ?? req.ip ?? req.socket?.remoteAddress ?? undefined
}
