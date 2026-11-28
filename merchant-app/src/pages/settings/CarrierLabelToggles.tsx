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

  async function toggle(account: CarrierAccount, key: 'labelRequired' | 'requireDelegation', value: boolean) {
    if (!token) return
    setAccounts((prev) => prev.map((a) => (a.id === account.id ? { ...a, [key]: value } : a)))
    try {
      await patchCarrierAccount(token, account.id, { [key]: value })
      onSaved(t('shippingUi.settings.saved'))
    } catch (e) {
      setAccounts((prev) => prev.map((a) => (a.id === account.id ? { ...a, [key]: !value } : a)))
      onError(e instanceof Error ? e.message : t('common.error'))
    }
  }

  return (
    <>
      {accounts.map((account) => (
        <div key={account.id}>
          <SettingsToggleRow
            label={`${t('scanDispatch.settings.labelRequired')} · ${account.name}`}
            tip={t('scanDispatch.settings.labelRequiredHint')}
            checked={account.labelRequired === true}
            disabled={!canManage}
            onCheckedChange={(v) => void toggle(account, 'labelRequired', v)}
          />
          <SettingsToggleRow
            label={`${t('scanDispatch.settings.requireDelegation')} · ${account.name}`}
            tip={t('scanDispatch.settings.requireDelegationHint')}
            checked={account.requireDelegation !== false}
            disabled={!canManage}
            onCheckedChange={(v) => void toggle(account, 'requireDelegation', v)}
          />
        </div>
      ))}
    </>
  )
}
