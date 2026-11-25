import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

import { Button, InfoTip } from '@afterlead/ui'
import { useI18n } from '@/lib/i18n'
import {
  applyWmsDisable,
  fetchReservationModeJob,
  previewReservationMode,
  previewWmsDisable,
  switchReservationMode,
  type ReservationMode,
  type ReservationModeJob,
  type ReservationModePreview,
  type WmsDisablePreview,
} from '@/lib/inventory-api'
import { ensureMissingPackTemplates } from '@/lib/wms-handout-api'
import { WMS_HOME_PATH } from '@/lib/wms-features'
import { InventorySettingsShell } from '@/pages/settings/inventory/InventorySettingsShell'
import { useInventorySettingsForm } from '@/pages/settings/inventory/use-inventory-settings-form'
import {
  SettingsChoiceCard,
  SettingsField,
  SettingsSection,
  SettingsToggleRow,
  sx,
} from '@/pages/settings/settings-ui'

const linkButtonClass =
  'mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-surface-2 px-3.5 text-[13px] font-medium text-neutral-800 hover:bg-neutral-100 dark:border-neutral-600 dark:text-neutral-100 dark:hover:bg-neutral-800'

/** Inventory & WMS → Warehouse: WMS activation, packing / picking options, exit rule. */
export function SettingsWmsPage() {
  const { t } = useI18n()
  const form = useInventorySettingsForm()
  const { canManage, saving, patchDraft, token, applySettings, toast } = form
  const [modeBusy, setModeBusy] = useState(false)
  const [templatesBusy, setTemplatesBusy] = useState(false)
  const [modePreview, setModePreview] = useState<ReservationModePreview | null>(null)
  const [job, setJob] = useState<ReservationModeJob | null>(null)
  const [offPreview, setOffPreview] = useState<WmsDisablePreview | null>(null)
  const [offBusy, setOffBusy] = useState(false)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [])

  useEffect(() => {
    const existing = form.settings?.reservationModeJob
    if (
      existing &&
      (existing.status === 'PENDING' || existing.status === 'RUNNING') &&
      !pollRef.current
    ) {
      setJob(existing)
      startPoll(existing.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- resume poll once when settings load
  }, [form.settings?.reservationModeJob?.id, form.settings?.reservationModeJob?.status])

  function stopPoll() {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }

  function startPoll(expectedId?: string) {
    stopPoll()
    if (!token) return
    pollRef.current = setInterval(() => {
      void (async () => {
        try {
          const res = await fetchReservationModeJob(token)
          const next = res.job
          if (!next) return
          if (expectedId && next.id !== expectedId) return
          setJob(next)
          if (next.status === 'DONE') {
            stopPoll()
            toast.showSuccess(
              t('settings.inv.wms.reservationModeDone', {
                done: String(next.done),
                total: String(next.total),
              }),
            )
          } else if (next.status === 'FAILED') {
            stopPoll()
            toast.showError(
              t('settings.inv.wms.reservationModeFailed', {
                error: next.error ?? t('common.error'),
              }),
            )
          }
        } catch (err) {
          stopPoll()
          toast.showError(err instanceof Error ? err.message : t('common.error'))
        }
      })()
    }, 1500)
  }

  async function chooseReservationMode(next: ReservationMode) {
    if (!token || !canManage || !form.settings) return
    const current = form.settings.reservationMode === 'PARCEL_ONLY' ? 'PARCEL_ONLY' : 'SHELF'
    if (next === current) {
      setModePreview(null)
      return
    }
    setModeBusy(true)
    try {
      const preview = await previewReservationMode(token, next)
      setModePreview(preview)
      if (!preview.canApply) {
        toast.showError(preview.blockers[0] ?? t('common.error'))
      }
    } catch (err) {
      toast.showError(err instanceof Error ? err.message : t('common.error'))
      setModePreview(null)
    } finally {
      setModeBusy(false)
    }
  }

  async function confirmReservationMode() {
    if (!token || !canManage || !modePreview?.canApply) return
    setModeBusy(true)
    try {
      const res = await switchReservationMode(token, modePreview.to)
      applySettings(res.settings)
      setJob(res.job)
      setModePreview(null)
      toast.showSuccess(t('settings.inv.wms.reservationModeSaved'))
      if (res.job.status === 'PENDING' || res.job.status === 'RUNNING') {
        startPoll(res.job.id)
      } else if (res.job.status === 'FAILED') {
        toast.showError(
          t('settings.inv.wms.reservationModeFailed', {
            error: res.job.error ?? t('common.error'),
          }),
        )
      }
    } catch (err) {
      toast.showError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setModeBusy(false)
    }
  }

  /** ON → OFF: nothing in the bins → plain save; otherwise show what gets regrouped and closed first. */
  async function requestLocationsOff() {
    if (!token || !canManage) return
    setOffBusy(true)
    try {
      const preview = await previewWmsDisable(token)
      if (preview.nothingToDo) {
        setOffPreview(null)
        patchDraft({ wmsEnabled: false })
      } else {
        setOffPreview(preview)
      }
    } catch (err) {
      toast.showError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setOffBusy(false)
    }
  }

  async function confirmLocationsOff() {
    if (!token || !canManage || !offPreview) return
    setOffBusy(true)
    try {
      const res = await applyWmsDisable(token)
      applySettings(res.settings)
      setOffPreview(null)
      toast.showSuccess(t('settings.inv.wms.off.done', { units: String(res.moved.units) }))
    } catch (err) {
      toast.showError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setOffBusy(false)
    }
  }

  return (
    <InventorySettingsShell form={form} sections={3}>
      {({ settings, draft }) => {
        const channelMode = settings.stockSourceMode === 'CHANNEL'
        const reservationMode = settings.reservationMode === 'PARCEL_ONLY' ? 'PARCEL_ONLY' : 'SHELF'
        const activeJob =
          job ??
          (settings.reservationModeJob?.status === 'PENDING' ||
          settings.reservationModeJob?.status === 'RUNNING'
            ? settings.reservationModeJob
            : null)
        return (
          <>
            <SettingsSection
              title={t('settings.inv.wms.reservationMode')}
              tip={t('settings.inv.wms.reservationModeTip')}
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <SettingsChoiceCard
                  selected={reservationMode === 'SHELF'}
                  onSelect={() => {
                    if (!canManage || modeBusy || saving || activeJob) return
                    void chooseReservationMode('SHELF')
                  }}
                  title={t('settings.inv.wms.reservationShelf')}
                  description={t('settings.inv.wms.reservationShelfHint')}
                />
                <SettingsChoiceCard
                  selected={reservationMode === 'PARCEL_ONLY'}
                  onSelect={() => {
                    if (!canManage || modeBusy || saving || activeJob) return
                    void chooseReservationMode('PARCEL_ONLY')
                  }}
                  title={t('settings.inv.wms.reservationParcel')}
                  description={t('settings.inv.wms.reservationParcelHint')}
                />
              </div>
              {activeJob ? (
                <div className="mt-3 rounded-xl border border-neutral-200 bg-surface-2 p-3 text-[13px] dark:border-white/[0.08]">
                  <p className="font-medium">
                    {t('settings.inv.wms.reservationProgress', {
                      done: String(activeJob.done),
                      total: String(activeJob.total || '…'),
                    })}
                  </p>
                </div>
              ) : null}
              {modePreview ? (
                <div className="mt-3 rounded-xl border border-neutral-200 bg-surface-2 p-3 text-[13px] dark:border-white/[0.08]">
                  <p className="flex flex-wrap items-center gap-1.5 font-medium tabular-nums">
                    <span>
                      {t('settings.inv.wms.reservationPreviewShort', {
                        shelf: String(modePreview.shelfReservedOrders),
                        parcels: String(modePreview.parcelReservedOrders),
                        picks: String(modePreview.openPickTasks),
                      })}
                    </span>
                    <InfoTip
                      text={[
                        modePreview.shelfOrdersFate,
                        modePreview.pickTasksFate,
                        modePreview.missingTemplatesFate,
                        t('settings.inv.wms.reservationPreview', {
                          shelf: String(modePreview.shelfReservedOrders),
                          parcels: String(modePreview.parcelReservedOrders),
                          picks: String(modePreview.openPickTasks),
                          missing: String(modePreview.missingTemplates.length),
                        }),
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    />
                  </p>
                  {modePreview.missingTemplates.length ? (
                    <>
                      <ul className="mt-2 list-disc pl-5 text-amber-800 dark:text-amber-200">
                        {modePreview.missingTemplates.slice(0, 8).map((m) => (
                          <li key={m.variantId}>
                            {m.title}
                            {m.sku ? ` (${m.sku})` : ''}
                          </li>
                        ))}
                      </ul>
                      <Button
                        type="button"
                        size="sm"
                        className="mt-2"
                        disabled={templatesBusy || !token}
                        loading={templatesBusy}
                        onClick={() => {
                          if (!token) return
                          setTemplatesBusy(true)
                          void ensureMissingPackTemplates(token)
                            .then(async (res) => {
                              toast.showSuccess(
                                t('settings.inv.wms.reservationTemplatesCreated', {
                                  n: String(res.created),
                                }),
                              )
                              const next = await previewReservationMode(token, modePreview.to)
                              setModePreview(next)
                            })
                            .catch((err) =>
                              toast.showError(err instanceof Error ? err.message : t('common.error')),
                            )
                            .finally(() => setTemplatesBusy(false))
                        }}
                      >
                        {t('settings.inv.wms.reservationCreateTemplates')}
                      </Button>
                    </>
                  ) : null}
                  {modePreview.canApply ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={modeBusy || Boolean(activeJob)}
                        onClick={() => void confirmReservationMode()}
                      >
                        {t('settings.inv.wms.reservationApply')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={modeBusy}
                        onClick={() => setModePreview(null)}
                      >
                        {t('common.cancel')}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}
              <Link to="/app/wms/preparation" className={linkButtonClass}>
                {t('settings.inv.wms.openPreparation')}
                <ArrowRight className="size-4 rtl:-scale-x-100" />
              </Link>
            </SettingsSection>

            <SettingsSection title={t('settings.inv.wms.title')}>
              {!draft.wmsEnabled ? (
                <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/50 dark:bg-amber-950/30">
                  <p className="text-[14px] font-semibold text-amber-950 dark:text-amber-50">
                    {t('settings.inv.wms.enableTitle')}
                  </p>
                  <p className="mt-1 text-[13px] text-amber-900/80 dark:text-amber-100/80">
                    {t('settings.inv.wms.enableBody')}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    className="mt-3"
                    disabled={!canManage || channelMode || saving}
                    onClick={() => patchDraft({ wmsEnabled: true })}
                  >
                    {t('settings.inv.wms.enableTitle')}
                  </Button>
                  {channelMode ? (
                    <p className="mt-2 text-[12px] text-amber-800 dark:text-amber-200">
                      {t('settings.inv.wms.switchSourceFirst')}
                    </p>
                  ) : null}
                </div>
              ) : null}
              <SettingsToggleRow
                label={t('settings.inv.wms.toggle')}
                tip={t('settings.inv.wms.toggleHelp')}
                checked={draft.wmsEnabled}
                disabled={!canManage || channelMode || offBusy || Boolean(offPreview)}
                onCheckedChange={(v) => {
                  if (v) patchDraft({ wmsEnabled: true })
                  else if (settings.wmsEnabled) void requestLocationsOff()
                  else patchDraft({ wmsEnabled: false })
                }}
              />
              {offPreview ? (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[13px] dark:border-amber-900/50 dark:bg-amber-950/30">
                  <p className="font-semibold text-amber-950 dark:text-amber-50">{t('settings.inv.wms.off.title')}</p>
                  <p className="mt-1 tabular-nums text-amber-900 dark:text-amber-100">
                    {t('settings.inv.wms.off.summary', {
                      units: String(offPreview.totals.units),
                      variants: String(offPreview.totals.variants),
                      locations: String(offPreview.totals.locations),
                    })}
                  </p>
                  <ul className="mt-2 list-disc pl-5 tabular-nums text-amber-900 dark:text-amber-100">
                    {offPreview.warehouses
                      .flatMap((w) => w.locations)
                      .slice(0, 8)
                      .map((l) => (
                        <li key={l.id}>
                          {t('settings.inv.wms.off.locationLine', {
                            code: l.code,
                            units: String(l.units),
                            variants: String(l.variants),
                          })}
                        </li>
                      ))}
                  </ul>
                  {offPreview.openPutawayTasks + offPreview.openPickTasks + offPreview.openPickWaves > 0 ? (
                    <p className="mt-2 flex flex-wrap items-center gap-1.5 tabular-nums text-amber-900 dark:text-amber-100">
                      <span>
                        {t('settings.inv.wms.off.tasks', {
                          putaway: String(offPreview.openPutawayTasks),
                          picks: String(offPreview.openPickTasks),
                          waves: String(offPreview.openPickWaves),
                        })}
                      </span>
                      <InfoTip text={t('settings.inv.wms.off.tasksTip')} />
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      loading={offBusy}
                      disabled={offBusy}
                      onClick={() => void confirmLocationsOff()}
                    >
                      {t('settings.inv.wms.off.confirm')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={offBusy}
                      onClick={() => setOffPreview(null)}
                    >
                      {t('common.cancel')}
                    </Button>
                  </div>
                </div>
              ) : null}
              <Link
                to={draft.wmsEnabled ? WMS_HOME_PATH : '/app/settings/inventaire/entrepots'}
                className={linkButtonClass}
              >
                {draft.wmsEnabled ? t('wms.structure.settings.open') : t('wms.structure.settings.openWarehouses')}
                <ArrowRight className="size-4 rtl:-scale-x-100" />
              </Link>
            </SettingsSection>

            <SettingsSection title={t('settings.inv.wms.opsTitle')} tip={t('settings.inv.wms.opsDesc')}>
              {reservationMode !== 'PARCEL_ONLY' ? (
                <>
                  <SettingsToggleRow
                    label={t('settings.inv.wms.packVerify')}
                    tip={t('settings.inv.wms.packVerifyHelp')}
                    checked={draft.wmsPackVerify}
                    disabled={!canManage}
                    onCheckedChange={(v) => patchDraft({ wmsPackVerify: v })}
                  />
                  <SettingsToggleRow
                    label={t('settings.inv.wms.waves')}
                    tip={t('settings.inv.wms.wavesHelp')}
                    checked={draft.wmsWavePicking}
                    disabled={!canManage}
                    onCheckedChange={(v) => patchDraft({ wmsWavePicking: v })}
                  />
                </>
              ) : null}
              <SettingsField label={t('settings.inv.wms.issueRule')}>
                <select
                  className={sx.control}
                  disabled={!canManage}
                  value={draft.wmsIssueRule}
                  onChange={() => patchDraft({ wmsIssueRule: 'FIFO' })}
                >
                  <option value="FIFO">{t('settings.inv.wms.fifo')}</option>
                  <option value="FEFO" disabled>
                    {t('settings.inv.wms.fefoSoon')}
                  </option>
                </select>
              </SettingsField>
            </SettingsSection>
          </>
        )
      }}
    </InventorySettingsShell>
  )
}
