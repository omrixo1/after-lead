import { Button } from '@afterlead/ui'

import { useI18n } from '@/lib/i18n'

/** Inline blocker on transmit / label print: opens the sender-address dialog. */
export function SenderAddressBlocker({ onComplete }: { onComplete: () => void }) {
  const { t } = useI18n()
  return (
    <Button
      type="button"
      size="sm"
      data-testid="sender-address-blocker"
      className="mt-2"
      onClick={onComplete}
    >
      {t('sender.complete')}
    </Button>
  )
}
