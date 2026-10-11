import type { Request } from 'express'

export type RequestWithRawBody = Request & {
  rawBody?: Buffer
}

export function rawBodyUtf8(req: RequestWithRawBody): string | undefined {
  const buf = req.rawBody
  if (!buf || !Buffer.isBuffer(buf) || buf.length === 0) return undefined
  return buf.toString('utf8')
}
