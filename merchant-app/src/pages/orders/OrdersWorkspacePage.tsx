import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { ShoppingCart } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import { ConfirmationSupervisorPage } from '@/pages/orders/ConfirmationSupervisorPage'
import { OrdersHeaderActionsSlot } from '@/pages/orders/orders-header-actions'
import { OrdersPage } from '@/pages/orders/OrdersPage'

export { OrdersHeaderActions } from '@/pages/orders/orders-header-actions'

/**
 * Commandes workspace — Polaris mockup header (56px) with Liste / Suivi pills.
 * Shell topbar keeps AI / lang / theme only on this route.
 */
export function OrdersWorkspacePage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const [params, setParams] = useSearchParams()
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null)
  const canSupervise = can('supervision.view')
  const wantSupervision = params.get('tab') === 'supervision'

  if (wantSupervision && !canSupervise) {
    return <Navigate to="/app/orders" replace />
  }

  const activeTab = wantSupervision && canSupervise ? 'supervision' : 'list'
  const tabs = canSupervise
    ? ([
        { id: 'list' as const, label: t('nav.tab.list' as MessageKey) },
        { id: 'supervision' as const, label: t('nav.tab.supervision' as MessageKey) },
      ] as const)
    : null

  function setTab(id: 'list' | 'supervision') {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (id === 'list') next.delete('tab')
        else next.set('tab', id)
        return next
      },
      { replace: true },
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* shrink-0 (not sticky): sits below ShellTopbar in the flex column — sticky top-0 was sliding under it. */}
      <header className="relative z-10 flex h-14 shrink-0 items-center gap-2 border-b border-surface-border-subtle bg-surface-1 px-5">
        <h1 className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
          <ShoppingCart className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {t('nav.orders')}
        </h1>
        {tabs ? (
          <div role="tablist" aria-label={t('nav.orders')} className="ms-3 flex items-center gap-0.5">
            {tabs.map((tab) => {
              const on = tab.id === activeTab
              return (
                <Button
                  key={tab.id}
                  type="button"
                  variant="tertiary"
                  size="sm"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(tab.id)}
                  className={cn(
                    'shadow-none',
                    on
                      ? 'bg-[var(--segment-active)] text-foreground'
                      : 'text-muted-foreground hover:bg-surface-fill',
                  )}
                >
                  {tab.label}
                </Button>
              )
            })}
          </div>
        ) : null}
        <div ref={setActionsSlot} className="ms-auto flex shrink-0 items-center gap-1.5 empty:hidden" />
      </header>
      <OrdersHeaderActionsSlot.Provider value={actionsSlot}>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-5 pb-5">
          {activeTab === 'supervision' ? <ConfirmationSupervisorPage /> : <OrdersPage />}
        </div>
      </OrdersHeaderActionsSlot.Provider>
    </div>
  )
}
