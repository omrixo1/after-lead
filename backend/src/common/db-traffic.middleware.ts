import { Injectable, NestMiddleware } from '@nestjs/common'
import type { NextFunction, Request, Response } from 'express'

import { dbTrafficMeter } from '../prisma/db-traffic-meter'

@Injectable()
export class DbTrafficMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    if (!dbTrafficMeter.enabled()) {
      next()
      return
    }
    const label = `${req.method} ${req.baseUrl}${req.path}`
    // enterWith so async controllers keep the route label (als.run ends when next returns).
    dbTrafficMeter.enterRoute(label)
    next()
  }
}
