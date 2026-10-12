import { useI18n } from '@/lib/i18n'

import { OrdersListView } from './OrdersListView'

/** File de confirmation COD — commandes encore PENDING. */
export function ConfirmationPage() {
  const { t } = useI18n()
  return (
    <OrdersListView
      title={t('nav.orders.confirmation')}
      emptyKey="orders.confirmation.empty"
      label={t('nav.orders.confirmation')}
      status="PENDING"
    />
  )
}
