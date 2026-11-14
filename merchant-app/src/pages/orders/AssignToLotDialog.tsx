import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { useGovernorateLabel } from '@/lib/governorate-labels'
import {
  attachOrdersToLot,
  closeShipmentLot,
  createShipmentLot,
  fetchLotPrintData,
  listShipmentLots,
  type ShipmentLotRow,
} from '@/lib/shipping-lots-api'
import type { ShippingSettings } from '@/lib/shipping-api'
import { WizardStep } from '@afterlead/ui'

import { printLabelsFromClick } from '@/lib/shipping-api'
import {
  isStatusChangedError,
  pickExpected,
  skippedFromError,
  skippedIds,
  type ExpectedStatusMap,
  type SkippedOrder,
} from '@/lib/skipped-orders'
import { buildLotLabelHtml, printLotLabelHtml } from '@/print/build-lot-label-html'
import { ActionFooter } from '@/components/ui/action-footer'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

import {
  groupOrdersForLot,
  type LotAssignableOrder,
  type LotConflictGroup,
  wouldExceedLotCapacity,
} from './assign-to-lot'

type Mode = 'pack' | 'ready'

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: Mode
  orders: LotAssignableOrder[]
  settings: ShippingSettings | null
  /** Statuses shown when the dialog opened: orders that moved since are skipped by the API. */
  expectedStatus?: ExpectedStatusMap
  onDone: (skipped: SkippedOrder[]) => void
}

type Step = 'conflict' | 'configure'

export function AssignToLotDialog({
  open,
  onOpenChange,
  mode,
  orders,
  settings,
  expectedStatus,
  onDone,
}: Props) {
  const { token } = useAuth()
  const { t } = useI18n()
  const govLabel = useGovernorateLabel()
  const groupByGov = settings?.lotsGroupByGovernorate === true
  const capacityLimited = settings?.lotsCapacityLimited !== false
  const defaultCapacity = settings?.lotsDefaultCapacity ?? 30

  const groups = useMemo(
    () => groupOrdersForLot(orders, groupByGov, t('lots.noCarrier')),
    [orders, groupByGov, t],
  )
  const conflict = groups.length > 1

  const [step, setStep] = useState<Step>('configure')
  const [activeGroup, setActiveGroup] = useState<LotConflictGroup | null>(null)
  const [openLots, setOpenLots] = useState<ShipmentLotRow[]>([])
  const [lotChoice, setLotChoice] = useState<'new' | string>('new')
  const [boxCount, setBoxCount] = useState(1)
  const [capacityOverride, setCapacityOverride] = useState('')
  const [closeAfter, setCloseAfter] = useState(true)
  const [printLotLabel, setPrintLotLabel] = useState(true)
  const [printBordereaux, setPrintBordereaux] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setLotChoice('new')
    setBoxCount(1)
    setCapacityOverride(capacityLimited ? String(defaultCapacity) : '')
    setCloseAfter(true)
    setPrintLotLabel(settings?.lotsAutoPrintOnClose !== false)
    setPrintBordereaux(true)
    if (conflict) {
      setStep('conflict')
      setActiveGroup(null)
    } else {
      setStep('configure')
      setActiveGroup(groups[0] ?? null)
    }
  }, [open, conflict, groups, capacityLimited, defaultCapacity, settings?.lotsAutoPrintOnClose])

  useEffect(() => {
    if (!open || !token || !activeGroup || step !== 'configure') return
    let cancelled = false
    void listShipmentLots(token, {
      status: 'OPEN',
      carrierAccountId: activeGroup.carrierAccountId,
      warehouseId: activeGroup.warehouseId ?? undefined,
    })
      .then((res) => {
        if (cancelled) return
        const matching = res.items.filter((lot) => {
          if ((lot.warehouseId ?? null) !== (activeGroup.warehouseId ?? null)) return false
          if ((lot.carrierAccountId ?? null) !== (activeGroup.carrierAccountId ?? null)) {
            return false
          }
          if (groupByGov) {
            const a = (lot.governorate ?? '').trim().toLowerCase()
            const b = (activeGroup.governorate ?? '').trim().toLowerCase()
            if (a !== b) return false
          }
          return true
        })
        setOpenLots(matching)
      })
      .catch(() => {
        if (!cancelled) setOpenLots([])
      })
    return () => {
      cancelled = true
    }
  }, [open, token, activeGroup, step, groupByGov])

  const selectedExisting =
    lotChoice !== 'new' ? openLots.find((l) => l.id === lotChoice) ?? null : null

  const capacityPreview = useMemo(() => {
    if (!capacityLimited) return null
    if (selectedExisting) return selectedExisting.capacity
    const n = Number(capacityOverride)
    return Number.isFinite(n) && n >= 1 ? Math.min(500, Math.floor(n)) : defaultCapacity
  }, [capacityLimited, selectedExisting, capacityOverride, defaultCapacity])

  const addingCount = activeGroup?.orderIds.length ?? 0
  const capacityBlock =
    selectedExisting &&
    wouldExceedLotCapacity(selectedExisting.orderCount, selectedExisting.capacity, addingCount)

  async function packGroup(
    group: LotConflictGroup,
    opts: {
      lotId: string | 'new'
      boxCount: number
      capacity: number | null
      closeAfter: boolean
      printLotLabel: boolean
      printBordereaux: boolean
    },
    skippedOut: SkippedOrder[],
  ): Promise<ShipmentLotRow> {
    if (!token) throw new Error(t('shippingUi.manifests.notAuthenticated'))
    let lotId = opts.lotId
    if (lotId === 'new') {
      const created = await createShipmentLot(token, {
        carrierAccountId: group.carrierAccountId,
        warehouseId: group.warehouseId,
        governorate: groupByGov ? group.governorate : null,
        capacity: opts.capacity,
        boxCount: opts.boxCount,
      })
      lotId = created.id
    }

    const attached = await attachOrdersToLot(token, lotId, {
      orderIds: group.orderIds,
      markReady: mode === 'pack',
      manual: true,
      expectedStatus: pickExpected(expectedStatus, group.orderIds),
    })
    const { skipped = [], ...attachedLot } = attached
    let lot: ShipmentLotRow = attachedLot
    skippedOut.push(...skipped)
    const gone = skippedIds(skipped)
    const attachedIds = group.orderIds.filter((id) => !gone.has(id))

    if (opts.closeAfter) {
      const closed = await closeShipmentLot(token, lot.id, { boxCount: opts.boxCount })
      lot = closed.lot
      if (opts.printLotLabel || closed.autoPrint) {
        try {
          const data = await fetchLotPrintData(token, lot.id)
          printLotLabelHtml(buildLotLabelHtml(data))
        } catch {
          /* print best-effort */
        }
      }
    } else if (opts.printLotLabel) {
      try {
        const data = await fetchLotPrintData(token, lot.id)
        printLotLabelHtml(buildLotLabelHtml(data))
      } catch {
        /* print best-effort */
      }
    }

    if (opts.printBordereaux && attachedIds.length) {
      try {
        await printLabelsFromClick(token, attachedIds)
      } catch {
        /* print best-effort */
      }
    }

    return lot
  }

  async function onConfirmSingle() {
    if (!activeGroup || capacityBlock) return
    setBusy(true)
    setError(null)
    const skipped: SkippedOrder[] = []
    try {
      await packGroup(
        activeGroup,
        {
          lotId: lotChoice,
          boxCount: Math.max(1, boxCount),
          capacity: capacityLimited ? (capacityPreview ?? defaultCapacity) : null,
          closeAfter,
          printLotLabel,
          printBordereaux,
        },
        skipped,
      )
      onOpenChange(false)
      onDone(skipped)
    } catch (e) {
      skipped.push(...skippedFromError(e))
      if (isStatusChangedError(e)) {
        onOpenChange(false)
        onDone(skipped)
      } else {
        setError(e instanceof Error ? e.message : t('lots.assignError'))
      }
    } finally {
      setBusy(false)
    }
  }

  async function onConfirmSplit() {
    setBusy(true)
    setError(null)
    const skipped: SkippedOrder[] = []
    try {
      for (const group of groups) {
        try {
          await packGroup(
            group,
            {
              lotId: 'new',
              boxCount: 1,
              capacity: capacityLimited ? defaultCapacity : null,
              closeAfter,
              printLotLabel,
              printBordereaux,
            },
            skipped,
          )
        } catch (e) {
          if (!isStatusChangedError(e)) throw e
          skipped.push(...skippedFromError(e))
        }
      }
      onOpenChange(false)
      onDone(skipped)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('lots.assignError'))
    } finally {
      setBusy(false)
    }
  }

  const title =
    mode === 'pack' ? t('lots.assignTitlePack') : t('lots.assignTitleReady')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-0 p-0 sm:max-w-lg">
        <DialogHeader className="border-b border-neutral-200 px-4 py-3 dark:border-white/10">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {t('lots.assignSansScanNote')}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[70vh] space-y-3 overflow-auto px-4 py-3 text-[13px]">
          {error ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          ) : null}

          <WizardStep stepKey={step} index={step === 'conflict' ? 0 : 1} className="space-y-3">
            {step === 'conflict' ? (
              <>
                <p className="text-neutral-600 dark:text-neutral-300">
                  {t('lots.assignConflictIntro', { count: orders.length })}
                </p>
                <ul className="space-y-2">
                  {groups.map((g) => (
                    <li
                      key={g.key}
                      className="rounded-lg border border-neutral-200 px-3 py-2 dark:border-white/10"
                    >
                      <div className="font-medium">
                        {g.carrierLabel}
                        <span className="font-normal text-neutral-500">
                          {' '}
                          · {g.warehouseLabel}
                          {g.governorate ? ` · ${govLabel(g.governorate)}` : ''}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[12px] text-neutral-500">
                        {t('lots.assignGroupCount', { count: g.orderIds.length })}
                        {g.orderRefs.length <= 4
                          ? ` — ${g.orderRefs.join(', ')}`
                          : ` — ${g.orderRefs.slice(0, 3).join(', ')}…`}
                      </div>
                      <button
                        type="button"
                        className="mt-1.5 text-[12px] font-medium text-sky-700 underline-offset-2 hover:underline dark:text-sky-300"
                        onClick={() => {
                          setActiveGroup(g)
                          setLotChoice('new')
                          setStep('configure')
                        }}
                      >
                        {t('lots.assignThisGroup')}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : activeGroup ? (
              <>
                <div className="rounded-lg bg-neutral-50 px-3 py-2 dark:bg-white/[0.04]">
                  <span className="font-medium">{activeGroup.carrierLabel}</span>
                  <span className="text-neutral-500">
                    {' '}
                    · {activeGroup.warehouseLabel}
                    {activeGroup.governorate ? ` · ${govLabel(activeGroup.governorate)}` : ''}
                  </span>
                  <div className="mt-0.5 text-[12px] text-neutral-500">
                    {t('lots.assignGroupCount', { count: activeGroup.orderIds.length })}
                  </div>
                </div>

                <fieldset className="space-y-1.5">
                  <legend className="text-[12px] font-medium text-neutral-600 dark:text-neutral-300">
                    {t('lots.assignLotChoice')}
                  </legend>
                  <label className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="lot-choice"
                      checked={lotChoice === 'new'}
                      onChange={() => setLotChoice('new')}
                    />
                    {t('lots.assignNewLot')}
                  </label>
                  {openLots.map((lot) => {
                    const full = wouldExceedLotCapacity(
                      lot.orderCount,
                      lot.capacity,
                      addingCount,
                    )
                    return (
                      <label
                        key={lot.id}
                        className={cn(
                          'flex items-center gap-2',
                          full && 'opacity-50',
                        )}
                      >
                        <input
                          type="radio"
                          name="lot-choice"
                          disabled={full}
                          checked={lotChoice === lot.id}
                          onChange={() => setLotChoice(lot.id)}
                        />
                        <span>
                          {lot.ref}{' '}
                          <span className="text-neutral-500">
                            (
                            {lot.capacity == null || lot.capacity <= 0
                              ? t('lots.parcelsCount', { count: lot.orderCount })
                              : `${lot.orderCount}/${lot.capacity}`}
                            )
                            {full ? ` — ${t('lots.assignCapacityFull')}` : ''}
                          </span>
                        </span>
                      </label>
                    )
                  })}
                </fieldset>

                {lotChoice === 'new' && capacityLimited ? (
                  <label className="block text-[12px] font-medium text-neutral-600">
                    {t('lots.settingsCapacity')}
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={capacityOverride}
                      onChange={(e) => setCapacityOverride(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
                    />
                  </label>
                ) : null}

                <label className="block text-[12px] font-medium text-neutral-600">
                  {t('lots.boxCountLabel')}
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={boxCount}
                    onChange={(e) => setBoxCount(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 h-9 w-full rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-white/10 dark:bg-white/[0.04]"
                  />
                </label>

                {capacityBlock ? (
                  <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                    {t('lots.assignCapacityFull')}
                  </p>
                ) : null}

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={closeAfter}
                    onChange={(e) => setCloseAfter(e.target.checked)}
                  />
                  {t('lots.assignCloseAfter')}
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={printLotLabel}
                    onChange={(e) => setPrintLotLabel(e.target.checked)}
                  />
                  {t('lots.assignPrintLabel')}
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={printBordereaux}
                    onChange={(e) => setPrintBordereaux(e.target.checked)}
                  />
                  {t('lots.assignPrintBordereaux')}
                </label>
              </>
            ) : null}
          </WizardStep>

        </div>

        {step === 'conflict' ? (
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="button" disabled={busy} onClick={() => void onConfirmSplit()}>
              {t('lots.assignSplitByCarrier')}
            </Button>
          </DialogFooter>
        ) : conflict ? (
          <ActionFooter
            primary={{
              id: 'confirm',
              label: busy ? '…' : t('lots.assignConfirm'),
              disabled: busy || !activeGroup || !!capacityBlock,
              onSelect: () => void onConfirmSingle(),
            }}
            secondary={{
              id: 'cancel',
              label: t('common.cancel'),
              disabled: busy,
              onSelect: () => onOpenChange(false),
            }}
            more={[
              {
                id: 'back',
                label: t('lots.assignBack'),
                disabled: busy,
                onSelect: () => setStep('conflict'),
              },
            ]}
          />
        ) : (
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              disabled={busy || !activeGroup || !!capacityBlock}
              onClick={() => void onConfirmSingle()}
            >
              {busy ? '…' : t('lots.assignConfirm')}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
