import { BadRequestException, Injectable, Logger } from '@nestjs/common'
import { MetaMetricLevel, type MetaIntegration } from '@prisma/client'

import { PrismaService } from '../prisma/prisma.service'
import { FxService } from '../currency/fx.service'
import { normalizeMetaSpend } from '../currency/money.util'

import { MetaGraphApiService } from './meta-graph-api.service'
import { MetaTokenService } from './meta-token.service'

function formatYmd(d: Date): string {
  return d.toISOString().slice(0, 10)
}

function addDays(d: Date, days: number): Date {
  const x = new Date(d)
  x.setUTCDate(x.getUTCDate() + days)
  return x
}

@Injectable()
export class MetaSyncService {
  private readonly logger = new Logger(MetaSyncService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly graph: MetaGraphApiService,
    private readonly metaToken: MetaTokenService,
    private readonly fx: FxService,
  ) {}

  private parseInsightsRow(raw: Record<string, unknown>) {
    const spend = Number.parseFloat(String(raw.spend ?? 0)) || 0
    const impressions = Number.parseInt(String(raw.impressions ?? 0), 10) || 0
    const clicks = Number.parseInt(String(raw.clicks ?? 0), 10) || 0
    const cpm = Number.parseFloat(String(raw.cpm ?? 0)) || 0
    const cpc = Number.parseFloat(String(raw.cpc ?? 0)) || 0
    const ctr = Number.parseFloat(String(raw.ctr ?? 0)) || 0
    const actions = Array.isArray(raw.actions) ? raw.actions : []
    const actionValues = Array.isArray(raw.action_values) ? raw.action_values : []
    let purchases = 0
    let purchaseValue = 0
    for (const a of actions) {
      if (!a || typeof a !== 'object') continue
      const act = a as { action_type?: string; value?: string }
      if (
        act.action_type === 'purchase' ||
        act.action_type === 'omni_purchase' ||
        act.action_type === 'offsite_conversion.fb_pixel_purchase'
      ) {
        purchases += Number.parseInt(String(act.value ?? 0), 10) || 0
      }
    }
    for (const a of actionValues) {
      if (!a || typeof a !== 'object') continue
      const act = a as { action_type?: string; value?: string }
      if (
        act.action_type === 'purchase' ||
        act.action_type === 'omni_purchase' ||
        act.action_type === 'offsite_conversion.fb_pixel_purchase'
      ) {
        purchaseValue += Number.parseFloat(String(act.value ?? 0)) || 0
      }
    }
    return { spend, impressions, clicks, cpm, cpc, ctr, purchases, purchaseValue }
  }

  private requireSyncableIntegration(row: MetaIntegration | null): MetaIntegration {
    if (!row || row.status !== 'CONNECTED' || !row.accessToken?.trim()) {
      throw new BadRequestException({
        error: 'NOT_CONNECTED',
        message: 'Connectez Meta et sélectionnez un compte publicitaire.',
      })
    }
    if (!row.adAccountId?.trim()) {
      throw new BadRequestException({
        error: 'NO_ACCOUNT_SELECTED',
        message: 'Sélectionnez un compte publicitaire Meta.',
      })
    }
    return row
  }

  async syncTenant(tenantId: string, options?: { days?: number }): Promise<{ rowsUpserted: number }> {
    const row = this.requireSyncableIntegration(
      await this.prisma.metaIntegration.findUnique({ where: { tenantId } }),
    )
    const accessToken = this.metaToken.decryptIntegration(row)
    const days = options?.days ?? 7
    const to = formatYmd(new Date())
    const from = formatYmd(addDays(new Date(), -(days - 1)))
    const currency = row.adAccountCurrency ?? 'USD'
    const adAccountId = row.adAccountId!.trim()
    const usdToTnd = await this.fx.getRate('USD', 'TND')

    const [accountRows, campaignRows] = await Promise.all([
      this.graph.fetchInsights(tenantId, adAccountId, accessToken, from, to, 'account'),
      this.graph.fetchInsights(tenantId, adAccountId, accessToken, from, to, 'campaign'),
    ])

    let rowsUpserted = 0
    const now = new Date()

    for (const raw of accountRows) {
      const dateStr = String(raw.date_start ?? '').slice(0, 10)
      if (!dateStr) continue
      const metrics = this.parseInsightsRow(raw)
      const spendNorm = normalizeMetaSpend(metrics.spend, currency, usdToTnd)
      await this.prisma.metaDailyMetric.upsert({
        where: {
          tenantId_date_level_campaignId: {
            tenantId,
            date: new Date(`${dateStr}T00:00:00.000Z`),
            level: MetaMetricLevel.ACCOUNT,
            campaignId: '',
          },
        },
        create: {
          tenantId,
          date: new Date(`${dateStr}T00:00:00.000Z`),
          level: MetaMetricLevel.ACCOUNT,
          campaignId: '',
          spend: metrics.spend,
          spendUsd: spendNorm.spendUsd,
          spendTnd: spendNorm.spendTnd,
          fxRateUsed: spendNorm.fxRateUsed,
          impressions: metrics.impressions,
          clicks: metrics.clicks,
          purchases: metrics.purchases,
          purchaseValue: metrics.purchaseValue,
          cpm: metrics.cpm,
          cpc: metrics.cpc,
          ctr: metrics.ctr,
          currency,
          syncedAt: now,
        },
        update: {
          spend: metrics.spend,
          spendUsd: spendNorm.spendUsd,
          spendTnd: spendNorm.spendTnd,
          fxRateUsed: spendNorm.fxRateUsed,
          impressions: metrics.impressions,
          clicks: metrics.clicks,
          purchases: metrics.purchases,
          purchaseValue: metrics.purchaseValue,
          cpm: metrics.cpm,
          cpc: metrics.cpc,
          ctr: metrics.ctr,
          currency,
          syncedAt: now,
        },
      })
      rowsUpserted += 1
    }

    for (const raw of campaignRows) {
      const dateStr = String(raw.date_start ?? '').slice(0, 10)
      const campaignId = String(raw.campaign_id ?? '').trim()
      if (!dateStr || !campaignId) continue
      const metrics = this.parseInsightsRow(raw)
      const campaignName = String(raw.campaign_name ?? campaignId)
      const spendNorm = normalizeMetaSpend(metrics.spend, currency, usdToTnd)
      await this.prisma.metaDailyMetric.upsert({
        where: {
          tenantId_date_level_campaignId: {
            tenantId,
            date: new Date(`${dateStr}T00:00:00.000Z`),
            level: MetaMetricLevel.CAMPAIGN,
            campaignId,
          },
        },
        create: {
          tenantId,
          date: new Date(`${dateStr}T00:00:00.000Z`),
          level: MetaMetricLevel.CAMPAIGN,
          campaignId,
          campaignName,
          spend: metrics.spend,
          spendUsd: spendNorm.spendUsd,
          spendTnd: spendNorm.spendTnd,
          fxRateUsed: spendNorm.fxRateUsed,
          impressions: metrics.impressions,
          clicks: metrics.clicks,
          purchases: metrics.purchases,
          purchaseValue: metrics.purchaseValue,
          cpm: metrics.cpm,
          cpc: metrics.cpc,
          ctr: metrics.ctr,
          currency,
          syncedAt: now,
        },
        update: {
          campaignName,
          spend: metrics.spend,
          spendUsd: spendNorm.spendUsd,
          spendTnd: spendNorm.spendTnd,
          fxRateUsed: spendNorm.fxRateUsed,
          impressions: metrics.impressions,
          clicks: metrics.clicks,
          purchases: metrics.purchases,
          purchaseValue: metrics.purchaseValue,
          cpm: metrics.cpm,
          cpc: metrics.cpc,
          ctr: metrics.ctr,
          currency,
          syncedAt: now,
        },
      })
      rowsUpserted += 1
    }

    await this.prisma.metaIntegration.update({
      where: { tenantId },
      data: { lastSyncAt: now, errorMessage: null },
    })

    this.logger.log(`[META-SYNC] tenant=${tenantId} upserted=${rowsUpserted} (${from}→${to})`)
    return { rowsUpserted }
  }

  async syncAllConnected(): Promise<void> {
    const integrations = await this.prisma.metaIntegration.findMany({
      where: {
        status: 'CONNECTED',
        adAccountId: { not: null },
        NOT: { accessToken: '' },
      },
      select: { tenantId: true },
    })

    for (const { tenantId } of integrations) {
      try {
        await this.syncTenant(tenantId, { days: 7 })
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        this.logger.warn(`[META-SYNC] Failed tenant=${tenantId}: ${msg}`)
        await this.prisma.metaIntegration.update({
          where: { tenantId },
          data: { errorMessage: msg.slice(0, 500) },
        })
      }
    }
  }
}
