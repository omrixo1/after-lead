import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { ListCrmCustomersDto } from './dto/list-crm-customers.dto'
import { PatchCrmBlacklistDto } from './dto/patch-crm-blacklist.dto'
import { PatchCrmCustomerBlacklistDto } from './dto/patch-crm-customer-blacklist.dto'
import { PatchCrmCustomerDto } from './dto/patch-crm-customer.dto'
import { CrmService } from './crm.service'

@Controller('crm')
@UseGuards(JwtAuthGuard)
export class CrmController {
  constructor(private readonly crm: CrmService) {}

  @Get('customers/stats')
  getStats(@Query('tenantId') tenantIdHint: string | undefined, @Req() req: { user: JwtPayloadUser }) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.crm.getCustomerStats(tenantId)
  }

  @Get('customers')
  listCustomers(@Query() query: ListCrmCustomersDto, @Req() req: { user: JwtPayloadUser }) {
    const tenantId = resolveRequestTenantId(req.user, query.tenantId)
    return this.crm.listCustomers(tenantId, {
      search: query.search,
      status: query.status ?? 'all',
      risky: query.risky,
      notRisky: query.notRisky,
      blacklisted: query.blacklisted,
      cursor: query.cursor,
      limit: query.limit,
    })
  }

  @Get('customers/:id')
  getCustomer(
    @Param('id') id: string,
    @Query('tenantId') tenantIdHint: string | undefined,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, tenantIdHint)
    return this.crm.getCustomerById(tenantId, id)
  }

  @Patch('customers/:id')
  patchCustomer(
    @Param('id') id: string,
    @Body() body: PatchCrmCustomerDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, body.tenantId)
    return this.crm.updateCustomerById(tenantId, id, {
      name: body.name,
      email: body.email,
      notes: body.notes,
    })
  }

  @Patch('customers/:id/blacklist')
  patchCustomerBlacklist(
    @Param('id') id: string,
    @Body() body: PatchCrmCustomerBlacklistDto,
    @Req() req: { user: JwtPayloadUser },
  ) {
    const tenantId = resolveRequestTenantId(req.user, body.tenantId)
    return this.crm.setBlacklistById(tenantId, id, body.blacklisted)
  }

  /** Marque un client comme blacklisté (téléphone normalisé côté serveur). */
  @Patch('customers/blacklist')
  async patchBlacklist(
    @Body() body: PatchCrmBlacklistDto,
    @Req() req: { user: JwtPayloadUser },
  ): Promise<{ ok: true }> {
    const tenantId = resolveRequestTenantId(req.user, body.tenantId)
    await this.crm.setBlacklistByPhone(tenantId, body.phone, body.blacklisted)
    return { ok: true }
  }
}
