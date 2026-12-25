import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { MapPin } from 'lucide-react'
import { SkeletonBar, toast } from '@afterlead/ui'

import { SenderAddressFields } from '@/components/sender/SenderAddressFields'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { fetchCompany, patchCompany } from '@/lib/company-api'
import { fetchWarehouses, updateWarehouse } from '@/lib/inventory-api'
import { useI18n } from '@/lib/i18n'
import {
  defaultSenderWarehouse,
  EMPTY_SENDER_ADDRESS,
  invalidateSenderAddressQueries,
  isSenderAddressComplete,
  type SenderAddressDraft,
} from '@/lib/sender-address'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'

function DialogSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(160px,200px)]" aria-hidden>
      <div className="grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className={i === 2 ? 'sm:col-span-2' : undefined}>
            <SkeletonBar width={72} className="mb-1.5" />
            <SkeletonBar width="100%" />
          </div>
        ))}
      </div>
      <div className="rounded-[10px] border border-neutral-200 px-3 py-2.5 dark:border-neutral-700">
        <SkeletonBar width={64} className="mb-2" />
        <SkeletonBar width="90%" />
      </div>
    </div>
  )
}

/** Modal: fill the default warehouse sender address with free-text fields. */
export function SenderAddressDialog({
  token,
  open,
  onOpenChange,
  onSaved,
  lockClose = false,
}: {
  token: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: () => void
  /** Transmit / print blockers: × and Esc stay closed until the address is saved. */
  lockClose?: boolean
}) {
  const { t } = useI18n()
  const qc = useQueryClient()
  const scope = useQueryScope()
  const [warehouseId, setWarehouseId] = useState<string | null>(null)
  const [draft, setDraft] = useState<SenderAddressDraft>(EMPTY_SENDER_ADDRESS)
  const [loadedName, setLoadedName] = useState('')
  const [loadedPostal, setLoadedPostal] = useState('')
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setTried(false)
    setLoading(true)
    void Promise.all([fetchWarehouses(token), fetchCompany(token).catch(() => null)])
      .then(([list, company]) => {
        if (cancelled) return
        const def = defaultSenderWarehouse(list)
        const name = company?.tradeName?.trim() || company?.legalName?.trim() || ''
        const postal = company?.postalCode?.trim() || ''
        setWarehouseId(def?.id ?? null)
        setLoadedName(name)
        setLoadedPostal(postal)
        setDraft({
          name,
          phone: def?.phone?.trim() || company?.phone?.trim() || '',
          address: def?.address ?? '',
          city: def?.city ?? '',
          governorate: def?.governorate ?? '',
          postalCode: postal,
        })
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, token])

  function requestClose(next: boolean) {
    if (!next && lockClose) return
    onOpenChange(next)
  }

  async function save() {
    setTried(true)
    if (!warehouseId || !isSenderAddressComplete(draft)) return
    setBusy(true)
    try {
      await updateWarehouse(token, warehouseId, {
        governorate: draft.governorate.trim(),
        city: draft.city.trim(),
        address: draft.address.trim(),
        phone: draft.phone.trim() || null,
      })
      const name = draft.name.trim()
      const postal = draft.postalCode.trim()
      if (name !== loadedName || postal !== loadedPostal) {
        await patchCompany(token, {
          ...(name !== loadedName ? { tradeName: name || null } : {}),
          ...(postal !== loadedPostal ? { postalCode: postal || null } : {}),
        })
      }
      await invalidateSenderAddressQueries(qc, scope)
      if (scope) void qc.invalidateQueries({ queryKey: queryKeys.config.settings(scope, 'company') })
      toast.success(t('sender.saved'))
      onSaved?.()
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onOpenChange={requestClose}>
      <ModalContent
        size="md"
        onEscapeKeyDown={(event) => {
          if (lockClose) event.preventDefault()
        }}
        onPointerDownOutside={(event) => {
          if (lockClose) event.preventDefault()
        }}
      >
        <ModalHeader
          icon={<MapPin className="size-4" strokeWidth={2} />}
          title={t('sender.modalTitle')}
          description={t('sender.modalDesc')}
          truncateDescription
          hideClose={lockClose}
          onClose={lockClose ? undefined : () => onOpenChange(false)}
        />
        <ModalBody>
          {loading ? <DialogSkeleton /> : <SenderAddressFields value={draft} onChange={setDraft} showErrors={tried} />}
        </ModalBody>
        <ModalFooter
          cancelLabel={lockClose ? undefined : t('common.cancel')}
          onCancel={lockClose ? undefined : () => onOpenChange(false)}
          confirmLabel={t('common.save')}
          confirmLoading={busy}
          confirmDisabled={loading}
          onConfirm={() => void save()}
        />
      </ModalContent>
    </Modal>
  )
}
