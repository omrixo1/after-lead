import { Injectable, Logger, NestMiddleware } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'

import { dbTrafficMeter } from '../prisma/db-traffic-meter'
import { readEffectiveRuntimeConnectionLimit, resolveRuntimeDatabaseUrl } from '../prisma/db-url'
import { perfEnterRequest, perfLogRequest } from './perf-trace'

const SLOW_REQUEST_MS = 800

@Injectable()
export class DbTrafficMiddleware implements NestMiddleware {
  private readonly logger = new Logger('SlowReq')

  use(req: Request, res: Response, next: NextFunction) {
    const trace = perfEnterRequest(`${req.method} ${req.baseUrl}${req.path}`)
    if (trace) res.on('finish', () => perfLogRequest(trace, res.statusCode))
    const label = `${req.method} ${req.baseUrl}${req.path}`
    const t0 = Date.now()
    const wantLog =
      dbTrafficMeter.enabled() ||
      dbTrafficMeter.perRequestLogEnabled() ||
      dbTrafficMeter.reqTimingEnabled()
    // als.run (not enterWith) so concurrent requests keep isolated stores.
    dbTrafficMeter.runWithRoute(label, () => {
      const store = dbTrafficMeter.currentStore()
      const origEnd = res.end.bind(res)
      res.end = ((...args: Parameters<typeof res.end>) => {
        const serverMs = Date.now() - t0
        const q = store?.requestQueries ?? 0
        const dbMs = store?.requestQueryMs ?? 0
        if (!res.headersSent) {
          res.setHeader('X-Server-Duration-Ms', String(serverMs))
          res.setHeader('X-Db-Queries', String(q))
          res.setHeader('X-Db-Duration-Ms', String(Math.round(dbMs)))
          // Non-DB wall ≈ Prisma pool wait + JS (excludes measured query time).
          // When pool_limit < concurrency, this spikes — see confirmation-pool-budget.md.
          const nonDb = Math.max(0, Math.round(serverMs - dbMs))
          res.setHeader('X-Non-Db-Ms', String(nonDb))
          // Approximate connection wait: Non-Db minus a small JS floor when queries ran.
          const poolWait = q > 0 ? Math.max(0, nonDb - 2) : 0
          res.setHeader('X-Db-Pool-Wait-Ms', String(poolWait))
          const lim = readEffectiveRuntimeConnectionLimit(resolveRuntimeDatabaseUrl())
          if (lim) res.setHeader('X-Db-Pool-Limit', String(lim))
        }
        if (wantLog) dbTrafficMeter.logRequestSummary(label, serverMs)
        if (dbTrafficMeter.slowRequestLogEnabled() && serverMs > SLOW_REQUEST_MS) {
          const poolWait = q > 0 ? Math.max(0, Math.round(serverMs - dbMs) - 2) : 0
          this.logger.warn(
            `${label} status=${res.statusCode} wall=${serverMs}ms queries=${q} db=${Math.round(dbMs)}ms poolWait=${poolWait}ms`,
          )
        }
        return origEnd(...args)
      }) as typeof res.end
      next()
    })
  }
}
