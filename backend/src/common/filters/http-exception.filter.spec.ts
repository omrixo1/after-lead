import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
} from '@nestjs/common'

import { ServiceUnavailableException } from '@nestjs/common'

import { apiMessage } from '../api-text'
import { GlobalHttpExceptionFilter } from './http-exception.filter'
import type { RequestWithId } from '../request-id'

function mockHost(req: Partial<RequestWithId> = {}, opts?: { headersSent?: boolean }) {
  const json = jest.fn()
  const send = jest.fn()
  const type = jest.fn().mockReturnValue({ send })
  const status = jest.fn().mockReturnValue({ json, type, send })
  const setHeader = jest.fn()
  const response = { status, setHeader, headersSent: opts?.headersSent ?? false }
  const request = {
    method: 'GET',
    url: '/test',
    headers: {},
    query: {},
    requestId: 'abc12345',
    ...req,
  }
  return {
    host: {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    } as never,
    json,
    send,
    type,
    status,
    setHeader,
  }
}

describe('GlobalHttpExceptionFilter', () => {
  const filter = new GlobalHttpExceptionFilter()

  it('coded messages: translated in the request language, code passed through', () => {
    for (const [lang, expected] of [
      ['en-US,en;q=0.9', 'Printing is temporarily unavailable, please retry.'],
      ['ar', 'الطباعة غير متاحة مؤقتًا، يرجى إعادة المحاولة.'],
      ['', 'L’impression est temporairement indisponible, veuillez réessayer.'],
    ] as const) {
      const { host, json, status } = mockHost({ headers: { 'accept-language': lang } } as never)
      filter.catch(new ServiceUnavailableException(apiMessage('print.unavailable')), host)
      expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE)
      expect(json.mock.calls[0][0]).toMatchObject({
        message: expected,
        messageCode: 'print.unavailable',
      })
    }
  })

  it('database unreachable → 503 « Serveur momentanément indisponible » + Retry-After, never 500/401', () => {
    const { Prisma } = jest.requireActual('@prisma/client')
    for (const err of [
      new Prisma.PrismaClientInitializationError("Can't reach database server at `pooler:6543`", '6.19.3', 'P1001'),
      new Prisma.PrismaClientKnownRequestError('Timed out fetching a new connection from the connection pool', {
        code: 'P2024',
        clientVersion: '6.19.3',
      }),
      new Prisma.PrismaClientKnownRequestError('Server has closed the connection.', { code: 'P1017', clientVersion: '6.19.3' }),
    ]) {
      const { host, json, status, setHeader } = mockHost()
      filter.catch(err, host)
      expect(status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE)
      expect(setHeader).toHaveBeenCalledWith('Retry-After', '2')
      expect(json.mock.calls[0][0]).toMatchObject({
        code: 'SERVICE_UNAVAILABLE',
        message: 'Serveur momentanément indisponible',
      })
    }
  })

  it('a query error that is not a connection problem stays a 500', () => {
    const { Prisma } = jest.requireActual('@prisma/client')
    const { host, status } = mockHost()
    filter.catch(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: '6.19.3' }),
      host,
    )
    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR)
  })

  it('returns safe payload with requestId and no stack/paths', () => {
    const { host, json, status } = mockHost()
    const err = new Error(
      'ENOENT: no such file or directory, open \'/Users/mac/Desktop/ERP/backend/src/secret.json\'\n    at Object.openSync (node:fs:1:1)',
    )
    filter.catch(err, host)
    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR)
    const body = json.mock.calls[0][0] as Record<string, unknown>
    expect(body.requestId).toBe('abc12345')
    expect(body.code).toBe('INTERNAL_ERROR')
    expect(String(body.message)).not.toMatch(/\/Users\//)
    expect(String(body.message)).not.toMatch(/ENOENT/)
    expect(JSON.stringify(body)).not.toMatch(/node:fs/)
    expect(body).not.toHaveProperty('stack')
  })

  it('maps HttpException codes without leaking internals', () => {
    const { host, json, status } = mockHost()
    filter.catch(
      new HttpException(
        { code: 'AI_QUOTA_EXCEEDED', message: 'quota' },
        HttpStatus.TOO_MANY_REQUESTS,
      ),
      host,
    )
    expect(status).toHaveBeenCalledWith(HttpStatus.TOO_MANY_REQUESTS)
    const body = json.mock.calls[0][0] as Record<string, unknown>
    expect(body.code).toBe('AI_QUOTA_EXCEEDED')
    expect(body.requestId).toBe('abc12345')
  })

  it('keeps short validation messages', () => {
    const { host, json } = mockHost()
    filter.catch(new BadRequestException('email must be an email'), host)
    const body = json.mock.calls[0][0] as Record<string, unknown>
    expect(body.code).toBe('VALIDATION_ERROR')
    expect(String(body.message)).toMatch(/email/i)
  })

  it('Shopify callback errors return HTML, not a JSON download', () => {
    const { host, json, type, send, status } = mockHost({
      url: '/apps/shopify/callback?shop=demo.myshopify.com',
    } as never)
    filter.catch(new BadRequestException('HMAC invalide'), host)
    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST)
    expect(type).toHaveBeenCalledWith('html')
    expect(send).toHaveBeenCalled()
    expect(String(send.mock.calls[0][0])).toMatch(/<!doctype html>/i)
    expect(String(send.mock.calls[0][0])).toMatch(/HMAC invalide/)
    expect(json).not.toHaveBeenCalled()
  })

  it('ne réécrit pas si headers déjà envoyés (redirect OAuth)', () => {
    const { host, json, status } = mockHost({}, { headersSent: true })
    filter.catch(new ForbiddenException('Compte After Lead'), host)
    expect(status).not.toHaveBeenCalled()
    expect(json).not.toHaveBeenCalled()
  })

  it('never returns detail or raw internals when NODE_ENV=production', () => {
    const prev = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    try {
      const { host, json, status } = mockHost()
      filter.catch(new Error('passport.authenticate is not a function'), host)
      expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR)
      const body = json.mock.calls[0][0] as Record<string, unknown>
      expect(body).toEqual({
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message: expect.any(String),
        requestId: 'abc12345',
      })
      expect(body).not.toHaveProperty('detail')
      expect(body).not.toHaveProperty('stack')
      expect(JSON.stringify(body)).not.toMatch(/passport\.authenticate/)
      expect(String(body.message)).not.toMatch(/passport|function|ENOENT|\//)
    } finally {
      process.env.NODE_ENV = prev
    }
  })
})
