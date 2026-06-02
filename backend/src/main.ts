import { ValidationPipe } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { NestExpressApplication } from '@nestjs/platform-express'
import express, { type NextFunction, type Request, type Response } from 'express'

import { AppModule } from './app.module'
import type { RequestWithRawBody } from './common/raw-body'
import { ThrottlerExceptionFilter } from './common/filters/throttler-exception.filter'
import { resolveCorsOrigins } from './cors-origins'

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  })

  // Shopify compliance webhooks: corps brut requis pour HMAC-SHA256 (shopify.dev privacy-law-compliance).
  app.use(
    '/shopify/webhooks',
    express.raw({ type: 'application/json' }),
    (req: Request, _res: Response, next: NextFunction) => {
      const r = req as RequestWithRawBody
      if (Buffer.isBuffer(req.body)) {
        r.rawBody = req.body
        const text = req.body.toString('utf8')
        try {
          req.body = text.length > 0 ? JSON.parse(text) : {}
        } catch {
          req.body = {}
        }
      }
      next()
    },
  )

  app.use(
    express.json({
      verify: (req, _res, buf) => {
        const r = req as RequestWithRawBody
        if (!r.rawBody && buf?.length) {
          r.rawBody = Buffer.from(buf)
        }
      },
    }),
  )
  app.use(express.urlencoded({ extended: true }))
  const corsOrigins = resolveCorsOrigins()
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin) {
        callback(null, true)
        return
      }
      const normalized = origin.replace(/\/$/, '')
      if (corsOrigins.includes(normalized)) {
        callback(null, true)
        return
      }
      callback(null, false)
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'x-api-key',
      'x-afterlead-api-key',
      'x-afterlead-timestamp',
      'x-afterlead-api-signature',
    ],
  })
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  app.useGlobalFilters(new ThrottlerExceptionFilter())
  const port = Number(process.env.PORT) || 5002
  try {
    await app.listen(port)
  } catch (err) {
    const e = err as NodeJS.ErrnoException
    if (e.code === 'EADDRINUSE') {
      // eslint-disable-next-line no-console
      console.error(
        `\n[x] Port ${port} déjà utilisé — impossible de démarrer une second fois Nest sur la même adresse.\n` +
          `    Arrêtez l’autre terminal (Ctrl+C) ou changez PORT dans backend/.env.\n` +
          `    Vérifier : lsof -nP -iTCP:${port} -sTCP:LISTEN\n`,
      )
    }
    throw err
  }
  // eslint-disable-next-line no-console
  console.log(`ERP API listening on http://localhost:${port}`)
}

bootstrap().catch(() => {
  process.exitCode = 1
})
