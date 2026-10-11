import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard'
import { SuperAdminGuard } from '../common/guards/super-admin.guard'
import { resolveRequestTenantId } from '../common/request-tenant.util'

import { CreateWalletTransactionDto } from './dto/create-wallet-transaction.dto'
import { ListWalletTransactionsDto } from './dto/list-wallet-transactions.dto'
import { WalletService } from './wallet.service'

@Controller('wallet')
@UseGuards(JwtAuthGuard, SuperAdminGuard)
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get('overview')
  overview() {
    return this.wallet.getPlatformOverview()
  }

  /** @deprecated Utiliser GET /wallet/overview */
  @Get('tenants')
  listTenantsLegacy() {
    return this.wallet.getPlatformOverview()
  }

  @Get('transactions')
  listTransactions(
    @Req() req: { user: JwtPayloadUser },
    @Query() query: ListWalletTransactionsDto,
  ) {
    const tenantId = resolveRequestTenantId(req.user, query.tenantId)
    return this.wallet.listTransactions(tenantId, query.limit ?? 50)
  }

  @Post('transactions')
  createTransaction(
    @Req() req: { user: JwtPayloadUser },
    @Body() dto: CreateWalletTransactionDto,
  ) {
    return this.wallet.createTransaction(req.user.sub, dto)
  }
}
