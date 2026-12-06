import { useCallback, useRef, useState } from 'react'

import {
  addressIssues,
  savableAddressPatch,
  toAddressValue,
  type AddressValue,
} from '@/components/address/address-model'

type AddressSource = Parameters<typeof toAddressValue>[0] & { id: string }

/** Gouvernorat + délégation (of that gouvernorat, from the list) are mandatory to confirm: every workspace, every carrier. */
export function zoneBlocks(a: AddressValue): boolean {
  const issues = addressIssues(a, { requireDelegation: true })
  return issues.governorate || issues.delegation
}

/**
 * The confirmation card's address as the agent sees it: the address card reports every edit (saved or not), the
 * blocking checks read it, and an outcome first saves what is still unsaved.
 */
export function useConfirmationAddress(order: AddressSource | null) {
  const [draft, setDraft] = useState<{ orderId: string; value: AddressValue } | null>(null)
  const draftRef = useRef(draft)

  const onDraftChange = useCallback((orderId: string, value: AddressValue) => {
    draftRef.current = { orderId, value }
    setDraft(draftRef.current)
  }, [])

  const addressNow = order ? (draft?.orderId === order.id ? draft.value : toAddressValue(order)) : null

  /** Latest address of `o`, readable from callbacks between renders. */
  const currentAddress = useCallback((o: AddressSource): AddressValue => {
    const d = draftRef.current
    return d && d.orderId === o.id ? d.value : toAddressValue(o)
  }, [])

  /** Saves the unsaved part of the card for `o`. False when the save failed (the caller's error toast is shown). */
  const flushAddressDraft = useCallback(
    async (o: AddressSource, save: (patch: Partial<AddressValue>) => Promise<unknown>): Promise<boolean> => {
      const d = draftRef.current
      if (!d || d.orderId !== o.id) return true
      const { patch } = savableAddressPatch(toAddressValue(o), d.value)
      if (Object.keys(patch).length === 0) return true
      try {
        await save(patch)
        return true
      } catch {
        return false
      }
    },
    [],
  )

  return {
    addressNow,
    zoneMissing: addressNow != null && zoneBlocks(addressNow),
    onDraftChange,
    currentAddress,
    flushAddressDraft,
  }
}
