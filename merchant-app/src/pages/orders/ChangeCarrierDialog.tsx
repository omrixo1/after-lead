import { useEffect, useState } from 'react'
import { Check, Truck } from 'lucide-react'
import { Skeleton, toast } from '@afterlead/ui'

import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useI18n, type MessageKey } from '@/lib/i18n'
import {
  changeOrdersCarrier,
  fetchCarrierAccounts,
  type CarrierAccount,
  type ChangeCarrierResult,
} from '@/lib/shipping-api'
import {
  SettingsChoiceCard,
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
} from '@/pages/settings/settings-ui'

type Props = {
  open: boolean
  /** Orders to move to the chosen carrier (one from a row, many from the bulk action). */
  orderIds: string[]
  /** Carrier currently shared by every order (preselected), when there is one. */
  currentId?: string | null
  token: string
  onClose: () => void
  onChanged: (result: ChangeCarrierResult, carrierAccountId: string) => void
}

/** Carriers an order can be sent with: active and connected (or the sandbox / in-house ones). */
export function usableCarriers(items: CarrierAccount[]): CarrierAccount[] {
  return items.filter(
    (a) => a.active && (a.hasCredentials || a.carrierKey === 'test' || a.carrierKey === 'internal'),
  )
}

/** « Changer de transporteur »: the label shows the carrier, so a printed label becomes out of date. */
export function ChangeCarrierDialog({ open, orderIds, currentId = null, token, onClose, onChanged }: Props) {
  const { t } = useI18n()
  const [options, setOptions] = useState<CarrierAccount[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !token) {
      setOptions([])
      setSelectedId(null)
      setError(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    void fetchCarrierAccounts(token)
      .then((r) => {
        if (cancelled) return
        const usable = usableCarriers(r.items)
        setOptions(usable)
        setSelectedId(usable.find((o) => o.id === currentId)?.id ?? null)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : t('orderCarrier.error'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, token, currentId, t])

  async function confirm() {
    if (!selectedId || orderIds.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const res = await changeOrdersCarrier(token, orderIds, selectedId)
      if (res.changed.length > 0) toast.success(t('orderCarrier.changed', { count: res.changed.length }))
      if (res.reprint.length > 0) toast.warning(t('orderCarrier.changed.reprint', { count: res.reprint.length }))
      if (res.skipped.length > 0) {
        const reason = t(`orderCarrier.skip.${res.skipped[0]!.reason}` as MessageKey)
        toast.warning(t('orderCarrier.skipped', { count: res.skipped.length, reason }))
      }
      onChanged(res, selectedId)
      onClose()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t('orderCarrier.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <SettingsModalContent size="md">
        <SettingsModalHeader
          icon={<Truck className="size-5" />}
          title={t('orderCarrier.change')}
          description={t('orderCarrier.change.hint')}
        />
        <SettingsModalBody className="space-y-3">
          {loading ? (
            <div className="space-y-2" aria-busy>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-14 w-full rounded-xl" />
              ))}
            </div>
          ) : null}
          {!loading && options.length === 0 && !error ? (
            <p className="py-6 text-center text-[13px] text-neutral-500">{t('orderCarrier.none')}</p>
          ) : null}
          {!loading
            ? options.map((o) => (
                <SettingsChoiceCard
                  key={o.id}
                  selected={selectedId === o.id}
                  onSelect={() => setSelectedId(o.id)}
                  title={o.name}
                  description={o.testMode ? t('scanDispatch.testMode') : undefined}
                />
              ))
            : null}
          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200"
            >
              {error}
            </p>
          ) : null}
        </SettingsModalBody>
        <SettingsModalFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            className="min-w-[7rem]"
            loading={busy}
            disabled={loading || !selectedId || selectedId === currentId}
            onClick={() => void confirm()}
          >
            <Check className="size-3.5" />
            {t('orderCarrier.change.apply')}
          </Button>
        </SettingsModalFooter>
      </SettingsModalContent>
    </Dialog>
  )
}
