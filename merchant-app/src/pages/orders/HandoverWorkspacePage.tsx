import { UrlTabs } from '@/components/layout/UrlTabs'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { LotsPage } from '@/pages/orders/LotsPage'
import { ManifestsPage } from '@/pages/orders/ManifestsPage'

const TABS = ['manifests', 'lots'] as const

/** Expédition › Remise — manifests · lots. */
export function HandoverWorkspacePage() {
  const { t } = useI18n()
  const tabs = TABS.map((id) => ({ id, label: t(`nav.tab.${id}` as MessageKey) }))

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      <UrlTabs tabs={tabs}>
        {(tab) => (tab === 'lots' ? <LotsPage /> : <ManifestsPage />)}
      </UrlTabs>
    </div>
  )
}
