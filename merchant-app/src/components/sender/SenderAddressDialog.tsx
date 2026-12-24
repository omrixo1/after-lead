import { useEffect, useState } from 'react'
import { toast } from '@afterlead/ui'

import { AddressFields } from '@/components/address/AddressFields'
import { addressIssues, EMPTY_ADDRESS, type AddressValue } from '@/components/address/address-model'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import { fetchWarehouses, updateWarehouse } from '@/lib/inventory-api'
import { useI18n } from '@/lib/i18n'

/** Small modal: fill the default warehouse sender address in place (gov + délégation + street). */
export function SenderAddressDialog({
  token,
  open,
  onOpenChange,
  onSaved,
  blocking,
}: {
  token: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: () => void
  blocking?: boolean
}) {
  const { t } = useI18n()
  const [warehouseId, setWarehouseId] = useState<string | null>(null)
  const [address, setAddress] = useState<AddressValue>(EMPTY_ADDRESS)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    void fetchWarehouses(token).then((list) => {
      const def = list.find((w) => w.isDefault && !w.archivedAt) ?? list.find((w) => !w.archivedAt)
      if (!def) return
      setWarehouseId(def.id)
      setAddress({
        ...EMPTY_ADDRESS,
        shippingGov: def.governorate ?? '',
        shippingCity: def.city ?? '',
        shippingAddress: def.address ?? '',
      })
    })
  }, [open, token])

  const issues = addressIssues(address, { requireDelegation: true })
  const invalid = issues.governorate || issues.delegation || !address.shippingAddress.trim()

  async function save() {
    setTried(true)
    if (!warehouseId || invalid) return
    setBusy(true)
    try {
      await updateWarehouse(token, warehouseId, {
        governorate: address.shippingGov,
        city: address.shippingCity,
        address: address.shippingAddress.trim(),
      })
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
    <Modal open={open} onOpenChange={blocking ? () => undefined : onOpenChange}>
      <ModalContent size="md">
        <ModalHeader
          title={t('sender.modalTitle')}
          description={t('sender.modalDesc')}
          onClose={blocking ? undefined : () => onOpenChange(false)}
        />
        <ModalBody>
          <AddressFields value={address} onChange={setAddress} requireDelegation showErrors={tried} details={false} />
        </ModalBody>
        <ModalFooter
          cancelLabel={blocking ? undefined : t('common.cancel')}
          onCancel={blocking ? undefined : () => onOpenChange(false)}
          confirmLabel={t('sender.complete')}
          confirmLoading={busy}
          onConfirm={() => void save()}
        />
      </ModalContent>
    </Modal>
  )
}
