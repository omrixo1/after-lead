import { ValidationPipe } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { NestExpressApplication } from '@nestjs/platform-express'
import cookieParser from 'cookie-parser'
import express from 'express'

import { AppModule } from './app.module'
import { getJobsScope, jobsAllowlistWarning } from './common/background-jobs'
import { intigoForcedApiBase } from './shipping/intigo/intigo-settings'
import { testServerRefusal } from './common/dev-api-port'
import type { RequestWithRawBody } from './common/raw-body'
import { GlobalHttpExceptionFilter } from './common/filters/http-exception.filter'
import { ThrottlerExceptionFilter } from './common/filters/throttler-exception.filter'
import { requestIdMiddleware } from './common/request-id'
import { isOriginAllowedForPath } from './cors-origins'

/** Filet de sécurité : une erreur non gérée ne doit pas tuer l’API (OAuth, etc.). */
function installProcessErrorGuards() {
  const log = (label: string, err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err)
    const stack = err instanceof Error ? err.stack : undefined
    // eslint-disable-next-line no-console
    console.error(`[process] ${label}: ${msg}`, stack ?? '')
  }
  process.on('unhandledRejection', (reason) => {
    log('unhandledRejection', reason)
  })
  process.on('uncaughtException', (err) => {
    log('uncaughtException', err)
    // Ne pas process.exit — laisse Nest / le superviseur décider.
  })
}

async function bootstrap() {
  const refusal = testServerRefusal()
  if (refusal) {
    // eslint-disable-next-line no-console
    console.error(`[test-server] Refusing to start: ${refusal}`)
    process.exit(1)
  }
  installProcessErrorGuards()
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
  })

  // Cloudflare (+ Caddy/nginx) : X-Forwarded-* pour HTTPS, cookies secure, IP réelle.
  // Sans cela, OAuth state / redirect_uri et cookies « Secure » cassent en prod.
  const trustProxy = process.env.TRUST_PROXY?.trim()
  if (trustProxy === 'false' || trustProxy === '0') {
    app.set('trust proxy', false)
  } else if (trustProxy && /^\d+$/.test(trustProxy)) {
    app.set('trust proxy', Number(trustProxy))
  } else {
    app.set('trust proxy', true)
  }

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
  app.use(cookieParser())
  // CORS dynamique : /platform/* et /auth/admin/* → origines admin uniquement.
  app.use((
    req: express.Request,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const origin = req.headers.origin
    const path = (req.originalUrl || req.url || '').split('?')[0] || ''
    if (origin && isOriginAllowedForPath(origin, path)) {
      res.header('Access-Control-Allow-Origin', origin)
      res.header('Access-Control-Allow-Credentials', 'true')
      res.header(
        'Access-Control-Allow-Methods',
        'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      )
      res.header(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, Accept-Language, x-api-key, x-request-id, Idempotency-Key, X-Device-Id, X-Client-Id, X-App-Version, X-CSRF-Token',
      )
      res.header('Access-Control-Expose-Headers', 'x-request-id, x-skipped-orders, x-label-count, x-label-batch-count')
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end()
      return
    }
    next()
  })
  app.use(requestIdMiddleware)
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  app.useGlobalFilters(
    new GlobalHttpExceptionFilter(),
    new ThrottlerExceptionFilter(),
  )
  const port = Number(process.env.PORT) || 5001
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
  const jobs = getJobsScope()
  if (jobs.mode === 'off') {
    // eslint-disable-next-line no-console
    console.log('Background jobs disabled')
  } else if (jobs.mode === 'allowlist') {
    // eslint-disable-next-line no-console
    console.log(
      `Background jobs: allowlist only [${jobs.slugs.join(', ')}] — every other tenant is skipped`,
    )
  }
  const jobsWarning = jobsAllowlistWarning()
  if (jobsWarning) {
    // eslint-disable-next-line no-console
    console.warn(jobsWarning)
  }
  const forcedIntigo = intigoForcedApiBase()
  if (forcedIntigo) {
    // eslint-disable-next-line no-console
    console.warn(
      `[intigo] INTIGO_API_BASE is set — all Intigo calls use ${forcedIntigo} (account Production/Staging is ignored)`,
    )
  }
}

bootstrap().catch(() => {
  process.exitCode = 1
})
