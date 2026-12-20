import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/Skeleton'
import { fetchShopifyHealth, migrateShopifyWebhooks, type ShopifyConnectionHealth } from '@/lib/apps-api'
import { currentAppDateLocale } from '@/lib/date-format'
import { shopifyUserFacingError } from '@afterlead/shared'

import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type Tone = 'ok' | 'warn' | 'error'

function Icon({ tone }: { tone: Tone }) {
  if (tone === 'ok') return <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
  if (tone === 'warn') return <AlertTriangle className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
  return <XCircle className="size-4 shrink-0 text-red-600 dark:text-red-400" />
}

function Row({ tone, title, children }: { tone: Tone; title: string; children?: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className="pt-0.5">
        <Icon tone={tone} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-heading-md text-neutral-900 dark:text-neutral-50">{title}</p>
        {children ? <div className="mt-0.5 text-body-sm text-neutral-500 dark:text-neutral-400">{children}</div> : null}
      </div>
    </li>
  )
}

/**
 * Per-connection Shopify health: scopes vs required (incl. write_inventory), webhook routing and
 * registration, Admin API version + retirement date, last sync.
 */
export function ShopifyHealthCard({ connectionId, onMessage }: { connectionId: string; onMessage: (kind: 'ok' | 'error', text: string) => void }) {
  const { t } = useI18n()
  const { token } = useAuth()
  const [health, setHealth] = useState<ShopifyConnectionHealth | null>(null)
  const [loading, setLoading] = useState(true)
  const [checking, setChecking] = useState(false)
  const [migrating, setMigrating] = useState(false)
  // Callers pass inline callbacks: keep them (and `t`) out of the effect deps to avoid refetch loops.
  const messageRef = useRef(onMessage)
  const tRef = useRef(t)
  useEffect(() => {
    messageRef.current = onMessage
    tRef.current = t
  })

  const load = useCallback(
    async (live: boolean) => {
      if (!token) return
      try {
        setHealth(await fetchShopifyHealth(token, connectionId, live))
      } catch (e) {
        messageRef.current('error', e instanceof Error ? e.message : tRef.current('channelsUi.shopifyHealth.loadError'))
      } finally {
        setLoading(false)
        setChecking(false)
      }
    },
    [token, connectionId],
  )

  useEffect(() => {
    setLoading(true)
    void load(false)
  }, [load])

  const fmt = (iso: string | null) =>
    iso
      ? new Date(iso).toLocaleString(currentAppDateLocale(), { dateStyle: 'medium', timeStyle: 'short' })
      : t('channelsUi.conn.never')

  if (loading) {
    return (
      <div className="rounded-2xl border border-neutral-200/90 bg-surface-2 p-4 shadow-card dark:border-neutral-800 sm:p-5">
        <Skeleton className="mb-3 h-4 w-40" />
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    )
  }
  if (!health) return null

  const { scopes, webhooks, apiVersion, sync } = health
  const scopeTone: Tone = scopes.ok ? 'ok' : scopes.missing.length ? 'error' : 'warn'
  const liveMissing = webhooks.live ? webhooks.topics.filter((x) => x.registered === false) : []
  const webhookTone: Tone = webhooks.liveError
    ? 'error'
    : liveMissing.length
      ? 'error'
      : webhooks.registeredOk
        ? webhooks.routing === 'connection'
          ? 'ok'
          : 'warn'
        : 'error'
  const versionTone: Tone = apiVersion.state === 'expired' ? 'error' : apiVersion.state === 'soon' ? 'warn' : 'ok'
  const syncTone: Tone = sync.lastError || sync.lastReconcileError ? 'warn' : sync.lastSyncAt ? 'ok' : 'warn'

  return (
    <div className="rounded-2xl border border-neutral-200/90 bg-surface-2 p-4 shadow-card dark:border-neutral-800 sm:p-5">
      <h3 className="mb-3 text-body-md text-neutral-900 dark:text-neutral-50">
        {t('channelsUi.shopifyHealth.title')}
      </h3>
      <ul className="space-y-3">
        <Row tone={scopeTone} title={t('channelsUi.shopifyHealth.scopes')}>
          <p>{t('channelsUi.shopifyHealth.scopesCount', { granted: scopes.granted.length, required: scopes.required.length })}</p>
          {scopes.missing.length ? (
            <p className="font-medium text-red-700 dark:text-red-300">
              {t('channelsUi.shopifyHealth.scopesMissing', { list: scopes.missing.join(', ') })}
            </p>
          ) : null}
          <p className={cn(!scopes.writeInventory && 'font-medium text-amber-700 dark:text-amber-300')}>
            {scopes.writeInventory
              ? t('channelsUi.shopifyHealth.writeInventoryOk')
              : t('channelsUi.shopifyHealth.writeInventoryMissing')}
          </p>
        </Row>

        <Row tone={webhookTone} title={t('channelsUi.shopifyHealth.webhooks')}>
          <p>
            {webhooks.routing === 'connection'
              ? t('channelsUi.shopifyHealth.routingOwn')
              : t('channelsUi.shopifyHealth.routingShared')}
          </p>
          <p className="break-all font-mono text-body-xs" dir="ltr">
            {webhooks.expectedCallbackUrl}
          </p>
          <p>
            {webhooks.registeredOk
              ? t('channelsUi.shopifyHealth.registeredOk')
              : t('channelsUi.shopifyHealth.registeredKo')}
          </p>
          <p>{t('channelsUi.shopifyHealth.lastWebhook', { when: fmt(webhooks.lastWebhookAt) })}</p>
          {webhooks.liveError ? (
            <p className="font-medium text-red-700 dark:text-red-300">
              {shopifyUserFacingError(webhooks.liveError, t('channelsUi.conn.pcdWebhookFix'))}
            </p>
          ) : null}
          {webhooks.live && !webhooks.liveError ? (
            <p className={cn(liveMissing.length && 'font-medium text-red-700 dark:text-red-300')}>
              {liveMissing.length
                ? t('channelsUi.shopifyHealth.liveMissing', { list: liveMissing.map((x) => x.topic).join(', ') })
                : t('channelsUi.shopifyHealth.liveOk', { count: webhooks.topics.length })}
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={checking}
              onClick={() => {
                setChecking(true)
                void load(true)
              }}
            >
              {t('channelsUi.shopifyHealth.checkLive')}
            </Button>
            {webhooks.routing === 'shared' ? (
              <Button
                type="button"
                size="sm"
                loading={migrating}
                onClick={async () => {
                  if (!token) return
                  setMigrating(true)
                  try {
                    await migrateShopifyWebhooks(token, connectionId)
                    onMessage('ok', t('channelsUi.shopifyHealth.migrated'))
                    await load(true)
                  } catch (e) {
                    onMessage('error', e instanceof Error ? e.message : t('channelsUi.shopifyHealth.migrateError'))
                  } finally {
                    setMigrating(false)
                  }
                }}
              >
                {t('channelsUi.shopifyHealth.migrate')}
              </Button>
            ) : null}
          </div>
        </Row>

        <Row tone={versionTone} title={t('channelsUi.shopifyHealth.apiVersion')}>
          <p>{t('channelsUi.shopifyHealth.apiVersionValue', { version: apiVersion.version })}</p>
          {apiVersion.supportedUntil ? (
            <p>
              {apiVersion.state === 'expired'
                ? t('channelsUi.shopifyHealth.apiExpired', { date: apiVersion.supportedUntil })
                : t('channelsUi.shopifyHealth.apiUntil', {
                    date: apiVersion.supportedUntil,
                    days: apiVersion.daysLeft ?? 0,
                  })}
            </p>
          ) : null}
        </Row>

        <Row tone={syncTone} title={t('channelsUi.shopifyHealth.sync')}>
          <p>{t('channelsUi.shopifyHealth.lastSync', { when: fmt(sync.lastSyncAt) })}</p>
          <p>{t('channelsUi.shopifyHealth.lastReconcile', { when: fmt(sync.lastReconciledAt) })}</p>
          {sync.lastError || sync.lastReconcileError ? (
            <p className="text-amber-700 dark:text-amber-300">
              {shopifyUserFacingError(
                sync.lastError || sync.lastReconcileError,
                t('channelsUi.conn.pcdWebhookFix'),
              )}
            </p>
          ) : null}
        </Row>
      </ul>
    </div>
  )
}
