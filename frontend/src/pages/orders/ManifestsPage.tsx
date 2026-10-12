import { useI18n } from '@/lib/i18n'

import { OrdersListView } from './OrdersListView'

/** Manifestes d’expédition — commandes SHIPPED. */
export function ManifestsPage() {
  const { t } = useI18n()
  return (
    <OrdersListView
      title={t('nav.orders.manifests')}
      emptyKey="orders.manifests.empty"
      label={t('nav.orders.manifests')}
      status="SHIPPED"
    />
  )
}
