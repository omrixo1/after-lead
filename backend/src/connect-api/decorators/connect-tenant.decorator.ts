import { createParamDecorator, ExecutionContext } from '@nestjs/common'
import type { Request } from 'express'

import type { VerifiedDeveloperApiCredential } from '../../developer-api/developer-api.types'
import { CONNECT_AUTH_CONTEXT_KEY } from '../connect-api.constants'

export const ConnectAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): VerifiedDeveloperApiCredential => {
    const req = ctx.switchToHttp().getRequest<
      Request & { [CONNECT_AUTH_CONTEXT_KEY]?: VerifiedDeveloperApiCredential }
    >()
    const auth = req[CONNECT_AUTH_CONTEXT_KEY]
    if (!auth) {
      throw new Error('Connect auth context missing on request')
    }
    return auth
  },
)

export const ConnectTenantId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const req = ctx.switchToHttp().getRequest<
      Request & { [CONNECT_AUTH_CONTEXT_KEY]?: VerifiedDeveloperApiCredential }
    >()
    const tenantId = req[CONNECT_AUTH_CONTEXT_KEY]?.tenantId
    if (!tenantId?.trim()) {
      throw new Error('Connect tenant id missing on request')
    }
    return tenantId.trim()
  },
)
