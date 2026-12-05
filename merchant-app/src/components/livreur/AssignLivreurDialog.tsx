import { useEffect, useState } from 'react'
import { Truck } from 'lucide-react'
import { Skeleton } from '@afterlead/ui'

import { applyLivreur } from '@/components/livreur/apply-livreur'
import { LivreurOptionList } from '@/components/livreur/LivreurOptionList'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import { usableLivreurs, useLivreursQuery } from '@/lib/livreur'
import {
  SettingsModalBody,
  SettingsModalContent,
  SettingsModalFooter,
  SettingsModalHeader,
} from '@/pages/settings/settings-ui'

type Props = {
  open: boolean
  /** Orders no livreur resolves for (shown by number so the merchant knows which ones). */
  orders: Array<{ orderId: string; ref: string }>
  token: string
  onClose: () => void
  /** Called once the livreur is set on those orders: the page then prints. */
  onAssigned: () => void | Promise<void>
}

/** « N commandes sans livreur » → pick one (default preselected) → assign, then print. Never a dead end. */
export function AssignLivreurDialog({ open, orders, token, onClose, onAssigned }: Props) {
  const { t } = useI18n()
  const q = useLivreursQuery(open ? token : null)
  const options = usableLivreurs(q.data?.items ?? [])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setSelectedId((prev) => prev ?? options.find((o) => o.isDefault)?.id ?? options[0]?.id ?? null)
  }, [open, options])

  async function confirm() {
    if (!selectedId) return
    setBusy(true)
    setError(null)
    try {
      await applyLivreur(
        token,
        orders.map((o) => o.orderId),
        selectedId,
        t,
      )
      await onAssigned()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t('orderCarrier.error'))
    } finally {
      setBusy(false)
    }
  }

  const shown = orders.slice(0, 6).map((o) => `#${o.ref}`)
  const more = orders.length - shown.length

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <SettingsModalContent size="md">
        <SettingsModalHeader
          icon={<Truck className="size-5" />}
          title={orders.length === 1 ? t('livreur.assign.title.one') : t('livreur.assign.title.many', { count: orders.length })}
          description={t('livreur.assign.desc')}
        />
        <SettingsModalBody className="space-y-3">
          <p className="text-[12.5px] text-neutral-500">
            {shown.join(', ')}
            {more > 0 ? ` +${more}` : ''}
          </p>
          {q.isLoading ? (
            <div className="space-y-2" aria-busy>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-xl" />
              ))}
            </div>
          ) : options.length === 0 ? (
            <p className="py-6 text-center text-body-md text-neutral-500">{t('orderCarrier.none')}</p>
          ) : (
            <LivreurOptionList options={options} selectedId={selectedId} onSelect={setSelectedId} />
          )}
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
          <Button type="button" className="min-w-[9rem]" loading={busy} disabled={q.isLoading || !selectedId} onClick={() => void confirm()}>
            {t('livreur.assign.confirm')}
          </Button>
        </SettingsModalFooter>
      </SettingsModalContent>
    </Dialog>
  )
}
