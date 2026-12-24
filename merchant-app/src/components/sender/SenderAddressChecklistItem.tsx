import { useState } from 'react'
import { Button, Card } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { SenderAddressDialog } from '@/components/sender/SenderAddressDialog'
import { useSenderAddressStatus } from '@/components/sender/use-sender-address'
import { useI18n } from '@/lib/i18n'

/** First-login checklist item on Accueil while the warehouse sender address is missing. */
export function SenderAddressChecklistItem() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { manager, missing } = useSenderAddressStatus()
  const [open, setOpen] = useState(false)

  if (!token || !manager || !missing) return null

  return (
    <>
      <Card data-testid="sender-address-checklist">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-heading-md text-content">{t('sender.checklistTitle')}</h2>
            <p className="mt-1 text-body-md text-content-secondary">{t('sender.checklistDesc')}</p>
          </div>
          <Button type="button" size="sm" onClick={() => setOpen(true)}>
            {t('sender.complete')}
          </Button>
        </div>
      </Card>
      <SenderAddressDialog token={token} open={open} onOpenChange={setOpen} />
    </>
  )
}
