import { useI18n } from '@/lib/i18n'

import { OrdersListView } from './OrdersListView'

export function OrdersPage() {
  const { t } = useI18n()
  return (
    <OrdersListView title={t('nav.orders')} emptyKey="orders.empty" label={t('nav.orders')} />
  )
}
