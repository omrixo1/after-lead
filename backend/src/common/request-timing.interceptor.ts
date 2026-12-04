import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common'
import type { Request, Response } from 'express'
import { Observable, tap } from 'rxjs'

import { dbTrafficMeter } from '../prisma/db-traffic-meter'

/** Opt-in request timing: LOG_REQ_TIMING=1|true. */
export function reqTimingEnabled(): boolean {
  const v = (process.env.LOG_REQ_TIMING ?? '').trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes'
}

/**
 * Dev-only request timing log: method, path, wall ms, Prisma query count, total DB ms.
 * Relies on DbTrafficMiddleware ALS + Prisma $extends metering (enabled when this flag is on).
 */
@Injectable()
export class RequestTimingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('ReqTiming')

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!reqTimingEnabled()) return next.handle()
    const http = context.switchToHttp()
    const req = http.getRequest<Request>()
    const res = http.getResponse<Response>()
    const path = `${req.baseUrl || ''}${req.route?.path ?? req.path}`
    const label = `${req.method} ${path}`
    const t0 = Date.now()
    return next.handle().pipe(
      tap({
        next: () => this.log(label, t0, res.statusCode),
        error: () => this.log(label, t0, res.statusCode || 500),
      }),
    )
  }

  private log(label: string, t0: number, status: number) {
    const wall = Date.now() - t0
    const q = dbTrafficMeter.requestQueryCount()
    const dbMs = Math.round(dbTrafficMeter.requestQueryMs())
    this.logger.log(`${label} status=${status} wall=${wall}ms queries=${q} db=${dbMs}ms`)
  }
}
