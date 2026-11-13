import { Injectable, NestMiddleware } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'

import { dbTrafficMeter } from '../prisma/db-traffic-meter'
import { perfEnterRequest, perfLogRequest } from './perf-trace'

@Injectable()
export class DbTrafficMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    const trace = perfEnterRequest(`${req.method} ${req.baseUrl}${req.path}`)
    if (trace) res.on('finish', () => perfLogRequest(trace, res.statusCode))
    const wantLog = dbTrafficMeter.enabled() || dbTrafficMeter.perRequestLogEnabled()
    if (!wantLog) {
      next()
      return
    }
    const label = `${req.method} ${req.baseUrl}${req.path}`
    // enterWith so async controllers keep the route label (als.run ends when next returns).
    dbTrafficMeter.enterRoute(label)
    const t0 = Date.now()
    res.on('finish', () => {
      dbTrafficMeter.logRequestSummary(label, Date.now() - t0)
    })
    next()
  }
}
