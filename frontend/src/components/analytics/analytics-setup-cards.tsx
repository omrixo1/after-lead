import { Link } from 'react-router-dom'
import { X } from 'lucide-react'
import { useCallback, useState, type ReactNode } from 'react'

import type { AnalyticsReadiness, AnalyticsSummaryMetrics } from '@/lib/analytics-api'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

function dismissKey(tenantId: string, card: string) {
  return `erp-analytics-setup-dismiss:${tenantId}:${card}`
}

function compactKey(tenantId: string, card: string) {
  return `erp-analytics-setup-compact:${tenantId}:${card}`
}

function useSetupCardState(tenantId: string | undefined, card: string) {
  const tid = tenantId ?? 'unknown'
  const [dismissedSession, setDismissedSession] = useState(() => {
    try {
      return sessionStorage.getItem(dismissKey(tid, card)) === '1'
    } catch {
      return false
    }
  })
  const compact = (() => {
    try {
      return localStorage.getItem(compactKey(tid, card)) === '1'
    } catch {
      return false
    }
  })()

  const dismiss = useCallback(() => {
    try {
      sessionStorage.setItem(dismissKey(tid, card), '1')
      localStorage.setItem(compactKey(tid, card), '1')
    } catch {
      /* ignore */
    }
    setDismissedSession(true)
  }, [tid, card])

  return { dismissedSession, compact, dismiss }
}

function SetupCard({
  title,
  children,
  onDismiss,
  compact,
  variant = 'default',
}: {
  title: string
  children: ReactNode
  onDismiss?: () => void
  compact?: boolean
  variant?: 'default' | 'warning' | 'info'
}) {
  const styles =
    variant === 'warning'
      ? 'border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30'
      : variant === 'info'
        ? 'border-sky-200 bg-sky-50 dark:border-sky-900/50 dark:bg-sky-950/30'
        : 'border-[#C7D2FE] bg-[#EEF2FF]/90 dark:border-indigo-900/50 dark:bg-indigo-950/30'

  if (compact) {
    return (
      <p className={cn('rounded-lg border px-3 py-2 text-xs', styles)} role="status">
        {children}
      </p>
    )
  }

  return (
    <div className={cn('relative rounded-xl border px-4 py-4 sm:px-5', styles)} role="status">
      {onDismiss ? (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="absolute right-2 top-2 size-7 text-muted-foreground"
          onClick={onDismiss}
          aria-label="Masquer pour cette session"
        >
          <X className="size-4" />
        </Button>
      ) : null}
      <p className="pr-8 text-sm font-semibold text-[#1F2937] dark:text-foreground">{title}</p>
      <div className="mt-2 text-xs leading-relaxed text-[#4338CA] dark:text-indigo-200">{children}</div>
    </div>
  )
}

export function AnalyticsSetupCards({
  tenantId,
  readiness,
  summary,
}: {
  tenantId?: string
  readiness?: AnalyticsReadiness
  summary?: AnalyticsSummaryMetrics
}) {
  const fulfillment = useSetupCardState(tenantId, 'fulfillment-costs')
  const inventory = useSetupCardState(tenantId, 'inventory-costs')
  const fulfillmentWarnings = summary?.fulfillmentConfigWarnings?.filter(
    (w) => w.hasOrders && !w.costsConfigured,
  )

  if (!readiness) return null

  const cards: ReactNode[] = []

  if (readiness.hasOrders && !readiness.hasCurrencyNormalized) {
    cards.push(
      <SetupCard key="currency" title="Normalisation des devises en cours" variant="info">
        Vos commandes sont en cours de normalisation. Revenez dans quelques minutes ou{' '}
        <Link to="/integrations/shopify" className="font-medium underline underline-offset-2">
          resynchronisez Shopify
        </Link>
        .
      </SetupCard>,
    )
  }

  if (readiness.hasOrders && !readiness.hasFulfillmentCostsConfigured && !fulfillment.dismissedSession) {
    cards.push(
      <SetupCard
        key="fulfillment"
        title="Coûts fulfillment manquants"
        onDismiss={fulfillment.dismiss}
        compact={fulfillment.compact}
        variant="warning"
      >
        {fulfillment.compact ? (
          <>
            Configurez vos coûts fulfillment pour des marges fiables.{' '}
            <Link to="/settings?section=fulfillment" className="font-medium underline">
              Paramètres → Fulfillment
            </Link>
          </>
        ) : (
          <>
            Configurez vos coûts fulfillment pour voir vos marges réelles. Les montants affichés sans
            coûts configurés ne reflètent pas votre rentabilité.
            <br />
            <Link
              to="/settings?section=fulfillment"
              className="mt-2 inline-block font-medium underline underline-offset-2"
            >
              → Paramètres &gt; Fulfillment
            </Link>
          </>
        )}
      </SetupCard>,
    )
  }

  if (readiness.hasOrders && !readiness.hasInventoryCosts && !inventory.dismissedSession) {
    cards.push(
      <SetupCard
        key="inventory"
        title="Coûts produits manquants"
        onDismiss={inventory.dismiss}
        compact={inventory.compact}
        variant="warning"
      >
        {inventory.compact ? (
          <>
            Ajoutez le coût unitaire de vos produits.{' '}
            <Link to="/inventory" className="font-medium underline">
              Stock → Produits
            </Link>
          </>
        ) : (
          <>
            Ajoutez le coût unitaire de vos produits pour activer COGS, marge brute et BE ROAS.
            <br />
            <Link to="/inventory" className="mt-2 inline-block font-medium underline underline-offset-2">
              → Stock &gt; Produits
            </Link>
          </>
        )}
      </SetupCard>,
    )
  }

  if (
    (fulfillmentWarnings?.length ?? 0) > 0 &&
    readiness.hasFulfillmentCostsConfigured &&
    !fulfillment.dismissedSession
  ) {
    cards.push(
      <SetupCard key="fulfillment-warn" title="Coûts fulfillment incomplets" variant="warning">
        Certaines commandes utilisent des modes sans coûts entièrement renseignés. Complétez la
        configuration dans{' '}
        <Link to="/settings?section=fulfillment" className="font-medium underline">
          Paramètres → Fulfillment
        </Link>
        .
      </SetupCard>,
    )
  }

  if (cards.length === 0) return null

  return <div className="space-y-3">{cards}</div>
}
