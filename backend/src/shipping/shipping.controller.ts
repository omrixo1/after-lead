import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common'
import { MembershipRole, OrderStatus } from '@prisma/client'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { CarrierAccountsService } from './carrier-accounts.service'
import { ManifestShippingService } from './manifest-shipping.service'
import { ShipmentService } from './shipment.service'
import { ShippingSettingsService } from './shipping-settings.service'

type AuthedRequest = Request & { user: JwtPayloadUser }

const ALL = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN, MembershipRole.AGENT] as const
const MANAGERS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const

@Controller('shipping')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
@TenantRoles(...ALL)
export class ShippingController {
  constructor(
    private readonly settings: ShippingSettingsService,
    private readonly accounts: CarrierAccountsService,
    private readonly shipments: ShipmentService,
    private readonly manifests: ManifestShippingService,
    private readonly tenantContext: TenantContextService,
  ) {}

  @Get('settings')
  async getSettings(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.settings.getSettings(tenantId)
  }

  @Patch('settings')
  @TenantRoles(...MANAGERS)
  async patchSettings(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.settings.patchSettings(tenantId, body as never, req.user.membershipRole!)
  }

  @Get('adapters')
  listAdapters() {
    return { adapters: this.accounts.listAdapters() }
  }

  @Get('accounts')
  async listAccounts(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return { items: await this.accounts.list(tenantId) }
  }

  @Post('accounts')
  @TenantRoles(...MANAGERS)
  async createAccount(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.accounts.create(tenantId, req.user.membershipRole!, {
      carrierKey: String(body.carrierKey ?? 'internal'),
      name: String(body.name ?? ''),
      credentials: (body.credentials as Record<string, unknown>) ?? undefined,
      warehouseId: (body.warehouseId as string | null) ?? null,
      isDefault: Boolean(body.isDefault),
    })
  }

  @Patch('accounts/:id')
  @TenantRoles(...MANAGERS)
  async updateAccount(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.accounts.update(tenantId, id, req.user.membershipRole!, body as never)
  }

  @Post('ensure-internal')
  @TenantRoles(...MANAGERS)
  async ensureInternal(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const acc = await this.accounts.ensureInternalDefault(tenantId)
    return { id: acc.id, carrierKey: acc.carrierKey, name: acc.name }
  }

  @Post('sync')
  async sync(
    @Req() req: AuthedRequest,
    @Body() body: { orderIds: string[]; carrierAccountId?: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? body.orderIds.filter(Boolean) : []
    return this.shipments.syncBulk(tenantId, ids, {
      carrierAccountId: body.carrierAccountId,
    })
  }

  @Post('cancel/:orderId')
  async cancel(@Req() req: AuthedRequest, @Param('orderId') orderId: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.shipments.cancelShipment(tenantId, orderId)
  }

  @Post('labels/print')
  async printLabels(
    @Req() req: AuthedRequest,
    @Body() body: { orderIds: string[] },
    @Res() res: Response,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const ids = Array.isArray(body.orderIds) ? body.orderIds : []
    const result = await this.shipments.getMergedLabelsPdf(tenantId, ids)
    if (result.printedByCarrier) {
      return res.json({
        printedByCarrier: true,
        message: 'Bordereaux imprimés par le livreur',
        orderIds: result.orderIds,
      })
    }
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'inline; filename="bordereaux.pdf"')
    return res.send(result.pdf)
  }

  @Post('labels/mark-printed')
  async markPrinted(@Req() req: AuthedRequest, @Body() body: { orderIds: string[] }) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.shipments.markPrinted(tenantId, body.orderIds ?? [])
  }

  @Post('picking-list')
  async pickingList(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      warehouseId?: string
      orderIds?: string[]
      statuses?: OrderStatus[]
    },
    @Res() res: Response,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const pdf = await this.shipments.pickingListPdf(tenantId, {
      warehouseId: body.warehouseId,
      orderIds: body.orderIds,
      statuses: body.statuses,
    })
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'inline; filename="liste-preparation.pdf"')
    return res.send(pdf)
  }

  @Get('manifests')
  async listManifests(@Req() req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return { items: await this.manifests.list(tenantId) }
  }

  @Post('manifests')
  async createManifest(
    @Req() req: AuthedRequest,
    @Body()
    body: {
      warehouseId?: string
      carrierAccountId?: string
      orderIds?: string[]
      note?: string
    },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.manifests.create(tenantId, body)
  }

  @Get('manifests/:id')
  async getManifest(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.manifests.get(tenantId, id)
  }

  @Post('manifests/:id/items')
  async addManifestItem(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { orderId: string },
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.manifests.addOrder({
      tenantId,
      manifestId: id,
      orderId: body.orderId,
      scannedById: req.user.sub,
    })
  }

  @Post('manifests/:id/validate')
  async validateManifest(@Req() req: AuthedRequest, @Param('id') id: string) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    return this.manifests.validatePickup(tenantId, id, req.user.sub)
  }

  @Get('manifests/:id/pdf')
  async manifestPdf(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const pdf = await this.manifests.pdf(tenantId, id)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `inline; filename="manifeste-${id}.pdf"`)
    return res.send(pdf)
  }

  /** Filtre chips Prêt à expédier. */
  @Get('ready-filter')
  async readyFilter(
    @Req() req: AuthedRequest,
    @Query('chip') chip?: string,
  ) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    if (chip !== 'unsynced' && chip !== 'synced' && chip !== 'printed') {
      return { orderIds: [] as string[] }
    }
    return { orderIds: await this.shipments.readyChipOrderIds(tenantId, chip) }
  }
}
