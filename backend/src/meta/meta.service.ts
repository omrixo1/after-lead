import * as crypto from 'crypto'

import {
  BadRequestException,
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { MetaMetricLevel, OrderStatus, Prisma, type MetaIntegration } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { AnalyticsService } from '../analytics/analytics.service'
import type { ReportingCurrency } from '../currency/money.util'
import { reportingSpendField } from '../currency/money.util'

import type {
  MetaAdAccountDto,
  MetaIntegrationPublicDto,
  MetaIntegrationStatus,
} from './meta.types'
import type { SelectMetaAccountDto } from './dto/select-meta-account.dto'
import { MetaGraphApiService } from './meta-graph-api.service'
import {
  metaUserIdFromSignedPayload,
  parseMetaSignedRequest,
} from './meta-signed-request.util'
import { MetaSyncService } from './meta-sync.service'
import { MetaTokenService } from './meta-token.service'

@Injectable()
export class MetaService {
  private readonly logger = new Logger(MetaService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly graph: MetaGraphApiService,
    private readonly metaToken: MetaTokenService,
    private readonly metaSync: MetaSyncService,
    private readonly analytics: AnalyticsService,
  ) {}

  private requireMetaConfig(key: string): string {
    const value = this.config.get<string>(key)?.trim()
    if (!value) {
      throw new ServiceUnavailableException(
        `Meta OAuth non configuré : définissez ${key} dans backend/.env puis redémarrez le serveur.`,
      )
    }
    return value
  }

  private get appId(): string {
    return this.requireMetaConfig('META_APP_ID')
  }

  private get appSecret(): string {
    return this.requireMetaConfig('META_APP_SECRET')
  }

  private get redirectUri(): string {
    const explicit = this.config.get<string>('META_REDIRECT_URI')?.trim()
    if (explicit) return explicit
    const backend =
      this.config.get<string>('BACKEND_PUBLIC_URL')?.trim() || 'http://localhost:5002'
    return `${backend.replace(/\/$/, '')}/meta/callback`
  }

  private get frontendUrl(): string {
    return (
      this.config.get<string>('FRONTEND_PUBLIC_URL')?.trim() ||
      'http://localhost:3003'
    ).replace(/\/$/, '')
  }

  isTokenExpired(integration: MetaIntegration): boolean {
    if (!integration.tokenExpiresAt) return false
    return new Date() > new Date(integration.tokenExpiresAt)
  }

  isTokenNearExpiry(integration: MetaIntegration): boolean {
    if (!integration.tokenExpiresAt) return false
    const thirtyDaysFromNow = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    return new Date(integration.tokenExpiresAt) < thirtyDaysFromNow
  }

  /** Renouvelle silencieusement les tokens proches de l’expiration (appel status + cron). */
  private async tryRefreshTokenIfNearExpiry(row: MetaIntegration): Promise<MetaIntegration> {
    if (row.status !== 'CONNECTED' || !row.accessToken) return row
    if (this.isTokenExpired(row) || !this.isTokenNearExpiry(row)) return row
    try {
      await this.refreshTokenInternal(row)
      return (
        (await this.findIntegrationByTenant(row.tenantId)) ?? row
      )
    } catch (e) {
      this.logger.warn(`Meta token refresh failed for ${row.tenantId}: ${e}`)
      return row
    }
  }

  toPublicDto(row: MetaIntegration): MetaIntegrationPublicDto {
    return {
      status: row.status as MetaIntegrationStatus,
      metaUserId: row.metaUserId,
      metaUserName: row.metaUserName,
      adAccountId: row.adAccountId,
      adAccountName: row.adAccountName,
      adAccountCurrency: row.adAccountCurrency,
      businessId: row.businessId,
      businessName: row.businessName,
      tokenExpiresAt: row.tokenExpiresAt?.toISOString() ?? null,
      lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
      errorMessage: row.errorMessage,
    }
  }

  async assertTenantExists(tenantId: string): Promise<void> {
    const t = await this.prisma.tenant.findUnique({ where: { id: tenantId } })
    if (!t) throw new BadRequestException('Organisation introuvable.')
  }

  private static readonly OAUTH_STATE_TTL_MS = 10 * 60 * 1000

  private signOAuthStatePayload(payload: string): string {
    return crypto.createHmac('sha256', this.appSecret).update(payload).digest('hex')
  }

  generateOAuthState(tenantId: string): string {
    const timestamp = String(Date.now())
    const payload = `${tenantId}:${timestamp}`
    const sig = this.signOAuthStatePayload(payload)
    return Buffer.from(`${payload}:${sig}`, 'utf8').toString('base64url')
  }

  verifyOAuthState(state: string): string {
    let decoded: string
    try {
      decoded = Buffer.from(state, 'base64url').toString('utf8')
    } catch {
      throw new UnauthorizedException('Invalid OAuth state')
    }
    const parts = decoded.split(':')
    if (parts.length !== 3) {
      throw new UnauthorizedException('Invalid OAuth state')
    }
    const [tenantId, timestamp, sig] = parts
    if (!tenantId?.trim() || !timestamp?.trim() || !sig?.trim()) {
      throw new UnauthorizedException('Invalid OAuth state')
    }
    const ts = Number.parseInt(timestamp, 10)
    if (!Number.isFinite(ts) || Date.now() - ts > MetaService.OAUTH_STATE_TTL_MS) {
      throw new UnauthorizedException('OAuth state expired')
    }
    const payload = `${tenantId}:${timestamp}`
    const expected = this.signOAuthStatePayload(payload)
    const sigBuf = Buffer.from(sig, 'utf8')
    const expectedBuf = Buffer.from(expected, 'utf8')
    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      throw new UnauthorizedException('Invalid OAuth state')
    }
    return tenantId
  }

  buildAuthUrl(tenantId: string): { url: string } {
    const scope = ['ads_read', 'business_management'].join(',')
    const params = new URLSearchParams({
      client_id: this.appId,
      redirect_uri: this.redirectUri,
      scope,
      state: this.generateOAuthState(tenantId),
      response_type: 'code',
    })
    return {
      url: `https://www.facebook.com/${this.graph.apiVersion()}/dialog/oauth?${params.toString()}`,
    }
  }

  private frontendRedirect(query: Record<string, string>): string {
    const base = `${this.frontendUrl}/integrations/meta`
    const qs = new URLSearchParams(query).toString()
    return qs ? `${base}?${qs}` : base
  }

  /** OAuth callback backend-only : échange le code, chiffre le token, redirige le frontend. */
  async handleOAuthCallback(code: string | undefined, state: string | undefined): Promise<string> {
    if (!code?.trim() || !state?.trim()) {
      return this.frontendRedirect({ meta: 'error', reason: 'missing_params' })
    }

    let tenantId: string
    try {
      tenantId = this.verifyOAuthState(state.trim())
    } catch {
      return this.frontendRedirect({ meta: 'error', reason: 'invalid_state' })
    }
    try {
      await this.assertTenantExists(tenantId)
      const longLived = await this.exchangeCodeForLongLivedToken(code.trim())
      const user = await this.fetchMetaUser(longLived.accessToken)

      const tokenExpiresAt = new Date(
        Date.now() + (longLived.expiresInSec ?? 60 * 24 * 60 * 60) * 1000,
      )
      const encryptedToken = this.metaToken.encryptForStorage(longLived.accessToken)

      const existing = await this.prisma.metaIntegration.findUnique({ where: { tenantId } })
      const metaUserChanged =
        existing?.metaUserId != null && existing.metaUserId !== user.id
      const shouldClearAdAccount =
        metaUserChanged ||
        existing?.status === 'DISCONNECTED' ||
        !existing?.adAccountId?.trim()

      if (shouldClearAdAccount) {
        await this.clearCachedMetrics(tenantId)
      }

      const integration = await this.prisma.metaIntegration.upsert({
        where: { tenantId },
        create: {
          tenantId,
          accessToken: encryptedToken,
          tokenExpiresAt,
          metaUserId: user.id,
          metaUserName: user.name,
          status: 'CONNECTED',
          errorMessage: null,
        },
        update: {
          accessToken: encryptedToken,
          tokenExpiresAt,
          metaUserId: user.id,
          metaUserName: user.name,
          status: 'CONNECTED',
          errorMessage: null,
          ...(shouldClearAdAccount
            ? {
                adAccountId: null,
                adAccountName: null,
                adAccountCurrency: null,
                businessId: null,
                businessName: null,
              }
            : {}),
        },
      })

      if (integration.adAccountId?.trim()) {
        this.triggerInitialSync(tenantId)
      }

      return this.frontendRedirect({ meta: 'connected' })
    } catch (err) {
      this.logger.warn(`Meta OAuth callback failed: ${err instanceof Error ? err.message : err}`)
      const reason =
        err instanceof BadRequestException ? 'expired' : 'api_error'
      try {
        await this.prisma.metaIntegration.upsert({
          where: { tenantId },
          create: {
            tenantId,
            accessToken: '',
            status: 'ERROR',
            errorMessage: err instanceof Error ? err.message : 'Erreur OAuth Meta',
          },
          update: {
            status: 'ERROR',
            errorMessage: err instanceof Error ? err.message : 'Erreur OAuth Meta',
          },
        })
      } catch {
        /* tenant may be invalid */
      }
      return this.frontendRedirect({ meta: 'error', reason })
    }
  }

  private async exchangeCodeForLongLivedToken(code: string): Promise<{
    accessToken: string
    expiresInSec?: number
  }> {
    const shortParams = new URLSearchParams({
      client_id: this.appId,
      client_secret: this.appSecret,
      redirect_uri: this.redirectUri,
      code,
    })
    const shortUrl = `${this.graph.graphBase()}/oauth/access_token?${shortParams.toString()}`
    const short = await this.graph.fetchAbsoluteUrl<{ access_token?: string }>(shortUrl)
    if (!short.access_token) {
      throw new BadRequestException('Code OAuth Meta invalide ou expiré.')
    }

    const longParams = new URLSearchParams({
      grant_type: 'fb_exchange_token',
      client_id: this.appId,
      client_secret: this.appSecret,
      fb_exchange_token: short.access_token,
    })
    const longUrl = `${this.graph.graphBase()}/oauth/access_token?${longParams.toString()}`
    const long = await this.graph.fetchAbsoluteUrl<{
      access_token?: string
      expires_in?: number
    }>(longUrl)
    if (!long.access_token) {
      throw new BadGatewayException('Échange token longue durée Meta impossible.')
    }
    return {
      accessToken: long.access_token,
      expiresInSec: long.expires_in,
    }
  }

  private async fetchMetaUser(accessToken: string): Promise<{ id: string; name: string }> {
    const data = await this.graph.getWithAccessToken<{ id?: string; name?: string }>(
      'me',
      accessToken,
      { fields: 'id,name' },
    )
    return { id: data.id ?? '', name: data.name ?? 'Meta User' }
  }

  private async findIntegrationByTenant(tenantId: string): Promise<MetaIntegration | null> {
    try {
      return await this.prisma.metaIntegration.findUnique({ where: { tenantId } })
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2021') {
        this.logger.error(
          'Table MetaIntegration absente — exécuter les migrations Meta.',
        )
        return null
      }
      throw e
    }
  }

  async getStatus(tenantId: string): Promise<MetaIntegrationPublicDto | null> {
    let row = await this.findIntegrationByTenant(tenantId)
    if (!row) return null
    row = await this.tryRefreshTokenIfNearExpiry(row)
    if (this.isTokenExpired(row) && row.status === 'CONNECTED') {
      const updated = await this.prisma.metaIntegration.update({
        where: { tenantId },
        data: { status: 'TOKEN_EXPIRED' },
      })
      return this.toPublicDto(updated)
    }
    return this.toPublicDto(row)
  }

  private async getIntegrationForTenant(tenantId: string): Promise<MetaIntegration> {
    let row = await this.prisma.metaIntegration.findUnique({ where: { tenantId } })
    if (!row || row.status === 'DISCONNECTED' || !row.accessToken) {
      throw new UnauthorizedException({
        error: 'NOT_CONNECTED',
        message: 'Connectez votre compte Meta dans les paramètres.',
      })
    }
    if (this.isTokenExpired(row)) {
      await this.metaToken.markTokenExpired(tenantId)
      throw new UnauthorizedException({
        error: 'TOKEN_EXPIRED',
        message: 'Reconnectez votre compte Meta',
      })
    }
    if (this.isTokenNearExpiry(row)) {
      row = await this.tryRefreshTokenIfNearExpiry(row)
    }
    const fresh =
      (await this.prisma.metaIntegration.findUnique({ where: { tenantId } })) ?? row
    return fresh
  }

  /** Cron : renouvelle les tokens Meta qui expirent dans les 30 prochains jours. */
  async refreshAllNearExpiryTokens(): Promise<void> {
    const rows = await this.prisma.metaIntegration.findMany({
      where: { status: 'CONNECTED' },
    })
    for (const row of rows) {
      if (!row.accessToken) continue
      if (this.isTokenExpired(row) || !this.isTokenNearExpiry(row)) continue
      try {
        await this.refreshTokenInternal(row)
        this.logger.log(`[META-TOKEN] Refreshed token for tenant ${row.tenantId}`)
      } catch (e) {
        this.logger.warn(`[META-TOKEN] Refresh failed for ${row.tenantId}: ${e}`)
      }
    }
  }

  private async refreshTokenInternal(row: MetaIntegration): Promise<void> {
    const plain = this.metaToken.decryptIntegration(row)
    const params = new URLSearchParams({
      grant_type: 'fb_exchange_token',
      client_id: this.appId,
      client_secret: this.appSecret,
      fb_exchange_token: plain,
    })
    const url = `${this.graph.graphBase()}/oauth/access_token?${params.toString()}`
    const data = await this.graph.fetchAbsoluteUrl<{
      access_token?: string
      expires_in?: number
    }>(url, row.tenantId)
    if (!data.access_token) return
    const tokenExpiresAt = new Date(
      Date.now() + (data.expires_in ?? 60 * 24 * 60 * 60) * 1000,
    )
    await this.prisma.metaIntegration.update({
      where: { tenantId: row.tenantId },
      data: {
        accessToken: this.metaToken.encryptForStorage(data.access_token),
        tokenExpiresAt,
        status: 'CONNECTED',
        errorMessage: null,
      },
    })
  }

  async refreshToken(tenantId: string): Promise<MetaIntegrationPublicDto> {
    const row = await this.findIntegrationByTenant(tenantId)
    if (!row || row.status === 'DISCONNECTED' || !row.accessToken) {
      throw new UnauthorizedException({
        error: 'NOT_CONNECTED',
        message: 'Connectez votre compte Meta dans les paramètres.',
      })
    }
    if (this.isTokenExpired(row)) {
      await this.metaToken.markTokenExpired(tenantId)
      throw new UnauthorizedException({
        error: 'TOKEN_EXPIRED',
        message: 'Reconnectez votre compte Meta',
      })
    }
    await this.refreshTokenInternal(row)
    const updated = await this.prisma.metaIntegration.findUniqueOrThrow({
      where: { tenantId },
    })
    return this.toPublicDto(updated)
  }

  async listAdAccounts(tenantId: string): Promise<MetaAdAccountDto[]> {
    const row = await this.getIntegrationForTenant(tenantId)
    const accessToken = this.metaToken.decryptIntegration(row)
    const data = await this.graph.getForTenant<{
      data?: Array<{
        id?: string
        name?: string
        currency?: string
        account_status?: number
        business?: { id?: string; name?: string }
      }>
    }>(tenantId, 'me/adaccounts', accessToken, {
      fields: 'id,name,currency,account_status,business{id,name}',
    })

    return (data.data ?? [])
      .filter((a) => a.account_status === 1 && a.id)
      .map((a) => ({
        id: a.id!,
        name: a.name ?? a.id!,
        currency: a.currency ?? 'TND',
        accountStatus: a.account_status ?? 1,
        businessId: a.business?.id ?? null,
        businessName: a.business?.name ?? null,
      }))
  }

  async selectAccount(
    tenantId: string,
    dto: SelectMetaAccountDto,
  ): Promise<MetaIntegrationPublicDto> {
    const row = await this.getIntegrationForTenant(tenantId)
    const adAccountChanged = row.adAccountId?.trim() !== dto.adAccountId.trim()
    if (adAccountChanged) {
      await this.clearCachedMetrics(tenantId)
    }
    const updated = await this.prisma.metaIntegration.update({
      where: { tenantId },
      data: {
        adAccountId: dto.adAccountId,
        adAccountName: dto.adAccountName,
        adAccountCurrency: dto.adAccountCurrency?.trim() || 'TND',
        businessId: dto.businessId?.trim() || null,
        businessName: dto.businessName?.trim() || null,
        status: 'CONNECTED',
        errorMessage: null,
      },
    })
    this.triggerInitialSync(tenantId)
    return this.toPublicDto(updated)
  }

  /** Sync immédiate après OAuth / sélection compte (ne pas attendre le cron horaire). */
  private triggerInitialSync(tenantId: string): void {
    void this.metaSync.syncTenant(tenantId, { days: 35 }).catch((err) => {
      this.logger.warn(
        `[META] Initial sync failed: ${err instanceof Error ? err.message : String(err)}`,
      )
    })
  }

  /** Supprime le cache MetaDailyMetric (compte pub. ou déconnexion changés). */
  private async clearCachedMetrics(tenantId: string): Promise<void> {
    const { count } = await this.prisma.metaDailyMetric.deleteMany({ where: { tenantId } })
    if (count > 0) {
      this.logger.log(`[META] Cleared ${count} cached metric row(s) for tenant=${tenantId}`)
    }
  }

  async disconnect(tenantId: string): Promise<MetaIntegrationPublicDto> {
    const row = await this.prisma.metaIntegration.findUnique({ where: { tenantId } })
    if (!row) {
      return {
        status: 'DISCONNECTED',
        metaUserId: null,
        metaUserName: null,
        adAccountId: null,
        adAccountName: null,
        adAccountCurrency: null,
        businessId: null,
        businessName: null,
        tokenExpiresAt: null,
        lastSyncAt: null,
        errorMessage: null,
      }
    }
    await this.clearCachedMetrics(tenantId)
    const updated = await this.prisma.metaIntegration.update({
      where: { tenantId },
      data: {
        accessToken: '',
        tokenExpiresAt: null,
        metaUserId: null,
        metaUserName: null,
        adAccountId: null,
        adAccountName: null,
        adAccountCurrency: null,
        businessId: null,
        businessName: null,
        status: 'DISCONNECTED',
        errorMessage: null,
        lastSyncAt: null,
      },
    })
    return this.toPublicDto(updated)
  }

  async manualSync(tenantId: string): Promise<{ rowsUpserted: number; lastSyncAt: string }> {
    await this.getIntegrationForTenant(tenantId)
    const result = await this.metaSync.syncTenant(tenantId, { days: 35 })
    const row = await this.prisma.metaIntegration.findUniqueOrThrow({ where: { tenantId } })
    return {
      rowsUpserted: result.rowsUpserted,
      lastSyncAt: row.lastSyncAt?.toISOString() ?? new Date().toISOString(),
    }
  }

  private parseDateRange(from: string, to: string) {
    const fromDate = new Date(`${from}T00:00:00.000Z`)
    const toDate = new Date(`${to}T23:59:59.999Z`)
    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      throw new BadRequestException('Plage de dates invalide (from / to).')
    }
    return { fromDate, toDate }
  }

  /** Lecture DB uniquement — jamais d’appel Insights Meta depuis le frontend. */
  async getMetricsSummary(
    tenantId: string,
    from: string,
    to: string,
    reportingCurrency: ReportingCurrency = 'TND',
  ) {
    await this.getIntegrationForTenant(tenantId)
    const { fromDate, toDate } = this.parseDateRange(from, to)
    const row = await this.prisma.metaIntegration.findUniqueOrThrow({ where: { tenantId } })
    const spendField = reportingSpendField(reportingCurrency)

    const rows = await this.prisma.metaDailyMetric.findMany({
      where: {
        tenantId,
        level: MetaMetricLevel.ACCOUNT,
        date: { gte: fromDate, lte: toDate },
      },
    })

    type SummaryAgg = {
      totalSpend: number
      totalImpressions: number
      totalClicks: number
      totalPurchases: number
      cpm: number
      cpc: number
      ctr: number
    }
    const initial: SummaryAgg = {
      totalSpend: 0,
      totalImpressions: 0,
      totalClicks: 0,
      totalPurchases: 0,
      cpm: 0,
      cpc: 0,
      ctr: 0,
    }
    const agg = rows.reduce<
      SummaryAgg & { totalSpendUsd: number; totalSpendTnd: number }
    >(
      (acc, r) => {
        const spendUsd =
          r.spendUsd > 0 ? r.spendUsd : r.currency.toUpperCase() === 'USD' ? r.spend : 0
        const spendTnd =
          r.spendTnd > 0 ? r.spendTnd : r.currency.toUpperCase() === 'TND' ? r.spend : 0
        const normalized =
          r[spendField] > 0
            ? r[spendField]
            : r.currency.toUpperCase() === reportingCurrency
              ? r.spend
              : 0
        acc.totalSpend += normalized
        acc.totalSpendUsd += spendUsd
        acc.totalSpendTnd += spendTnd
        acc.totalImpressions += r.impressions
        acc.totalClicks += r.clicks
        acc.totalPurchases += r.purchases
        if (r.cpm) acc.cpm = r.cpm
        if (r.cpc) acc.cpc = r.cpc
        if (r.ctr) acc.ctr = r.ctr
        return acc
      },
      { ...initial, totalSpendUsd: 0, totalSpendTnd: 0 },
    )

    return {
      ...agg,
      currency: reportingCurrency,
      totalSpendUsd: agg.totalSpendUsd,
      totalSpendTnd: agg.totalSpendTnd,
      accountCurrency: row.adAccountCurrency ?? 'USD',
      cached: true,
      lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
      hasData: rows.length > 0,
    }
  }

  async getMetricsCampaigns(tenantId: string, from: string, to: string) {
    await this.getIntegrationForTenant(tenantId)
    const { fromDate, toDate } = this.parseDateRange(from, to)

    const rows = await this.prisma.metaDailyMetric.findMany({
      where: {
        tenantId,
        level: MetaMetricLevel.CAMPAIGN,
        date: { gte: fromDate, lte: toDate },
      },
    })

    const byCampaign = new Map<
      string,
      {
        campaignId: string
        campaignName: string
        spend: number
        spendUsd: number
        spendTnd: number
        currency: string
        impressions: number
        clicks: number
        purchases: number
        purchaseValue: number
        cpm: number
        cpc: number
        ctr: number
      }
    >()

    for (const r of rows) {
      const existing = byCampaign.get(r.campaignId) ?? {
        campaignId: r.campaignId,
        campaignName: r.campaignName ?? r.campaignId,
        spend: 0,
        spendUsd: 0,
        spendTnd: 0,
        currency: r.currency,
        impressions: 0,
        clicks: 0,
        purchases: 0,
        purchaseValue: 0,
        cpm: 0,
        cpc: 0,
        ctr: 0,
      }
      existing.spend += r.spend
      existing.spendUsd += r.spendUsd
      existing.spendTnd += r.spendTnd
      existing.impressions += r.impressions
      existing.clicks += r.clicks
      existing.purchases += r.purchases
      existing.purchaseValue += r.purchaseValue
      if (r.campaignName) existing.campaignName = r.campaignName
      if (r.cpm) existing.cpm = r.cpm
      if (r.cpc) existing.cpc = r.cpc
      if (r.ctr) existing.ctr = r.ctr
      byCampaign.set(r.campaignId, existing)
    }

    return [...byCampaign.values()].map((c) => ({
      campaignId: c.campaignId,
      campaignName: c.campaignName,
      spend: c.spend,
      spendUsd: c.spendUsd,
      spendTnd: c.spendTnd,
      currency: c.currency,
      impressions: c.impressions,
      clicks: c.clicks,
      cpm: c.cpm,
      cpc: c.cpc,
      ctr: c.ctr,
      purchases: c.purchases,
      costPerPurchase: c.purchases > 0 ? c.spend / c.purchases : 0,
      metaRoas: c.spend > 0 ? c.purchaseValue / c.spend : 0,
    }))
  }

  /** Dashboard campaign filter dropdown. */
  async listCampaignsForFilter(
    tenantId: string,
    from: string,
    to: string,
    reporting: ReportingCurrency = 'TND',
  ) {
    const campaigns = await this.getMetricsCampaigns(tenantId, from, to)
    const spendField = reportingSpendField(reporting)
    return campaigns
      .filter((c) => {
        const spend =
          spendField === 'spendUsd'
            ? c.spendUsd > 0
              ? c.spendUsd
              : c.currency.toUpperCase() === 'USD'
                ? c.spend
                : 0
            : c.spendTnd > 0
              ? c.spendTnd
              : c.currency.toUpperCase() === 'TND'
                ? c.spend
                : 0
        return spend > 0
      })
      .map((c) => {
        const totalSpend =
          spendField === 'spendUsd'
            ? c.spendUsd > 0
              ? c.spendUsd
              : c.currency.toUpperCase() === 'USD'
                ? c.spend
                : 0
            : c.spendTnd > 0
              ? c.spendTnd
              : c.currency.toUpperCase() === 'TND'
                ? c.spend
                : 0
        return {
          campaignId: c.campaignId,
          campaignName: c.campaignName,
          totalSpend: Math.round(totalSpend * 1000) / 1000,
          level: 'CAMPAIGN' as const,
        }
      })
      .sort((a, b) => b.totalSpend - a.totalSpend)
  }

  private async computeBeRoas(
    tenantId: string,
    from: string,
    to: string,
    reporting: ReportingCurrency = 'TND',
  ): Promise<number> {
    const { fromDate, toDate } = this.parseDateRange(from, to)
    return this.analytics.computeBeRoasForPeriod(tenantId, fromDate, toDate, reporting)
  }

  /**
   * ROAS ERP (métrique principale) = revenu commandes confirmées / dépenses Meta.
   * Dépend de UniversalOrder.utmCampaign renseigné à la création commande.
   */
  async getMetricsCrossReference(
    tenantId: string,
    from: string,
    to: string,
    reportingCurrency: ReportingCurrency = 'TND',
  ) {
    const campaigns = await this.getMetricsCampaigns(tenantId, from, to)
    const beRoasUsd = await this.computeBeRoas(tenantId, from, to, 'USD')
    const beRoasTnd = await this.computeBeRoas(tenantId, from, to, 'TND')
    const { fromDate, toDate } = this.parseDateRange(from, to)

    const result = []
    for (const c of campaigns) {
      const orders = await this.prisma.universalOrder.findMany({
        where: {
          tenantId,
          OR: [{ utmCampaign: c.campaignId }, { utmCampaign: c.campaignName }],
          firstSeenAt: { gte: fromDate, lte: toDate },
        },
        select: { status: true, totalPrice: true, amountUsd: true, amountTnd: true, currency: true },
      })
      const erpOrders = orders.length
      const erpConfirmed = orders.filter(
        (o) => o.status === OrderStatus.CONFIRMED || o.status === OrderStatus.SHIPPED,
      ).length
      const confirmed = orders.filter(
        (o) => o.status === OrderStatus.CONFIRMED || o.status === OrderStatus.SHIPPED,
      )

      const sumRevenue = (field: 'amountUsd' | 'amountTnd', fallback: 'USD' | 'TND') =>
        confirmed.reduce((s, o) => {
          const v = o[field]
          if (v != null && v > 0) return s + v
          if (o.currency.toUpperCase() === fallback) return s + o.totalPrice
          return s
        }, 0)

      const erpRevenueUsd = sumRevenue('amountUsd', 'USD')
      const erpRevenueTnd = sumRevenue('amountTnd', 'TND')

      const campaignSpendUsd =
        c.spendUsd > 0
          ? c.spendUsd
          : c.currency.toUpperCase() === 'USD'
            ? c.spend
            : 0
      const campaignSpendTnd =
        c.spendTnd > 0
          ? c.spendTnd
          : c.currency.toUpperCase() === 'TND'
            ? c.spend
            : 0

      const campaignSpend =
        reportingCurrency === 'USD' ? campaignSpendUsd : campaignSpendTnd
      const erpRevenue = reportingCurrency === 'USD' ? erpRevenueUsd : erpRevenueTnd

      const realROASUsd = campaignSpendUsd > 0 ? erpRevenueUsd / campaignSpendUsd : 0
      const realROASTnd = campaignSpendTnd > 0 ? erpRevenueTnd / campaignSpendTnd : 0
      const realROAS = campaignSpend > 0 ? erpRevenue / campaignSpend : 0
      const metaRoas = c.metaRoas
      const costPerConfirmedOrderUsd =
        erpConfirmed > 0 ? campaignSpendUsd / erpConfirmed : 0
      const costPerConfirmedOrderTnd =
        erpConfirmed > 0 ? campaignSpendTnd / erpConfirmed : 0
      const costPerConfirmedOrder = erpConfirmed > 0 ? campaignSpend / erpConfirmed : 0
      const beRoas = reportingCurrency === 'USD' ? beRoasUsd : beRoasTnd

      result.push({
        campaignId: c.campaignId,
        campaignName: c.campaignName,
        metaSpend: campaignSpend,
        metaSpendUsd: campaignSpendUsd,
        metaSpendTnd: campaignSpendTnd,
        metaPurchases: c.purchases,
        metaRoas,
        erpOrders,
        erpConfirmed,
        erpRevenue,
        erpRevenueUsd,
        erpRevenueTnd,
        realROAS,
        realROASUsd,
        realROASTnd,
        costPerConfirmedOrder,
        costPerConfirmedOrderUsd,
        costPerConfirmedOrderTnd,
        roasVsBreakeven: beRoas > 0 ? realROAS / beRoas : 0,
      })
    }
    return result
  }

  /** Callback Meta Deauthorize — utilisateur retire l’app Facebook. */
  async handleDeauthorizeSignedRequest(signedRequest: string): Promise<void> {
    const payload = parseMetaSignedRequest(signedRequest, this.appSecret)
    const metaUserId = metaUserIdFromSignedPayload(payload)
    await this.deauthorizeByMetaUserId(metaUserId)
  }

  /** Callback Meta Data Deletion — suppression des données utilisateur. */
  async handleDataDeletionSignedRequest(signedRequest: string): Promise<{
    url: string
    confirmation_code: string
  }> {
    const payload = parseMetaSignedRequest(signedRequest, this.appSecret)
    const metaUserId = metaUserIdFromSignedPayload(payload)
    return this.deleteIntegrationByMetaUserId(metaUserId)
  }

  private async deauthorizeByMetaUserId(metaUserId: string): Promise<void> {
    const row = await this.prisma.metaIntegration.findFirst({
      where: { metaUserId },
    })
    if (!row) {
      this.logger.log(`[META] deauthorize: aucune intégration pour metaUserId=${metaUserId}`)
      return
    }

    await this.clearCachedMetrics(row.tenantId)
    await this.prisma.metaIntegration.update({
      where: { id: row.id },
      data: {
        status: 'DISCONNECTED',
        accessToken: '',
        tokenExpiresAt: null,
        metaUserId: null,
        metaUserName: null,
        adAccountId: null,
        adAccountName: null,
        adAccountCurrency: null,
        businessId: null,
        businessName: null,
        lastSyncAt: null,
        errorMessage: null,
      },
    })

    this.logger.log(
      `[META] deauthorize: tenant=${row.tenantId} metaUserId=${metaUserId} → DISCONNECTED`,
    )
  }

  private async deleteIntegrationByMetaUserId(metaUserId: string): Promise<{
    url: string
    confirmation_code: string
  }> {
    const confirmation_code = crypto.randomBytes(16).toString('hex')
    const url = `${this.frontendUrl}/integrations/meta?deletion=${encodeURIComponent(confirmation_code)}`

    const row = await this.prisma.metaIntegration.findFirst({
      where: { metaUserId },
    })

    if (row) {
      await this.clearCachedMetrics(row.tenantId)
      await this.prisma.metaIntegration.delete({ where: { id: row.id } })
      this.logger.log(
        `[META] data-deletion: tenant=${row.tenantId} metaUserId=${metaUserId} supprimé`,
      )
    } else {
      this.logger.log(`[META] data-deletion: aucune intégration pour metaUserId=${metaUserId}`)
    }

    return { url, confirmation_code }
  }
}
