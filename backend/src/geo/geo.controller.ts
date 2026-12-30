import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common'
import { Throttle } from '@nestjs/throttler'
import { MembershipRole } from '@prisma/client'
import type { Request } from 'express'
import { canonicalGovernorate, matchDelegation } from '@afterlead/shared'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import {
  GeoCoverageService,
  type CarrierCoverageRef,
  type CarrierCoverageSnapshot,
  type PlaceCoverage,
} from './geo-coverage.service'
import { searchGeo, type GeoPlace } from './geo-search'

type AuthedRequest = Request & { user: JwtPayloadUser }

export type GeoSearchItem = GeoPlace & { coverage: PlaceCoverage | null }
export type GeoSearchResponse = { items: GeoSearchItem[]; carrier: CarrierCoverageRef | null }

const Q_MAX = 300

@Controller('geo')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT)
export class GeoController {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly coverage: GeoCoverageService,
  ) {}

  /**
   * Carrier zones + tariff, fetched once per session. The address search then scores coverage on the client.
   */
  @RequirePermission('confirmation.act', 'confirmation.view', 'confirmation.view_assigned', 'orders.view', 'orders.view_assigned')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('coverage')
  async coverageSnapshot(
    @Req() req: AuthedRequest,
    @Query('carrierAccountId') carrierAccountId?: string,
  ): Promise<CarrierCoverageSnapshot | { carrier: null }> {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ctx = await this.coverage.carrierContext(tenantId, carrierAccountId)
    return ctx ? this.coverage.snapshotOf(ctx) : { carrier: null }
  }

  /**
   * Tunisian places (localités, délégations, gouvernorats) for the address search, with the carrier's coverage and fee
   * when `carrierAccountId` is given. `mode=guess`: `q` is the customer's raw address, most specific place first.
   * Without `q`, `gov` + `delegation` (+ `locality`, `zip`) describe the place already on the order (its coverage only).
   */
  @RequirePermission('confirmation.act', 'confirmation.view', 'confirmation.view_assigned', 'orders.view', 'orders.view_assigned')
  @Throttle({ default: { limit: 300, ttl: 60_000 } })
  @Get('search')
  async search(
    @Req() req: AuthedRequest,
    @Query('q') q?: string,
    @Query('mode') mode?: string,
    @Query('limit') limit?: string,
    @Query('carrierAccountId') carrierAccountId?: string,
    @Query('gov') gov?: string,
    @Query('delegation') delegation?: string,
    @Query('locality') locality?: string,
    @Query('zip') zip?: string,
  ): Promise<GeoSearchResponse> {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const text = (q ?? '').slice(0, Q_MAX)
    const places: GeoPlace[] = text.trim()
      ? searchGeo(text, { mode: mode === 'guess' ? 'guess' : 'typed', limit: Number(limit) || 8 })
      : placeOnOrder(gov, delegation, locality, zip)
    const ctx = await this.coverage.carrierContext(tenantId, carrierAccountId)
    return {
      items: places.map((p) => ({ ...p, coverage: ctx ? this.coverage.coverageOf(ctx, p) : null })),
      carrier: ctx?.carrier ?? null,
    }
  }
}

/** The order's current place (gouvernorat + délégation of the list), for its coverage badge. */
function placeOnOrder(gov?: string, delegation?: string, locality?: string, zip?: string): GeoPlace[] {
  const governorate = canonicalGovernorate(gov)
  if (!governorate) return []
  const del = delegation ? matchDelegation(governorate, delegation) : null
  const loc = locality?.trim().slice(0, 120) || null
  return [
    {
      kind: loc && del ? 'locality' : del ? 'delegation' : 'governorate',
      locality: del ? loc : null,
      localityAr: null,
      delegation: del?.name ?? null,
      delegationAr: del?.ar ?? null,
      governorate,
      governorateAr: null,
      zip: /^\d{4}$/.test(zip ?? '') ? zip! : null,
    },
  ]
}
