import { useEffect, useState } from 'react'
import { Check, RefreshCcw, Truck } from 'lucide-react'
import { Skeleton } from '@afterlead/ui'

import { applyLivreur } from '@/components/livreur/apply-livreur'
import { LivreurOptionList } from '@/components/livreur/LivreurOptionList'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import { usableLivreurs, useLivreursQuery } from '@/lib/livreur'
import type { ChangeCarrierResult } from '@/lib/shipping-api'
import {
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
} from '@/pages/settings/settings-ui'

type Props = {
  open: boolean
  /** Orders to move to the chosen livreur (one from a row, many from the bulk action). */
  orderIds: string[]
  /** Livreur currently shared by every order (preselected), when there is one. */
  currentId?: string | null
  governorates?: Array<string | null | undefined>
  /** At least one of the orders already has a printed label. */
  labelPrinted?: boolean
  token: string
  onClose: () => void
  onChanged: (result: ChangeCarrierResult, carrierAccountId: string) => void
}

/** « Changer de livreur » for the selected orders. */
export function ChangeLivreurDialog({
  open,
  orderIds,
  currentId = null,
  governorates = [],
  labelPrinted = false,
  token,
  onClose,
  onChanged,
}: Props) {
  const { t } = useI18n()
  const q = useLivreursQuery(open ? token : null)
  const options = usableLivreurs(q.data?.items ?? [])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setSelectedId(currentId)
      setError(null)
    }
  }, [open, currentId])

  const changed = Boolean(selectedId) && selectedId !== currentId

  async function confirm() {
    if (!selectedId || orderIds.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const res = await applyLivreur(token, orderIds, selectedId, t)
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
          description={
            orderIds.length > 1 ? t('livreur.applySelected.hint', { count: orderIds.length }) : t('orderCarrier.change.hint')
          }
        />
        <SettingsModalBody className="space-y-3">
          {q.isLoading ? (
            <div className="space-y-2" aria-busy>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-xl" />
              ))}
            </div>
          ) : options.length === 0 ? (
            <p className="py-6 text-center text-body-md text-neutral-500">{t('orderCarrier.none')}</p>
          ) : (
            <LivreurOptionList options={options} selectedId={selectedId} onSelect={setSelectedId} governorates={governorates} />
          )}
          {changed && labelPrinted ? (
            <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              <RefreshCcw className="mt-px size-3.5 shrink-0" aria-hidden />
              {t('livreur.reprintNote')}
            </p>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-body-sm text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200"
            >
              {error}
            </p>
          ) : null}
        </SettingsModalBody>
        <SettingsModalFooter>
          <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="button" className="min-w-[7rem]" loading={busy} disabled={q.isLoading || !changed} onClick={() => void confirm()}>
            <Check className="size-3.5" />
            {orderIds.length > 1 ? t('livreur.applySelected', { count: orderIds.length }) : t('orderCarrier.change.apply')}
          </Button>
        </SettingsModalFooter>
      </SettingsModalContent>
    </Dialog>
  )
}
