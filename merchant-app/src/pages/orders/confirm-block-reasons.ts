import { addressIssues, type AddressValue } from '@/components/address/address-model'

/** How a blocking reason is fixed from the confirmation card. */
export type ConfirmBlockFix = 'address' | 'preparation'

export type ConfirmBlockReason = {
  id: 'emptyOrder' | 'governorate' | 'delegation' | 'noParcel'
  /** i18n key and its params. */
  key: string
  params?: Record<string, string>
  fix: ConfirmBlockFix | null
}

/**
 * Every reason that keeps « Confirmer » disabled, in the order the agent fixes them (one line each under the button).
 * `parcelFormats` is set only when no ready bag matches and « Confirmer sans colis prêt » is OFF.
 */
export function confirmBlockReasons(args: {
  emptyOrder: boolean
  address: AddressValue
  parcelFormats: string | null
}): ConfirmBlockReason[] {
  const out: ConfirmBlockReason[] = []
  if (args.emptyOrder) out.push({ id: 'emptyOrder', key: 'confirmationQueue.emptyOrderHint', fix: null })
  const issues = addressIssues(args.address, { requireDelegation: true })
  if (issues.governorate) out.push({ id: 'governorate', key: 'address.missing.governorate', fix: 'address' })
  else if (issues.delegation) out.push({ id: 'delegation', key: 'address.missing.delegation', fix: 'address' })
  if (args.parcelFormats != null) {
    out.push({
      id: 'noParcel',
      key: 'confirmationQueue.block.noParcel',
      params: { formats: args.parcelFormats },
      fix: 'preparation',
    })
  }
  return out
}
