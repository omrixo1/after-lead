import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common'
import { FinancePurchaseStatus, MembershipRole } from '@prisma/client'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { apiMessage } from '../common/api-text'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { StoreAccessService } from '../common/tenant/store-access.service'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { DEFAULT_DASHBOARD_TZ, resolvePeriod, resolveQueryPeriod } from '../dashboard/dashboard.service'
import { PrismaService } from '../prisma/prisma.service'

import { FinanceService } from './finance.service'
import { FinanceStorageService } from './finance-storage.service'
import { ProcurementService } from './procurement.service'
import { dinarsToMillimes } from './money'

type AuthedRequest = Request & { user: JwtPayloadUser }

const MANAGERS = [MembershipRole.OWNER, MembershipRole.TENANT_ADMIN] as const

@Controller('finance')
@SkipTenantCheck()
@RequireAudience(TOKEN_AUDIENCE_APP)
@UseGuards(TenantRoleGuard)
export class FinanceController {
  constructor(
    private readonly finance: FinanceService,
    private readonly procurement: ProcurementService,
    private readonly storage: FinanceStorageService,
    private readonly tenantContext: TenantContextService,
    private readonly stores: StoreAccessService,
    private readonly prisma: PrismaService,
  ) {}

  private async ctx(req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const role = req.user.membershipRole as MembershipRole
    return {
      tenantId,
      actor: { userId: req.user.sub, role },
    }
  }

  /** Active shop ∩ restrictStores — undefined = every allowed shop. */
  private async storeFilter(req: AuthedRequest, tenantId: string, raw?: string) {
    const ids = this.stores.resolve(
      await this.stores.scopeForRequest(req.user, tenantId),
      raw?.trim() && raw.trim() !== 'all' ? raw.trim() : null,
    )
    return { boutiqueIds: ids }
  }

  /** Default: the same last-30-calendar-days window as Home / Analytics (`resolvePeriod('30d')`). */
  private async period(tenantId: string, from?: string, to?: string) {
    const row = await this.prisma.tenantConfirmationSettings.findUnique({
      where: { tenantId },
      select: { timezone: true },
    })
    const timeZone = row?.timezone?.trim() || DEFAULT_DASHBOARD_TZ
    if (!from && !to) {
      const p = resolvePeriod('30d', null, null, new Date(), timeZone)
      return { from: p.from, to: p.to }
    }
    const p = resolveQueryPeriod('custom', from, to, new Date(), timeZone)
    return { from: p.from, to: p.to }
  }

  @RequirePermission('finance.overview')
  @TenantRoles(...MANAGERS)
  @Get('overview')
  async overview(
    @Req() req: AuthedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('boutiqueId') boutiqueId?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.finance.overview(tenantId, {
      ...(await this.period(tenantId, from, to)),
      ...(await this.storeFilter(req, tenantId, boutiqueId)),
    })
  }

  @RequirePermission('finance.overview', 'finance.remittances', 'finance.expenses', 'finance.payables', 'finance.reports')
  @TenantRoles(...MANAGERS)
  @Get('settings')
  async getSettings(@Req() req: AuthedRequest) {
    const { tenantId } = await this.ctx(req)
    return this.finance.getSettings(tenantId)
  }

  @RequirePermission('finance.manage')
  @TenantRoles(MembershipRole.OWNER)
  @Patch('settings')
  async patchSettings(
    @Req() req: AuthedRequest,
    @Body() body: { payrollVisibleToAdmins?: boolean },
  ) {
    const { tenantId, actor } = await this.ctx(req)
    return this.finance.updateSettings(tenantId, actor, body)
  }

  // Remittances
  @RequirePermission('finance.remittances')
  @TenantRoles(...MANAGERS)
  @Get('remittances')
  async listRemittances(@Req() req: AuthedRequest, @Query('boutiqueId') boutiqueId?: string) {
    const { tenantId } = await this.ctx(req)
    return this.finance.listRemittances(tenantId, await this.storeFilter(req, tenantId, boutiqueId))
  }

  @RequirePermission('finance.overview', 'finance.remittances', 'finance.expenses', 'finance.payables', 'finance.reports')
  @TenantRoles(...MANAGERS)
  @Get('reconciliation')
  async reconciliation(@Req() req: AuthedRequest, @Query('boutiqueId') boutiqueId?: string) {
    const { tenantId } = await this.ctx(req)
    return this.finance.reconciliationSummary(tenantId, await this.storeFilter(req, tenantId, boutiqueId))
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('remittances')
  async createRemittance(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const { tenantId, actor } = await this.ctx(req)
    const amountMillimes =
      typeof body.amountMillimes === 'number'
        ? body.amountMillimes
        : dinarsToMillimes(body.amountTnd as number)
    return this.finance.createRemittance(tenantId, actor, {
      date: String(body.date),
      amountMillimes,
      reference: body.reference as string | undefined,
      carrierAccountId: body.carrierAccountId as string | undefined,
      fulfillmentAccountId: body.fulfillmentAccountId as string | undefined,
      scopeKey: body.scopeKey as string | undefined,
      feesMillimes: body.feesMillimes as number | undefined,
      note: body.note as string | undefined,
      source: body.source as never,
      externalId: body.externalId as string | undefined,
      autoMatch: body.autoMatch as boolean | undefined,
    })
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('remittances/:id/match')
  async match(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: { links: Array<{ orderId: string; amountMillimes: number }> },
  ) {
    const { tenantId, actor } = await this.ctx(req)
    return this.finance.matchOrders(tenantId, actor, id, body.links ?? [])
  }

  // Expenses
  @RequirePermission('finance.expenses')
  @TenantRoles(...MANAGERS)
  @Get('categories')
  async categories(@Req() req: AuthedRequest) {
    const { tenantId } = await this.ctx(req)
    return this.finance.listCategories(tenantId)
  }

  @RequirePermission('finance.expenses')
  @TenantRoles(...MANAGERS)
  @Get('expenses')
  async expenses(
    @Req() req: AuthedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('boutiqueId') boutiqueId?: string,
  ) {
    const { tenantId, actor } = await this.ctx(req)
    await this.finance.runDueRecurring(tenantId, actor.userId)
    return this.finance.listExpenses(tenantId, {
      ...(await this.period(tenantId, from, to)),
      ...(await this.storeFilter(req, tenantId, boutiqueId)),
    })
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('expenses')
  async createExpense(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const { tenantId, actor } = await this.ctx(req)
    const amountMillimes =
      typeof body.amountMillimes === 'number'
        ? body.amountMillimes
        : dinarsToMillimes(body.amountTnd as number)
    const boutiqueId = (body.boutiqueId as string | undefined)?.trim() || undefined
    if (boutiqueId) {
      this.stores.assert(await this.stores.scopeForRequest(req.user, tenantId), boutiqueId)
    }
    return this.finance.createExpense(tenantId, actor, {
      date: String(body.date),
      categoryId: String(body.categoryId),
      amountMillimes,
      boutiqueId,
      paymentMethod: body.paymentMethod as never,
      supplier: body.supplier as string | undefined,
      supplierId: (body.supplierId as string | undefined) || null,
      note: body.note as string | undefined,
      attachmentId: body.attachmentId as string | undefined,
    })
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Delete('expenses/:id')
  async deleteExpense(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId, actor } = await this.ctx(req)
    return this.finance.softDeleteExpense(tenantId, actor, id)
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('expenses/recurring')
  async createRecurring(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const { tenantId, actor } = await this.ctx(req)
    const amountMillimes =
      typeof body.amountMillimes === 'number'
        ? body.amountMillimes
        : dinarsToMillimes(body.amountTnd as number)
    const boutiqueId = (body.boutiqueId as string | undefined)?.trim() || undefined
    if (boutiqueId) {
      this.stores.assert(await this.stores.scopeForRequest(req.user, tenantId), boutiqueId)
    }
    return this.finance.createRecurring(tenantId, actor, {
      categoryId: String(body.categoryId),
      amountMillimes,
      recurrence: body.recurrence as never,
      nextRunAt: String(body.nextRunAt),
      boutiqueId,
      paymentMethod: body.paymentMethod as never,
      supplier: body.supplier as string | undefined,
      supplierId: (body.supplierId as string | undefined) || null,
      note: body.note as string | undefined,
    })
  }

  @RequirePermission('finance.expenses')
  @TenantRoles(...MANAGERS)
  @Get('expenses/export.csv')
  async exportExpenses(
    @Req() req: AuthedRequest,
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('boutiqueId') boutiqueId?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    const rows = await this.finance.listExpenses(tenantId, {
      ...(await this.period(tenantId, from, to)),
      ...(await this.storeFilter(req, tenantId, boutiqueId)),
    })
    const csv = this.finance.expensesToCsv(
      rows.map((r) => ({
        date: r.date.toISOString().slice(0, 10),
        category: r.category.key,
        amountTnd: (r.amountMillimes / 1000).toFixed(3),
        supplier: r.supplier ?? '',
        note: r.note ?? '',
      })),
    )
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="expenses.csv"')
    res.send(csv)
  }

  // Payroll
  private async assertPayroll(req: AuthedRequest) {
    const { tenantId, actor } = await this.ctx(req)
    const settings = await this.finance.getSettings(tenantId)
    this.finance.assertPayrollAccess(actor, settings.payrollVisibleToAdmins)
    return { tenantId, actor }
  }

  @RequirePermission('finance.payroll')
  @TenantRoles(...MANAGERS)
  @Get('employees')
  async employees(@Req() req: AuthedRequest) {
    const { tenantId } = await this.assertPayroll(req)
    return this.finance.listEmployees(tenantId)
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('employees')
  async upsertEmployee(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const { tenantId, actor } = await this.assertPayroll(req)
    return this.finance.upsertEmployee(tenantId, actor, body as never)
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('commission-rules')
  async commissionRule(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const { tenantId, actor } = await this.assertPayroll(req)
    return this.finance.saveCommissionRule(tenantId, actor, body as never)
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('advances')
  async advance(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const { tenantId, actor } = await this.assertPayroll(req)
    return this.finance.createAdvance(tenantId, actor, body as never)
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('payroll/build')
  async buildPayroll(
    @Req() req: AuthedRequest,
    @Body() body: { periodMonth: string },
  ) {
    const { tenantId, actor } = await this.assertPayroll(req)
    return this.finance.buildPayrollRun(tenantId, actor, body.periodMonth)
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('payroll/:id/paid')
  async markPaid(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId, actor } = await this.assertPayroll(req)
    return this.finance.markPayrollPaid(tenantId, actor, id)
  }

  @RequirePermission('finance.payroll')
  @TenantRoles(...MANAGERS)
  @Get('payroll/:id/payslip.txt')
  async payslip(@Req() req: AuthedRequest, @Param('id') id: string, @Res() res: Response) {
    const { tenantId } = await this.assertPayroll(req)
    const run = await this.finance.getPayrollRun(tenantId, id)
    if (!run) throw new BadRequestException(apiMessage('finance.recordNotFound'))
    const text = this.finance.payrollSummaryText(run)
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="payslip-${id}.txt"`)
    res.send(text)
  }

  // ─── Approvisionnement / payables ─────────────────────────────────
  @RequirePermission('procurement.view')
  @Get('suppliers/summary')
  async suppliersSummary(@Req() req: AuthedRequest) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.suppliersSummary(tenantId, actor.role)
  }

  @RequirePermission('procurement.view')
  @Get('suppliers/mf-check')
  async supplierMfCheck(@Req() req: AuthedRequest, @Query('mf') mf?: string) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.checkSupplierMf(tenantId, mf)
  }

  @RequirePermission('procurement.view')
  @Get('suppliers')
  async suppliers(
    @Req() req: AuthedRequest,
    @Query('q') q?: string,
    @Query('activite') activite?: string,
    @Query('governorate') governorate?: string,
    @Query('owedOnly') owedOnly?: string,
    @Query('status') status?: string,
  ) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.listSuppliers(
      tenantId,
      {
        q,
        activite,
        governorate,
        owedOnly: owedOnly === '1' || owedOnly === 'true',
        status:
          status === 'ARCHIVED'
            ? ('ARCHIVED' as const)
            : status === 'ACTIVE'
              ? ('ACTIVE' as const)
              : undefined,
      },
      actor.role,
    )
  }

  @RequirePermission('procurement.view')
  @Get('suppliers/:id')
  async supplier(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.getSupplier(tenantId, id, actor.role)
  }

  @RequirePermission('procurement.manage')
  @Post('suppliers')
  async createSupplier(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.createSupplier(tenantId, actor, body as never)
  }

  @RequirePermission('procurement.manage')
  @Patch('suppliers/:id')
  async updateSupplier(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.updateSupplier(tenantId, actor, id, body)
  }

  @RequirePermission('procurement.manage')
  @Delete('suppliers/:id')
  async archiveSupplier(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.archiveSupplier(tenantId, actor, id)
  }

  @RequirePermission('procurement.view')
  @Post('suppliers/:id/reveal-rib')
  async revealSupplierRib(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.revealSupplierRib(tenantId, actor, id)
  }

  @RequirePermission('procurement.view')
  @Get('suppliers/:id/purchases')
  async supplierPurchases(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.listSupplierPurchases(
      tenantId,
      id,
      Number(page) || 1,
      Number(pageSize) || 20,
    )
  }

  @RequirePermission('procurement.view')
  @Get('suppliers/:id/receipts')
  async supplierReceipts(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.listSupplierReceipts(
      tenantId,
      id,
      Number(page) || 1,
      Number(pageSize) || 20,
    )
  }

  @RequirePermission('procurement.view')
  @Get('suppliers/:id/payments')
  async supplierPaymentsTab(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.listSupplierPaymentsPage(
      tenantId,
      id,
      Number(page) || 1,
      Number(pageSize) || 20,
    )
  }

  @RequirePermission('procurement.view')
  @Get('suppliers/:id/products')
  async supplierProducts(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.listSupplierProducts(
      tenantId,
      id,
      Number(page) || 1,
      Number(pageSize) || 20,
    )
  }

  @RequirePermission('procurement.view')
  @Get('suppliers/:id/expenses')
  async supplierExpenses(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.listSupplierExpenses(
      tenantId,
      id,
      Number(page) || 1,
      Number(pageSize) || 20,
    )
  }

  @RequirePermission('procurement.view')
  @Get('suppliers/:id/documents')
  async supplierDocuments(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.listSupplierDocuments(
      tenantId,
      id,
      Number(page) || 1,
      Number(pageSize) || 20,
    )
  }

  @RequirePermission('procurement.manage')
  @Post('suppliers/:id/documents')
  async addSupplierDocument(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.addSupplierDocument(tenantId, actor, id, {
      kind: String(body.kind ?? 'OTHER'),
      attachmentId: String(body.attachmentId ?? ''),
      note: body.note as string | undefined,
    })
  }

  @RequirePermission('procurement.view')
  @Get('suppliers/:id/history')
  async supplierHistory(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.listSupplierHistory(
      tenantId,
      id,
      Number(page) || 1,
      Number(pageSize) || 30,
    )
  }

  @RequirePermission('procurement.view')
  @Get('purchases')
  async purchases(
    @Req() req: AuthedRequest,
    @Query('status') status?: string,
    @Query('supplierId') supplierId?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.listPurchases(tenantId, {
      status: status as FinancePurchaseStatus | undefined,
      supplierId,
    })
  }

  @RequirePermission('procurement.view')
  @Get('purchases/suggestions')
  async purchaseSuggestions(@Req() req: AuthedRequest) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.reorderSuggestions(tenantId)
  }

  @RequirePermission('procurement.view')
  @Get('purchases/:id')
  async purchase(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.getPurchase(tenantId, id)
  }

  @RequirePermission('procurement.manage')
  @Post('purchases')
  async createPurchase(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.createPurchase(tenantId, actor, body as never)
  }

  @RequirePermission('procurement.manage')
  @Patch('purchases/:id')
  async updatePurchase(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.updatePurchase(tenantId, actor, id, body as never)
  }

  @RequirePermission('procurement.manage')
  @Post('purchases/:id/send')
  async sendPurchase(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.sendPurchase(tenantId, actor, id)
  }

  @RequirePermission('procurement.manage')
  @Post('purchases/:id/cancel')
  async cancelPurchase(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.cancelPurchase(tenantId, actor, id)
  }

  @RequirePermission('procurement.manage')
  @Post('purchases/:id/close')
  async closePurchase(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.closePurchase(tenantId, actor, id)
  }

  @RequirePermission('procurement.manage')
  @Post('purchases/:id/receive')
  async receivePurchase(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    const { tenantId, actor } = await this.ctx(req)
    if (body?.lines && Array.isArray(body.lines)) {
      return this.procurement.receivePurchase(tenantId, actor, id, body as never)
    }
    return this.procurement.receivePurchaseFull(tenantId, actor, id)
  }

  @RequirePermission('procurement.view')
  @Get('purchases/:id/pdf')
  async purchasePdf(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { tenantId, actor } = await this.ctx(req)
    const purchase = await this.procurement.getPurchase(tenantId, id)
    if (purchase.status === 'DRAFT') {
      await this.procurement.sendPurchase(tenantId, actor, id)
    }
    const pdf = await this.procurement.renderPurchasePdf(tenantId, id)
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="bc-${purchase.number ?? id}.pdf"`,
    )
    res.send(pdf)
  }

  @RequirePermission('procurement.view')
  @Get('receipts')
  async receipts(@Req() req: AuthedRequest) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.listReceipts(tenantId)
  }

  @RequirePermission('procurement.view', 'finance.payables')
  @Get('payables')
  async payables(@Req() req: AuthedRequest) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.listPayables(tenantId)
  }

  @RequirePermission('finance.payables')
  @TenantRoles(...MANAGERS)
  @Get('supplier-payments')
  async supplierPayments(
    @Req() req: AuthedRequest,
    @Query('supplierId') supplierId?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.procurement.listPayments(tenantId, supplierId)
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('supplier-payments')
  async createSupplierPayment(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const { tenantId, actor } = await this.ctx(req)
    return this.procurement.createPayment(tenantId, actor, body as never)
  }

  // Reports
  @RequirePermission('finance.reports')
  @TenantRoles(...MANAGERS)
  @Get('reports')
  async reports(
    @Req() req: AuthedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('boutiqueId') boutiqueId?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.finance.reports(tenantId, {
      ...(await this.period(tenantId, from, to)),
      ...(await this.storeFilter(req, tenantId, boutiqueId)),
    })
  }

  // Attachments (base64 — stockage privé + URL signée)
  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('attachments')
  async upload(
    @Req() req: AuthedRequest,
    @Body()
    body: { fileName: string; mimeType: string; contentBase64: string },
  ) {
    if (!body?.contentBase64 || !body.fileName || !body.mimeType) {
      throw new BadRequestException(apiMessage('finance.filePayloadRequired'))
    }
    const { tenantId, actor } = await this.ctx(req)
    const buffer = Buffer.from(body.contentBase64, 'base64')
    if (buffer.length > 8_000_000) {
      throw new BadRequestException(apiMessage('finance.fileTooLarge'))
    }
    return this.finance.uploadAttachment(tenantId, actor, {
      originalname: body.fileName,
      mimetype: body.mimeType,
      buffer,
    })
  }

  /** Lecture fichier via URL signée (pas de JWT — signature HMAC). */
  @RequirePermission('finance.overview')
  @Get('attachments/file')
  async file(
    @Query('key') key: string,
    @Query('exp') expRaw: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ) {
    const exp = Number(expRaw)
    if (!key || !this.storage.verifySigned(key, exp, sig)) {
      throw new ForbiddenException(apiMessage('finance.linkExpiredOrInvalid'))
    }
    const stream = this.storage.openStream(key)
    stream.pipe(res)
  }
}
