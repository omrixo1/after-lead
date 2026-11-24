import { BadRequestException, CanActivate, ExecutionContext, Injectable } from '@nestjs/common'
import { ReservationMode } from '@prisma/client'
import type { Request } from 'express'

import { apiMessage } from '../common/api-text'
import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { InventorySettingsService } from './inventory-settings.service'

/**
 * Dotations, Colis prêts and Étiquetage follow « Colis prêts uniquement » (PARCEL_ONLY), not the
 * advanced-warehouse switch. They stay open with WMS on (classic prepack use) and are refused when
 * neither applies, so the API never serves screens the workspace cannot reach.
 */
@Injectable()
export class ParcelPrepGuard implements CanActivate {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly settings: InventorySettingsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayloadUser }>()
    if (!req.user) return true // authentication is enforced by the global guards
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const s = await this.settings.getSettings(tenantId)
    if (s.reservationMode === ReservationMode.PARCEL_ONLY || s.wmsEnabled) return true
    throw new BadRequestException(apiMessage('wms.parcelPrepUnavailable'))
  }
}
