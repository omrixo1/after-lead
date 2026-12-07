import { useEffect, useState, type ReactNode } from 'react'
import { Check, RefreshCcw } from 'lucide-react'
import { Skeleton } from '@afterlead/ui'

import { applyLivreur } from '@/components/livreur/apply-livreur'
import { LivreurOptionList } from '@/components/livreur/LivreurOptionList'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useI18n } from '@/lib/i18n'
import { usableLivreurs, useLivreursQuery } from '@/lib/livreur'
import type { ChangeCarrierResult } from '@/lib/shipping-api'

type Props = {
  token: string
  /** Orders the change applies to: this row, or every selected row when the row is selected. */
  orderIds: string[]
  /** Livreur the clicked order has now (preselected). */
  currentId: string | null
  /** Gouvernorats of those orders: a livreur that does not deliver them is disabled with the reason. */
  governorates?: Array<string | null | undefined>
  /** The clicked order already has a printed label: a change makes it out of date. */
  labelPrinted?: boolean
  ariaLabel: string
  /** `none`: change the order only; the popover is also used while the order is still being confirmed. */
  onChanged: (result: ChangeCarrierResult, carrierAccountId: string) => void
  children: ReactNode
  triggerClassName?: string
  stopPropagation?: boolean
  /** Controlled open state (e.g. opened from « Changer de livreur » elsewhere on the page). */
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

/** Click a livreur chip → pick another one for this order (or the whole selection). */
export function LivreurPopover({
  token,
  orderIds,
  currentId,
  governorates = [],
  labelPrinted = false,
  ariaLabel,
  onChanged,
  children,
  triggerClassName,
  stopPropagation = true,
  open: openProp,
  onOpenChange,
}: Props) {
  const { t } = useI18n()
  const [openState, setOpenState] = useState(false)
  const open = openProp ?? openState
  const setOpen = (next: boolean) => {
    if (openProp === undefined) setOpenState(next)
    onOpenChange?.(next)
  }
  const [selectedId, setSelectedId] = useState<string | null>(currentId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const q = useLivreursQuery(open ? token : null)
  const options = usableLivreurs(q.data?.items ?? [])

  useEffect(() => {
    if (open) {
      setSelectedId(currentId)
      setError(null)
    }
  }, [open, currentId])

  const many = orderIds.length > 1
  const changed = Boolean(selectedId) && selectedId !== currentId

  async function apply() {
    if (!selectedId || orderIds.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const res = await applyLivreur(token, orderIds, selectedId, t)
      onChanged(res, selectedId)
      setOpen(false)
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t('orderCarrier.error'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={ariaLabel}
        className={triggerClassName}
        onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
      >
        {children}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[19rem] p-2"
        onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
      >
        <p className="px-2 pb-1.5 pt-1 text-[11.5px] font-medium uppercase tracking-wide text-neutral-500">
          {t('orderCarrier.change')}
        </p>
        {q.isLoading ? (
          <div className="space-y-1.5 px-1 pb-1" aria-busy>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-10 w-full rounded-lg" />
            ))}
          </div>
        ) : options.length === 0 ? (
          <p className="px-2 py-4 text-center text-[12.5px] text-neutral-500">{t('orderCarrier.none')}</p>
        ) : (
          <LivreurOptionList options={options} selectedId={selectedId} onSelect={setSelectedId} governorates={governorates} />
        )}
        {changed && labelPrinted ? (
          <p className="mx-1 mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-body-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
            <RefreshCcw className="mt-px size-3.5 shrink-0" aria-hidden />
            {t('livreur.reprintNote')}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mx-1 mt-2 text-body-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        ) : null}
        <div className="mt-2 px-1 pb-1">
          <Button type="button" size="sm" className="w-full" loading={busy} disabled={!changed || busy} onClick={() => void apply()}>
            <Check className="size-3.5" />
            {many ? t('livreur.applySelected', { count: orderIds.length }) : t('orderCarrier.change.apply')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
