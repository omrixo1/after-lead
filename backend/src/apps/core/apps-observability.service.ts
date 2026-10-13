import { Injectable } from '@nestjs/common'

import { PrismaService } from '../../prisma/prisma.service'

export type AppsAlert = {
  severity: 'P0' | 'P1' | 'P2'
  code: string
  title: string
  detail: string
  href?: string
  meta?: Record<string, unknown>
}

@Injectable()
export class AppsObservabilityService {
  constructor(private readonly prisma: PrismaService) {}

  async collectAlerts(): Promise<{ alerts: AppsAlert[]; generatedAt: string }> {
    const alerts: AppsAlert[] = []
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000)

    const deadCount = await this.prisma.webhookReceipt.count({
      where: { status: 'DEAD' },
    })
    if (deadCount > 0) {
      alerts.push({
        severity: 'P0',
        code: 'dead_receipts',
        title: `${deadCount} webhook(s) DEAD`,
        detail: 'Des receipts ont épuisé les tentatives — retry depuis Monitoring.',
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
        title: `Boot webhook resync failed — ${c.externalAccountId}`,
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
        title: `Reconcile error — ${c.externalAccountId}`,
        detail: `${c.tenant.name}: ${c.lastReconcileError}`,
        meta: { connectionId: c.id },
      })
    }

    // CONNECTED avec reconcile récent mais aucun webhook depuis 24h → chemin webhook cassé
    const silentWebhooks = await this.prisma.appConnection.findMany({
      where: {
        provider: 'shopify',
        status: 'CONNECTED',
        lastReconciledAt: { gte: since24h },
        OR: [{ lastWebhookAt: null }, { lastWebhookAt: { lt: since24h } }],
      },
      select: {
        id: true,
        externalAccountId: true,
        lastWebhookAt: true,
        lastReconciledAt: true,
        tenant: { select: { name: true } },
      },
      take: 30,
    })
    for (const c of silentWebhooks) {
      alerts.push({
        severity: 'P1',
        code: 'webhook_path_silent',
        title: `Aucun webhook 24h — ${c.externalAccountId}`,
        detail: `${c.tenant.name}: reconcile OK mais lastWebhookAt=${c.lastWebhookAt?.toISOString() ?? 'never'} — vérifier URL / tunnels.`,
        href: '/monitoring',
        meta: { connectionId: c.id },
      })
    }

    return { alerts, generatedAt: new Date().toISOString() }
  }
}
