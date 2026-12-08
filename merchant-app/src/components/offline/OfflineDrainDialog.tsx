import { useEffect, useState } from 'react'
import { CloudOff } from 'lucide-react'

import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import { resolveOfflineDrain, subscribeOfflineDrain } from '@/lib/offline-drain'

/** Global confirm for logout / workspace switch when offline queues are non-empty. */
export function OfflineDrainDialog() {
  const { t } = useI18n()
  const [count, setCount] = useState<number | null>(null)

  useEffect(() => {
    return subscribeOfflineDrain((req) => setCount(req?.count ?? null))
  }, [])

  const open = count != null

  return (
    <Modal
      open={open}
      onOpenChange={(v) => {
        if (!v) resolveOfflineDrain('cancel')
      }}
    >
      <ModalContent size="sm">
        <ModalHeader
          icon={<CloudOff className="size-4" strokeWidth={2} />}
          title={count != null ? t('offline.drainTitle', { count }) : ''}
          onClose={() => resolveOfflineDrain('cancel')}
        />
        <ModalBody>
          <p>{t('offline.drainBody')}</p>
        </ModalBody>
        <ModalFooter
          cancelLabel={t('offline.drainAbandon')}
          onCancel={() => resolveOfflineDrain('abandon')}
          confirmLabel={t('offline.drainSync')}
          onConfirm={() => resolveOfflineDrain('sync')}
        />
      </ModalContent>
    </Modal>
  )
}
