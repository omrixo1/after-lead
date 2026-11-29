import { Inject, Injectable, Optional, forwardRef } from '@nestjs/common'

import { type ApiText, obsText } from '../../common/api-text'
import {
  InventoryConsistencyService,
  type TenantConsistencyReport,
} from '../../inventory/inventory-consistency.service'
import { PrismaService } from '../../prisma/prisma.service'
import { formatDurationFr } from './format-duration'
import { NotificationsService } from './notifications.service'
import { PublicApiUrlService } from './public-api-url.service'

export type AppsAlert = {
  severity: 'P0' | 'P1' | 'P2'
  code: string
  title: string
  detail: string
  /** Translatable `title` / `detail` (catalog code + params); the FR strings stay for older clients. */
  titleText?: ApiText
  detailText?: ApiText
  href?: string
  meta?: Record<string, unknown>
}

@Injectable()
export class AppsObservabilityService {
  private readonly runtimeAlerts: AppsAlert[] = []

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly publicApi?: PublicApiUrlService,
    @Optional()
    @Inject(forwardRef(() => InventoryConsistencyService))
    private readonly inventoryConsistency?: InventoryConsistencyService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  /** Latest persisted stock consistency report per workspace (last 3 days), worst first. */
  async inventoryConsistencyReports() {
    if (!this.inventoryConsistency) return { items: [] }
    const rows = await this.inventoryConsistency.latestReports({ sinceHours: 72 })
    return {
      items: rows
        .map((row) => ({ id: row.id, createdAt: row.createdAt, ...(row.report as unknown as TenantConsistencyReport) }))
        .sort((a, b) => b.mismatches - a.mismatches),
    }
  }

  reportRuntimeAlert(alert: AppsAlert) {
    this.runtimeAlerts.unshift(alert)
    if (this.runtimeAlerts.length > 30) this.runtimeAlerts.length = 30
  }

  async collectAlerts(): Promise<{ alerts: AppsAlert[]; generatedAt: string }> {
    const alerts: AppsAlert[] = [...this.runtimeAlerts]
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000)

    const expectedCallback = this.publicApi?.webhookCallbackUrl()
    const publicApiUrl = this.publicApi?.getBaseUrl()
    if (this.publicApi?.getBlockedReason()) {
      alerts.push({
        severity: 'P0',
        code: 'public_api_url_blocked',
        ...obsText('title', 'apps.obs.publicApiBlocked'),
        detail: this.publicApi.getBlockedReason()!,
        href: '/monitoring',
        meta: { publicApiUrl },
      })
    }

    const deadCount = await this.prisma.webhookReceipt.count({
      where: { status: 'DEAD' },
    })
    if (deadCount > 0) {
      alerts.push({
        severity: 'P0',
        code: 'dead_receipts',
        ...obsText('title', 'apps.obs.deadReceipts', { count: deadCount }),
        ...obsText('detail', 'apps.obs.deadReceiptsDetail'),
        href: '/monitoring',
        meta: { deadCount },
      })
    }

    const authFailing = await this.prisma.appConnection.findMany({
      where: { authFailureCount: { gte: 1 }, provider: 'shopify' },
      select: {
        id: true,
        externalAccountId: true,
        authFailureCount: true,
        status: true,
        tenant: { select: { name: true } },
      },
      take: 50,
    })
    for (const c of authFailing) {
      alerts.push({
        severity: c.authFailureCount >= 3 ? 'P0' : 'P1',
        code: 'auth_failure',
        title: `Auth Shopify ${c.externalAccountId}`,
        detail: `${c.tenant.name}: authFailureCount=${c.authFailureCount} status=${c.status}`,
        href: `/merchants`,
        meta: { connectionId: c.id, authFailureCount: c.authFailureCount },
      })
    }

    const bootFails = await this.prisma.appConnection.findMany({
      where: { lastBootResyncError: { not: null }, provider: 'shopify' },
      select: {
        id: true,
        externalAccountId: true,
        lastBootResyncError: true,
        tenant: { select: { name: true } },
      },
      take: 30,
    })
    for (const c of bootFails) {
      alerts.push({
        severity: 'P1',
        code: 'boot_resync_failed',
        ...obsText('title', 'apps.obs.bootResyncFailed', { account: c.externalAccountId }),
        detail: `${c.tenant.name}: ${c.lastBootResyncError}`,
        meta: { connectionId: c.id },
      })
    }

    const reconcileFails = await this.prisma.appConnection.findMany({
      where: { lastReconcileError: { not: null }, status: 'CONNECTED', provider: 'shopify' },
      select: {
        id: true,
        externalAccountId: true,
        lastReconcileError: true,
        tenant: { select: { name: true } },
      },
      take: 30,
    })
    for (const c of reconcileFails) {
      alerts.push({
        severity: 'P1',
        code: 'reconcile_error',
        ...obsText('title', 'apps.obs.reconcileError', { account: c.externalAccountId }),
        detail: `${c.tenant.name}: ${c.lastReconcileError}`,
        meta: { connectionId: c.id },
      })
    }

    // CONNECTED : sync/reconcile plus récent que les webhooks (seuil 15 min) → chemin live cassé
    const since15m = new Date(Date.now() - 15 * 60 * 1000)
    const silentWebhooks = await this.prisma.appConnection.findMany({
      where: {
        provider: 'shopify',
        status: 'CONNECTED',
        lastReconciledAt: { gte: since15m },
        OR: [{ lastWebhookAt: null }, { lastWebhookAt: { lt: since15m } }],
      },
      select: {
        id: true,
        externalAccountId: true,
        lastWebhookAt: true,
        lastReconciledAt: true,
        lastSyncAt: true,
        tenant: { select: { name: true } },
      },
      take: 30,
    })
    for (const c of silentWebhooks) {
      // Uniquement si la sync a vraiment « rattrapé » des commandes après le silence webhook
      const webhookAt = c.lastWebhookAt?.getTime() ?? 0
      const syncAt = Math.max(
        c.lastReconciledAt?.getTime() ?? 0,
        c.lastSyncAt?.getTime() ?? 0,
      )
      if (syncAt <= webhookAt) continue
      const silentMs = Date.now() - (webhookAt || syncAt)
      const silentLabel = formatDurationFr(silentMs)
      const silentAlert = {
        severity: 'P0' as const,
        code: 'webhook_path_silent',
        ...obsText('title', 'apps.obs.webhookPathSilent', { durationMs: silentMs }),
        ...obsText('detail', 'apps.obs.webhookPathSilentDetail', {
          tenant: c.tenant.name,
          account: c.externalAccountId,
          lastWebhookAt: c.lastWebhookAt?.toISOString() ?? 'never',
          lastReconciledAt: c.lastReconciledAt?.toISOString() ?? 'never',
        }),
        href: '/monitoring',
        meta: {
          connectionId: c.id,
          silentMs,
          silentLabel,
          lastWebhookAt: c.lastWebhookAt?.toISOString() ?? null,
          lastReconciledAt: c.lastReconciledAt?.toISOString() ?? null,
        },
      }
      alerts.push(silentAlert)
      await this.notifications
        ?.notifyPlatformAdminsDeduped({
          type: 'webhook_path_silent',
          title: silentAlert.title,
          body: silentAlert.detail,
          href: `/merchants`,
          meta: silentAlert.meta,
        })
        .catch(() => undefined)
    }

    if (expectedCallback) {
      const connected = await this.prisma.appConnection.findMany({
        where: { provider: 'shopify', status: 'CONNECTED' },
        select: {
          id: true,
          externalAccountId: true,
          lastRegisteredCallbackUrl: true,
          settings: true,
          tenant: { select: { name: true } },
        },
      })
      const mismatched = connected
        .filter((c) => c.lastRegisteredCallbackUrl !== (this.publicApi?.webhookCallbackUrl(c) ?? expectedCallback))
        .slice(0, 50)
      for (const c of mismatched) {
        const expectedCallback = this.publicApi?.webhookCallbackUrl(c) ?? ''
        alerts.push({
          severity: 'P0',
          code: 'webhook_callback_mismatch',
          title: `Callback Shopify ≠ PUBLIC_API_URL — ${c.externalAccountId}`,
          detail: `${c.tenant.name}: registered=${c.lastRegisteredCallbackUrl ?? '(never)'} · expected=${expectedCallback}`,
          href: '/monitoring',
          meta: {
            connectionId: c.id,
            registered: c.lastRegisteredCallbackUrl,
            expected: expectedCallback,
            publicApiUrl,
          },
        })
      }
    }

    if (this.inventoryConsistency) {
      try {
        // The nightly check persists its reports: read the latest one per tenant (never re-run the check here).
        const rows = await this.inventoryConsistency.latestReports({ onlyMismatches: true, sinceHours: 48 })
        for (const row of rows) {
          const r = row.report as unknown as TenantConsistencyReport
          const kinds = Object.entries(r.byKind ?? {})
            .map(([k, n]) => `${k}=${n}`)
            .join(', ')
          alerts.push({
            severity: 'P1',
            code: 'inventory_consistency_mismatch',
            ...obsText('title', 'apps.obs.stockMismatch', { tenant: r.tenantName }),
            detail: `${row.mismatches} (${kinds})`,
            href: '/monitoring',
            meta: { tenantId: row.tenantId, mismatches: row.mismatches, byKind: r.byKind, checkedAt: r.checkedAt },
          })
        }
      } catch {
        /* Monitoring ne doit pas tomber si le check stock échoue */
      }
    }

    try {
      const orphans = await this.prisma.warehouse.findMany({
        where: { externalLocationMissing: true, archivedAt: null },
        select: {
          id: true,
          name: true,
          tenantId: true,
          active: true,
          tenant: { select: { name: true } },
        },
        take: 50,
      })
      for (const w of orphans) {
        alerts.push({
          severity: 'P1',
          code: 'shopify_location_missing',
          ...obsText('title', 'apps.obs.shopifyLocationMissing', { warehouse: w.name }),
          ...obsText('detail', 'apps.obs.shopifyLocationMissingDetail', { tenant: w.tenant.name }),
          href: '/app/products/locations',
          meta: {
            tenantId: w.tenantId,
            warehouseId: w.id,
            warehouseName: w.name,
            active: w.active,
          },
        })
      }
    } catch {
      /* ignore */
    }

    try {
      const unknown = await this.prisma.shipmentEvent.groupBy({
        by: ['rawStatus'],
        where: { source: 'shipper', message: 'Statut inconnu' },
        _count: { _all: true },
      })
      if (unknown.length) {
        const lines = unknown
          .sort((a, b) => b._count._all - a._count._all)
          .map((row) => `${row.rawStatus} (${row._count._all})`)
        alerts.push({
          severity: 'P1',
          code: 'shipper_unknown_status',
          ...obsText('title', 'apps.obs.shipperUnknownStatuses'),
          detail: lines.join(', '),
          href: '/monitoring',
          meta: { statuses: unknown.map((row) => ({ raw: row.rawStatus, count: row._count._all })) },
        })
      }
    } catch {
      /* Monitoring ne doit pas tomber si le journal Shipper est indisponible */
    }

    try {
      const unknown = await this.prisma.shipmentEvent.groupBy({
        by: ['rawStatus'],
        where: { source: 'intigo', message: 'Statut inconnu' },
        _count: { _all: true },
      })
      if (unknown.length) {
        const lines = unknown
          .sort((a, b) => b._count._all - a._count._all)
          .map((row) => `${row.rawStatus} (${row._count._all})`)
        alerts.push({
          severity: 'P1',
          code: 'intigo_unknown_status',
          ...obsText('title', 'apps.obs.intigoUnknownStatuses'),
          detail: lines.join(', '),
          href: '/monitoring',
          meta: { statuses: unknown.map((row) => ({ raw: row.rawStatus, count: row._count._all })) },
        })
      }
    } catch {
      /* Monitoring ne doit pas tomber si le journal Intigo est indisponible */
    }

    try {
      const unmatched = await this.prisma.carrierRegion.count({
        where: { carrierKey: 'intigo', matchKind: { in: ['unmatched', 'fuzzy'] } },
      })
      if (unmatched > 0) {
        alerts.push({
          severity: 'P2',
          code: 'intigo_region_unmatched',
          ...obsText('title', 'apps.obs.intigoRegionsUnmatched'),
          ...obsText('detail', 'apps.obs.intigoRegionsUnmatchedDetail', { count: unmatched }),
          href: '/monitoring',
          meta: { unmatched },
        })
      }
    } catch {
      /* ignore */
    }

    return { alerts, generatedAt: new Date().toISOString() }
  }

  /** Snapshot Monitoring : callback enregistré vs PUBLIC_API_URL. */
  async listWebhookCallbackStatus() {
    const publicApiUrl = this.publicApi?.getBaseUrl() ?? null
    const expectedCallbackUrl = this.publicApi?.webhookCallbackUrl() ?? null
    const rows = await this.prisma.appConnection.findMany({
      where: { provider: 'shopify' },
      select: {
        id: true,
        status: true,
        name: true,
        externalAccountId: true,
        lastRegisteredCallbackUrl: true,
        lastWebhookAt: true,
        lastBootResyncError: true,
        settings: true,
        tenant: { select: { id: true, name: true } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    })
    return {
      publicApiUrl,
      expectedCallbackUrl,
      blockedReason: this.publicApi?.getBlockedReason() ?? null,
      connections: rows.map((c) => {
        const registered = c.lastRegisteredCallbackUrl
        const expectedCallbackUrl = this.publicApi?.webhookCallbackUrl(c) ?? null
        const mismatch =
          c.status === 'CONNECTED' &&
          Boolean(expectedCallbackUrl) &&
          registered !== expectedCallbackUrl
        return {
          id: c.id,
          tenantId: c.tenant.id,
          tenantName: c.tenant.name,
          name: c.name,
          externalAccountId: c.externalAccountId,
          status: c.status,
          lastRegisteredCallbackUrl: registered,
          lastWebhookAt: c.lastWebhookAt?.toISOString() ?? null,
          lastBootResyncError: c.lastBootResyncError,
          expectedCallbackUrl,
          mismatch,
        }
      }),
    }
  }
}
