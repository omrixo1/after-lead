import { useEffect, useState } from 'react'

import { fetchCarrierAccounts, patchCarrierAccount, type CarrierAccount } from '@/lib/shipping-api'
import { useI18n } from '@/lib/i18n'
import { SettingsToggleRow } from '@/pages/settings/settings-ui'

/**
 * « Étiquette transporteur requise », per carrier account: after a send from « À étiqueter », the carrier's own
 * label is offered for the parcels that were sent. Saved on the spot (it is an account setting, not a page setting).
 */
export function CarrierLabelToggles({
  token,
  canManage,
  onSaved,
  onError,
}: {
  token: string | null
  canManage: boolean
  onSaved: (message: string) => void
  onError: (message: string) => void
}) {
  const { t } = useI18n()
  const [accounts, setAccounts] = useState<CarrierAccount[]>([])

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void fetchCarrierAccounts(token)
      .then((res) => {
        if (!cancelled) setAccounts(res.items.filter((a) => a.active))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [token])

  if (!accounts.length) return null

  async function toggle(account: CarrierAccount, labelRequired: boolean) {
    if (!token) return
    setAccounts((prev) => prev.map((a) => (a.id === account.id ? { ...a, labelRequired } : a)))
    try {
      await patchCarrierAccount(token, account.id, { labelRequired })
      onSaved(t('shippingUi.settings.saved'))
    } catch (e) {
      setAccounts((prev) => prev.map((a) => (a.id === account.id ? { ...a, labelRequired: !labelRequired } : a)))
      onError(e instanceof Error ? e.message : t('common.error'))
    }
  }

  return (
    <>
      {accounts.map((account) => (
        <SettingsToggleRow
          key={account.id}
          label={`${t('scanDispatch.settings.labelRequired')} · ${account.name}`}
          tip={t('scanDispatch.settings.labelRequiredHint')}
          checked={account.labelRequired === true}
          disabled={!canManage}
          onCheckedChange={(v) => void toggle(account, v)}
        />
      ))}
    </>
  )
}
