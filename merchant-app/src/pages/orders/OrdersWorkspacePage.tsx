import { Navigate, useSearchParams } from 'react-router-dom'

import { UrlTabs } from '@/components/layout/UrlTabs'
import { useAuth } from '@/auth/auth-context'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useMyAccess } from '@/lib/use-my-access'
import { ConfirmationSupervisorPage } from '@/pages/orders/ConfirmationSupervisorPage'
import { OrdersPage } from '@/pages/orders/OrdersPage'

/** Commandes — list + optional supervision tab. */
export function OrdersWorkspacePage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const [params] = useSearchParams()
  const canSupervise = can('supervision.view')
  const wantSupervision = params.get('tab') === 'supervision'

  if (wantSupervision && !canSupervise) {
    return <Navigate to="/app/orders" replace />
  }

  if (!canSupervise) {
    return <OrdersPage />
  }

  const tabs = [
    { id: 'list', label: t('nav.tab.list' as MessageKey) },
    { id: 'supervision', label: t('nav.tab.supervision' as MessageKey) },
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <UrlTabs tabs={tabs}>
        {(tab) => (tab === 'supervision' ? <ConfirmationSupervisorPage /> : <OrdersPage />)}
      </UrlTabs>
    </div>
  )
}
