import { useAuth } from '@/auth/auth-context'
import { UrlTabs } from '@/components/layout/UrlTabs'
import { useInventorySettingsQuery } from '@/lib/config-queries'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useQueryScope } from '@/lib/use-query-scope'
import { ReceptionReceivePanel } from '@/pages/wms/ReceptionReceivePanel'
import { WmsPutawayPage } from '@/pages/wms/WmsPutawayPage'

const TABS = ['receptionner', 'ranger'] as const

/** Entrepôt › Réception — receive (purchase order or free) · putaway (Ranger needs locations: hidden when they are off). */
export function WmsReceptionPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const scope = useQueryScope()
  const settingsQ = useInventorySettingsQuery(token, scope)
  const locationsOff = settingsQ.data?.wmsEnabled === false
  const tabs = TABS.filter((id) => !(locationsOff && id === 'ranger')).map((id) => ({
    id,
    label: t(`nav.tab.${id}` as MessageKey),
  }))

  const panel = tabs.length === 1 ? <ReceptionReceivePanel /> : null

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 overflow-hidden bg-surface-1 p-3 sm:p-4">
      {panel ?? (
        <UrlTabs tabs={tabs}>
          {(tab) => (tab === 'ranger' ? <WmsPutawayPage /> : <ReceptionReceivePanel />)}
        </UrlTabs>
      )}
    </div>
  )
}
