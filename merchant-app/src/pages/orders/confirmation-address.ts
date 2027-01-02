import { useCallback, useEffect, useRef, useState } from 'react'

import {
  addressIssues,
  savableAddressPatch,
  toAddressValue,
  zipInvalid,
  zoneEditInvalid,
  type AddressValue,
} from '@/components/address/address-model'

type AddressSource = Parameters<typeof toAddressValue>[0] & { id: string }

/** Gouvernorat + délégation are mandatory to confirm. The exact street is optional. */
export function zoneBlocks(a: AddressValue): boolean {
  const issues = addressIssues(a, { requireDelegation: true })
  return issues.governorate || issues.delegation
}

/** Why a draft could not be saved in full: invalid pair, bad zip, or the save error text. */
export function heldAddressReason(
  before: AddressValue,
  after: AddressValue,
  fallback: string,
): string {
  if (zoneEditInvalid(before, after)) return 'address.pickFromList'
  if (zipInvalid(after.shippingZip)) return 'address.zipInvalid'
  return fallback
}

/**
 * The confirmation card's address as the agent sees it: the address card reports every edit (saved or not), the
 * blocking checks read it, and an outcome first saves what is still unsaved.
 */
export function useConfirmationAddress(order: AddressSource | null) {
  const [draft, setDraft] = useState<{ orderId: string; value: AddressValue } | null>(null)
  const draftRef = useRef(draft)

  const [unsavedOrderId, setUnsavedOrderId] = useState<string | null>(null)
  const [agentEditedOrderId, setAgentEditedOrderId] = useState<string | null>(null)
  const agentEditedRef = useRef(false)

  const onDraftChange = useCallback((orderId: string, value: AddressValue) => {
    draftRef.current = { orderId, value }
    setDraft(draftRef.current)
  }, [])

  const onUnsavedChange = useCallback((orderId: string, unsaved: boolean) => {
    setUnsavedOrderId(unsaved ? orderId : null)
  }, [])

  const onAgentEditChange = useCallback((orderId: string, edited: boolean) => {
    agentEditedRef.current = edited
    setAgentEditedOrderId(edited ? orderId : null)
  }, [])

  const addressNow = order ? (draft?.orderId === order.id ? draft.value : toAddressValue(order)) : null
  const addressUnsaved = Boolean(order && unsavedOrderId === order.id)
  const addressAgentEdited = Boolean(order && agentEditedOrderId === order.id)

  useEffect(() => {
    agentEditedRef.current = false
    setAgentEditedOrderId(null)
  }, [order?.id])

  /** Latest address of `o`, readable from callbacks between renders. */
  const currentAddress = useCallback((o: AddressSource): AddressValue => {
    const d = draftRef.current
    return d && d.orderId === o.id ? d.value : toAddressValue(o)
  }, [])

  /** Saves the unsaved part of the card for `o`. False when the save failed (the caller's error toast is shown). */
  const flushAddressDraft = useCallback(
    async (o: AddressSource, save: (patch: Partial<AddressValue>) => Promise<unknown>): Promise<boolean> => {
      const result = await flushAddressDraftDetailed(o, save)
      return result.ok
    },
    [],
  )

  /** Same as flushAddressDraft, plus whether invalid fields stayed in the draft. */
  const flushAddressDraftDetailed = useCallback(
    async (
      o: AddressSource,
      save: (patch: Partial<AddressValue>) => Promise<unknown>,
    ): Promise<{ ok: boolean; held: boolean; error: unknown | null; patch: Partial<AddressValue> }> => {
      const d = draftRef.current
      if (!d || d.orderId !== o.id) return { ok: true, held: false, error: null, patch: {} }
      const { patch, held } = savableAddressPatch(toAddressValue(o), d.value)
      if (Object.keys(patch).length === 0) return { ok: true, held, error: null, patch }
      try {
        await save(patch)
        return { ok: true, held, error: null, patch }
      } catch (error) {
        return { ok: false, held, error, patch }
      }
    },
    [],
  )

  return {
    addressNow,
    zoneMissing: addressNow != null && zoneBlocks(addressNow),
    addressUnsaved,
    addressAgentEdited,
    agentEditedRef,
    onDraftChange,
    onUnsavedChange,
    onAgentEditChange,
    currentAddress,
    flushAddressDraft,
    flushAddressDraftDetailed,
  }
}
