import { useI18n } from '@/lib/i18n'

import { OrdersListView } from './OrdersListView'

export function ReturnsPage() {
  const { t } = useI18n()
  return (
    <OrdersListView
      title={t('nav.orders.returns')}
      emptyKey="orders.returns.empty"
      label={t('nav.orders.returns')}
      status="RETURNED"
    />
  )
}
