import {
  applyDecorators,
  BadRequestException,
  CanActivate,
  ExecutionContext,
  Injectable,
  UseGuards,
} from '@nestjs/common'
import type { Request } from 'express'

import { apiMessage } from '../common/api-text'
import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { InventorySettingsService } from './inventory-settings.service'

/**
 * Warehouse STRUCTURE endpoints (putaway, manual moves, layout, zones / aisles / bins) need
 * « Emplacements (zones & casiers) » (wmsEnabled). With it off they answer 400 with a clear message;
 * everything else (picking, packing, parcels, receiving, counts) is unaffected.
 */
@Injectable()
export class WmsLocationsGuard implements CanActivate {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly settings: InventorySettingsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayloadUser }>()
    if (!req.user) return true // authentication is enforced by the global guards
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const s = await this.settings.getSettings(tenantId)
    if (s.wmsEnabled) return true
    throw new BadRequestException(apiMessage('wms.locationsOff'))
  }
}

/** Put on a handler that only makes sense with locations on. */
export const RequireWmsLocations = () => applyDecorators(UseGuards(WmsLocationsGuard))
