import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common'
import { SkipThrottle } from '@nestjs/throttler'
import type { Request, Response } from 'express'

import { Public } from '../common/decorators/public.decorator'
import {
  DeployNoticeService,
  type DeployNoticeEvent,
  type DeployNoticeSnapshot,
} from './deploy-notice.service'

@Controller()
export class DeployNoticeController {
  constructor(private readonly notices: DeployNoticeService) {}

  /** Current deploy banner state. Public so a reconnecting tab can catch up without polling. */
  @Public('deploy notice status')
  @SkipThrottle()
  @Get('deploy-notice')
  status(): DeployNoticeSnapshot {
    return this.notices.snapshot()
  }

  /** Live banner updates for every connected tab. */
  @Public('deploy notice stream')
  @SkipThrottle()
  @Get('deploy-notice/stream')
  stream(@Req() req: Request, @Res() res: Response) {
    res.status(200)
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.setHeader('X-Accel-Buffering', 'no')
    if (typeof (res as Response & { flushHeaders?: () => void }).flushHeaders === 'function') {
      ;(res as Response & { flushHeaders: () => void }).flushHeaders()
    }
    const write = (snapshot: DeployNoticeSnapshot) => {
      res.write(`event: deploy\ndata: ${JSON.stringify(snapshot)}\n\n`)
    }
    write(this.notices.snapshot())
    const unsub = this.notices.subscribe(write)
    const ping = setInterval(() => {
      res.write(`: ping ${Date.now()}\n\n`)
    }, 25_000)
    const cleanup = () => {
      clearInterval(ping)
      unsub()
    }
    req.on('close', cleanup)
    req.on('error', cleanup)
  }

  /**
   * Called by the GitHub deploy workflow at start and end.
   * Auth: `Authorization: Bearer $DEPLOY_NOTICE_TOKEN` or `X-Deploy-Notice-Token`.
   */
  @Public('deploy notice hook')
  @SkipThrottle()
  @Post('internal/deploy-notice')
  apply(
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-deploy-notice-token') headerToken: string | undefined,
    @Body() body: { event?: string },
  ): DeployNoticeSnapshot {
    if (!this.notices.tokenConfigured()) {
      throw new ServiceUnavailableException('Deploy notice token is not configured')
    }
    const bearer =
      typeof authorization === 'string' && authorization.startsWith('Bearer ')
        ? authorization.slice(7)
        : undefined
    if (!this.notices.tokenMatches(bearer || headerToken)) {
      throw new UnauthorizedException('Invalid deploy notice token')
    }
    const event = body?.event
    if (event !== 'deploy_started' && event !== 'deploy_finished') {
      throw new BadRequestException('event must be deploy_started or deploy_finished')
    }
    return this.notices.apply(event as DeployNoticeEvent)
  }
}
