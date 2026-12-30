import { useRef, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { useStickyStack } from '@/hooks/use-sticky-stack'
import { useI18n } from '@/lib/i18n'
import { ORDERS_TABS } from '@/lib/nav-config'
import { PAGE_SCROLL_PAD } from '@/lib/page-layout'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import { SenderAddressBanner } from '@/components/sender/SenderAddressBanner'
import { ConfirmationSupervisorPage } from '@/pages/orders/ConfirmationSupervisorPage'
import { OrdersHeaderActionsSlot } from '@/pages/orders/orders-header-actions'
import { OrdersPage } from '@/pages/orders/OrdersPage'

export { OrdersHeaderActions } from '@/pages/orders/orders-header-actions'

/**
 * Commandes workspace — Liste / Suivi pills + actions under the shell topbar title.
 *
 * One vertical scrollport (`data-orders-scroll`): sticky page chrome + page body.
 * Nested pages must not introduce another overflow-auto for the list.
 * Sticky offsets come from `useStickyStack` (real measured heights, no magic numbers).
 */
export function OrdersWorkspacePage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const [params, setParams] = useSearchParams()
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const headerRef = useRef<HTMLElement | null>(null)
  const canSupervise = can('confirmation.supervise')
  const wantSupervision = params.get('tab') === 'supervision'

  useStickyStack({ rootRef: scrollRef, headerRef })

  if (wantSupervision && !canSupervise) {
    return <Navigate to="/app/orders" replace />
  }

  const activeTab = wantSupervision && canSupervise ? 'supervision' : 'list'
  const tabs = canSupervise
    ? ORDERS_TABS.map((tab) => ({ id: tab.id as 'list' | 'supervision', label: t(tab.labelKey) }))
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
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <div ref={scrollRef} data-orders-scroll className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <header
          ref={headerRef}
          data-orders-page-header
          data-skeleton-block="header"
          className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b border-surface-border-subtle bg-surface-1 px-5"
        >
          {tabs ? (
            <div
              role="tablist"
              aria-label={t('nav.orders')}
              data-skeleton-block="tabs"
              className="flex items-center gap-0.5"
            >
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
          <div
            ref={setActionsSlot}
            className="ms-auto flex h-7 min-w-[11.5rem] shrink-0 items-center justify-end gap-1.5 empty:hidden"
          />
        </header>
        <OrdersHeaderActionsSlot.Provider value={actionsSlot}>
          <div data-page-scroll="" className={cn('flex flex-col gap-4', PAGE_SCROLL_PAD)}>
            <SenderAddressBanner />
            {activeTab === 'supervision' ? <ConfirmationSupervisorPage /> : <OrdersPage />}
          </div>
        </OrdersHeaderActionsSlot.Provider>
      </div>
    </div>
  )
}
