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
import { MembershipRole } from '@prisma/client'
import type { Request, Response } from 'express'

import type { JwtPayloadUser } from '../auth/strategies/jwt.strategy'
import { TOKEN_AUDIENCE_APP } from '../auth/token-audience'
import { RequireAudience } from '../common/decorators/require-audience.decorator'
import { RequirePermission } from '../common/decorators/require-permission.decorator'
import { SkipTenantCheck } from '../common/decorators/skip-tenant.decorator'
import { TenantRoles } from '../common/decorators/tenant-roles.decorator'
import { TenantRoleGuard } from '../common/guards/tenant-role.guard'
import { TenantContextService } from '../common/tenant/tenant-context.service'
import { FinanceService } from './finance.service'
import { FinanceStorageService } from './finance-storage.service'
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
    private readonly storage: FinanceStorageService,
    private readonly tenantContext: TenantContextService,
  ) {}

  private async ctx(req: AuthedRequest) {
    const tenantId = await this.tenantContext.resolveTenantId(req.user)
    const role = req.user.membershipRole as MembershipRole
    return {
      tenantId,
      actor: { userId: req.user.sub, role },
    }
  }

  private period(from?: string, to?: string) {
    const end = to ? new Date(to) : new Date()
    const start = from ? new Date(from) : new Date(end.getTime() - 30 * 86_400_000)
    return { from: start, to: end }
  }

  @RequirePermission('finance.view')
  @TenantRoles(...MANAGERS)
  @Get('overview')
  async overview(
    @Req() req: AuthedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('boutiqueId') boutiqueId?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.finance.overview(tenantId, { ...this.period(from, to), boutiqueId })
  }

  @RequirePermission('finance.view')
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
  @RequirePermission('finance.view')
  @TenantRoles(...MANAGERS)
  @Get('remittances')
  async listRemittances(@Req() req: AuthedRequest) {
    const { tenantId } = await this.ctx(req)
    return this.finance.listRemittances(tenantId)
  }

  @RequirePermission('finance.view')
  @TenantRoles(...MANAGERS)
  @Get('reconciliation')
  async reconciliation(@Req() req: AuthedRequest) {
    const { tenantId } = await this.ctx(req)
    return this.finance.reconciliationSummary(tenantId)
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
  @RequirePermission('finance.view')
  @TenantRoles(...MANAGERS)
  @Get('categories')
  async categories(@Req() req: AuthedRequest) {
    const { tenantId } = await this.ctx(req)
    return this.finance.listCategories(tenantId)
  }

  @RequirePermission('finance.view')
  @TenantRoles(...MANAGERS)
  @Get('expenses')
  async expenses(
    @Req() req: AuthedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const { tenantId, actor } = await this.ctx(req)
    await this.finance.runDueRecurring(tenantId, actor.userId)
    return this.finance.listExpenses(tenantId, this.period(from, to))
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
    return this.finance.createExpense(tenantId, actor, {
      date: String(body.date),
      categoryId: String(body.categoryId),
      amountMillimes,
      boutiqueId: body.boutiqueId as string | undefined,
      paymentMethod: body.paymentMethod as never,
      supplier: body.supplier as string | undefined,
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
    return this.finance.createRecurring(tenantId, actor, {
      categoryId: String(body.categoryId),
      amountMillimes,
      recurrence: body.recurrence as never,
      nextRunAt: String(body.nextRunAt),
      boutiqueId: body.boutiqueId as string | undefined,
      paymentMethod: body.paymentMethod as never,
      supplier: body.supplier as string | undefined,
      note: body.note as string | undefined,
    })
  }

  @RequirePermission('finance.view')
  @TenantRoles(...MANAGERS)
  @Get('expenses/export.csv')
  async exportExpenses(
    @Req() req: AuthedRequest,
    @Res() res: Response,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    const rows = await this.finance.listExpenses(tenantId, this.period(from, to))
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

  @RequirePermission('finance.view')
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

  @RequirePermission('finance.view')
  @TenantRoles(...MANAGERS)
  @Get('payroll/:id/payslip.txt')
  async payslip(@Req() req: AuthedRequest, @Param('id') id: string, @Res() res: Response) {
    const { tenantId } = await this.assertPayroll(req)
    const run = await this.finance.getPayrollRun(tenantId, id)
    if (!run) throw new BadRequestException('Fiche introuvable')
    const text = this.finance.payrollSummaryText(run)
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="payslip-${id}.txt"`)
    res.send(text)
  }

  // Purchases
  @RequirePermission('finance.view')
  @TenantRoles(...MANAGERS)
  @Get('suppliers')
  async suppliers(@Req() req: AuthedRequest) {
    const { tenantId } = await this.ctx(req)
    return this.finance.listSuppliers(tenantId)
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('suppliers')
  async createSupplier(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const { tenantId, actor } = await this.ctx(req)
    return this.finance.createSupplier(tenantId, actor, body as never)
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('purchases')
  async createPurchase(@Req() req: AuthedRequest, @Body() body: Record<string, unknown>) {
    const { tenantId, actor } = await this.ctx(req)
    return this.finance.createPurchase(tenantId, actor, body as never)
  }

  @RequirePermission('finance.manage')
  @TenantRoles(...MANAGERS)
  @Post('purchases/:id/receive')
  async receivePurchase(@Req() req: AuthedRequest, @Param('id') id: string) {
    const { tenantId, actor } = await this.ctx(req)
    return this.finance.receivePurchase(tenantId, actor, id)
  }

  // Reports
  @RequirePermission('finance.view')
  @TenantRoles(...MANAGERS)
  @Get('reports')
  async reports(
    @Req() req: AuthedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const { tenantId } = await this.ctx(req)
    return this.finance.reports(tenantId, this.period(from, to))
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
      throw new BadRequestException('Fichier requis (fileName, mimeType, contentBase64)')
    }
    const { tenantId, actor } = await this.ctx(req)
    const buffer = Buffer.from(body.contentBase64, 'base64')
    if (buffer.length > 8_000_000) {
      throw new BadRequestException('Fichier trop volumineux (max 8 Mo)')
    }
    return this.finance.uploadAttachment(tenantId, actor, {
      originalname: body.fileName,
      mimetype: body.mimeType,
      buffer,
    })
  }

  /** Lecture fichier via URL signée (pas de JWT — signature HMAC). */
  @Get('attachments/file')
  async file(
    @Query('key') key: string,
    @Query('exp') expRaw: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ) {
    const exp = Number(expRaw)
    if (!key || !this.storage.verifySigned(key, exp, sig)) {
      throw new ForbiddenException('Lien expiré ou invalide')
    }
    const stream = this.storage.openStream(key)
    stream.pipe(res)
  }
}
