import { randomBytes } from 'crypto'
import type { NextFunction, Request, Response } from 'express'

export const REQUEST_ID_HEADER = 'x-request-id'

export type RequestWithId = Request & { requestId?: string }

/** Short opaque id for user-facing refs (e.g. a1b2c3d4). */
export function createRequestId(): string {
  return randomBytes(4).toString('hex')
}

export function requestIdMiddleware(
  req: RequestWithId,
  res: Response,
  next: NextFunction,
) {
  const incoming = req.headers[REQUEST_ID_HEADER]
  const id =
    typeof incoming === 'string' && /^[a-zA-Z0-9_-]{6,64}$/.test(incoming)
      ? incoming
      : createRequestId()
  req.requestId = id
  res.setHeader(REQUEST_ID_HEADER, id)
  next()
}

export function getRequestId(req: { requestId?: string } | undefined): string {
  return req?.requestId || createRequestId()
}
