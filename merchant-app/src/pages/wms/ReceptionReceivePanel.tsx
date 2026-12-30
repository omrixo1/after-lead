import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { History, PackagePlus } from 'lucide-react'
import { Button, PageHeader, SegmentedControl, SkeletonBar, skeletonRootClass, toast } from '@afterlead/ui'

import { hasUiPermission } from '@/auth/access'
import { useAuth } from '@/auth/auth-context'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { freeReceptionLines } from '@/lib/free-reception'
import { useI18n } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { ReceiptsPage } from '@/pages/products/ProcurementPages'
import { StockActionsDialogs, type StockInitialLine } from '@/pages/products/StockActionsDialogs'
import { fetchRecentReceipts } from '@/lib/inventory-api'
import { queryKeys } from '@/lib/query-keys'

type ReceiveMode = 'po' | 'libre'

/** Réception › Réceptionner — « Depuis un bon de commande » or « Réception libre » (product + qty, no PO). */
export function ReceptionReceivePanel() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const scope = useQueryScope()
  const settingsQ = useInventorySettingsQuery(token, scope)
  const location = useLocation()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  const isManager = hasUiPermission('warehouse.reception.view')
  const canPo = can('procurement.view') || isManager
  const canFree = isManager || can('inventory.adjust')
  const mode: ReceiveMode = !canPo || params.get('mode') === 'libre' ? 'libre' : 'po'

  const [freeOpen, setFreeOpen] = useState(() => mode === 'libre' && canFree && params.get('mode') === 'libre')
  const [freeLines, setFreeLines] = useState<StockInitialLine[] | undefined>(() => freeReceptionLines(location.state))

  if (!canPo && !canFree) return <Navigate to="/app" replace />

  const channelLocked = settingsQ.data?.stockSourceMode === 'CHANNEL'

  function setMode(next: ReceiveMode) {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        if (next === 'libre') p.set('mode', 'libre')
        else p.delete('mode')
        return p
      },
      { replace: true },
    )
  }

  function closeFree() {
    setFreeOpen(false)
    setFreeLines(undefined)
    if (location.state) navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <PageHeader
        title={t('nav.wms.reception')}
        help={t('reception.help')}
        primaryAction={
          mode === 'libre' && canFree ? (
            <Button type="button" disabled={channelLocked} onClick={() => setFreeOpen(true)}>
              <PackagePlus className="size-3.5" />
              {t('reception.libre.start')}
            </Button>
          ) : null
        }
      />

      {canPo ? (
        <SegmentedControl
          className="mb-4 self-start"
          items={[
            { id: 'po', label: t('reception.mode.po') },
            { id: 'libre', label: t('reception.mode.libre') },
          ]}
          value={mode}
          onChange={(id) => setMode(id as ReceiveMode)}
        />
      ) : null}

      {mode === 'po' ? (
        <ReceiptsPage />
      ) : (
        <section className="rounded-xl border border-surface-border bg-surface-2 p-4 shadow-card">
          <h2 className="text-heading-lg text-neutral-900 dark:text-neutral-100">
            {t('reception.libre.title')}
          </h2>
          <p className="mt-1 max-w-2xl text-heading-md text-neutral-600 dark:text-neutral-300">
            {channelLocked
              ? t('productsUi.inv.lockedReason', {
                  source: settingsQ.data?.masterConnection?.name ?? t('productsUi.inv.theStore'),
                })
              : canFree
                ? t('reception.libre.desc')
                : t('reception.libre.noPermission')}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button asChild variant="secondary">
              <Link to="/app/products/inventory?tab=mouvements">
                <History className="size-3.5" />
                {t('reception.libre.viewMovements')}
              </Link>
            </Button>
          </div>
          <RecentReceipts token={token} warehouseId={settingsQ.data?.defaultWarehouse?.id} />
        </section>
      )}

      {token && canFree ? (
        <StockActionsDialogs
          token={token}
          open={freeOpen ? 'receive' : null}
          initialLines={freeLines}
          defaultWarehouseId={settingsQ.data?.defaultWarehouse?.id}
          locationsOn={settingsQ.data?.wmsEnabled !== false}
          onClose={closeFree}
          onDone={() => {
            closeFree()
            toast.success(t('productsUi.inv.received'), {
              durationMs: 6000,
              action: {
                label: t('inventory.toast.viewMovements'),
                onClick: () => navigate('/app/products/inventory?tab=mouvements'),
              },
            })
          }}
          lockedReason={
            channelLocked
              ? t('productsUi.inv.lockedReason', {
                  source: settingsQ.data?.masterConnection?.name ?? t('productsUi.inv.theStore'),
                })
              : null
          }
        />
      ) : null}
    </div>
  )
}

function RecentReceipts({ token, warehouseId }: { token: string | null; warehouseId?: string }) {
  const { t } = useI18n()
  const scope = useQueryScope()
  const q = useQuery({
    queryKey: scope
      ? [...queryKeys.orders.all(scope), 'receive-recent', warehouseId ?? 'all']
      : ['receive-recent', 'off'],
    queryFn: () => fetchRecentReceipts(token!, warehouseId),
    enabled: Boolean(token && scope),
    staleTime: 15_000,
  })
  const items = q.data?.items ?? []
  const pending = q.isPending && !q.data
  return (
    <div className="mt-4">
      <h3 className="text-heading-md text-content">{t('reception.libre.recent')}</h3>
      {pending ? (
        <div className={skeletonRootClass}>
          <SkeletonBar className="mt-2 h-4 w-2/3" />
          <SkeletonBar className="mt-2 h-4 w-1/2" />
        </div>
      ) : items.length === 0 ? (
        <p className="mt-2 text-body-sm text-content-secondary">{t('reception.libre.recentEmpty')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-surface-border-subtle">
          {items.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-body-sm">
              <span className="truncate text-content">
                {r.productTitle}
                {r.variantTitle ? ` · ${r.variantTitle}` : ''}
              </span>
              <span className="tabular-nums text-content-secondary">+{r.qty}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
