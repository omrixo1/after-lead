import { useState, useSyncExternalStore } from 'react'
import { MapPin } from 'lucide-react'
import { Banner, Button } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { SenderAddressDialog } from '@/components/sender/SenderAddressDialog'
import { useSenderAddressStatus } from '@/components/sender/use-sender-address'
import { useI18n } from '@/lib/i18n'
import {
  dismissSenderAddressBanner,
  isSenderAddressBannerDismissed,
} from '@/lib/sender-address'
import { storageSubscribe } from '@/lib/storage'

function useSenderBannerDismissed(): boolean {
  return useSyncExternalStore(
    (cb) => storageSubscribe('senderAddressBannerDismissedAt', cb),
    () => isSenderAddressBannerDismissed(),
    () => false,
  )
}

/** Accueil / Commandes / Entrepôt: owners fill the sender address without a blocking modal. */
export function SenderAddressBanner() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { manager, missing } = useSenderAddressStatus()
  const dismissed = useSenderBannerDismissed()
  const [open, setOpen] = useState(false)

  if (!token || !manager || !missing || dismissed) return null

  return (
    <>
      <Banner
        tone="warning"
        icon={MapPin}
        title={t('sender.banner')}
        dismissLabel={t('banner.dismiss')}
        onDismiss={() => dismissSenderAddressBanner()}
        data-testid="sender-address-banner"
        actions={
          <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
            {t('sender.complete')}
          </Button>
        }
      />
      <SenderAddressDialog token={token} open={open} onOpenChange={setOpen} />
    </>
  )
}
