import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { ReceiptsPage } from '@/pages/products/ProcurementPages'
import { WmsPutawayPage } from '@/pages/wms/WmsPutawayPage'

const TABS = ['receptionner', 'ranger'] as const

/** Entrepôt › Réception — supplier receipts · putaway. */
export function WmsReceptionPage() {
  const { t } = useI18n()
  const tabs = TABS.map((id) => ({ id, label: t(`nav.tab.${id}` as MessageKey) }))

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <UrlTabs tabs={tabs}>
        {(tab) => (tab === 'ranger' ? <WmsPutawayPage /> : <ReceiptsPage />)}
      </UrlTabs>
    </div>
  )
}
