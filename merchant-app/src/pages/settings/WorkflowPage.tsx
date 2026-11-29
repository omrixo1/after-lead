import { Fragment, useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Link } from 'react-router-dom'
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  GripVertical,
  Plus,
  Search,
} from 'lucide-react'

import { ApiError } from '@/lib/api'
import {
  compareFlowStages,
  FLOW_GROUPS,
  isDefaultStageName,
  STAGE_STATUS_LABELS,
  type AppLocale,
  type FlowMode,
  type StageNameI18n,
} from '@afterlead/shared'

import { translate, useI18n, type MessageKey } from '@/lib/i18n'
import { stageLabel as resolveStageLabel, useStageLabel } from '@/lib/stage-label'
import { useAuth } from '@/auth/auth-context'
import { InfoTip } from '@afterlead/ui'
import { Switch } from '@/components/ui/switch'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import type { OrderStatusApi } from '@/lib/orders-api'
import {
  createStage,
  deleteStage,
  fetchWorkflow,
  reorderStages,
  updateStage,
  type WorkflowPhase,
  type WorkflowStage,
} from '@/lib/workflow-api'
import { cn } from '@/lib/utils'
import { SettingsPageSkeleton, sx } from '@/pages/settings/settings-ui'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useRetainedValue } from '@afterlead/ui'

function statusLabelKey(status: OrderStatusApi): MessageKey {
  return `workflow.status.${status}` as MessageKey
}

function statusHintKey(status: OrderStatusApi): MessageKey {
  return `workflow.statusHint.${status}` as MessageKey
}

type GlobalRow = {
  status: OrderStatusApi
  label: string
  color: string
  phase: WorkflowPhase
  meaning: string
  explanation: string
  systemOnly: boolean
  orderCount: number
  entries: string[]
  exits: string[]
}

type Draft = {
  id?: string
  /** Empty for a stage that still has its default name (shown translated). */
  name: string
  nameI18n: Record<AppLocale, string>
  description: string
  color: string
  globalStatus: OrderStatusApi
  isDefault: boolean
}

const STAGE_LOCALES: AppLocale[] = ['fr', 'en', 'ar']

const emptyNameI18n = (): Record<AppLocale, string> => ({ fr: '', en: '', ar: '' })

const emptyDraft = (color: string, status: OrderStatusApi): Draft => ({
  name: '',
  nameI18n: emptyNameI18n(),
  description: '',
  color,
  globalStatus: status,
  isDefault: false,
})

export function WorkflowPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const stageLabel = useStageLabel()
  const [stages, setStages] = useState<WorkflowStage[]>([])
  const [palette, setPalette] = useState<string[]>([])
  const [globals, setGlobals] = useState<GlobalRow[]>([])
  const [mode, setMode] = useState<FlowMode>('SHELF')
  const [hiddenFulfillment, setHiddenFulfillment] = useState<Array<{ id: string; name: string }>>([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [moveOrders, setMoveOrders] = useState<{ targetId: string } | null>(null)
  const moveOrdersShown = useRetainedValue(moveOrders)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reassign, setReassign] = useState<{ ids: string[]; count: number } | null>(null)
  const reassignShown = useRetainedValue(reassign)
  const [reassignTo, setReassignTo] = useState('')
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  async function reload() {
    if (!token) return
    const catalog = await fetchWorkflow(token)
    setStages(catalog.stages)
    setPalette(catalog.palette)
    setGlobals(catalog.globalStatuses)
    setMode(catalog.mode)
    setHiddenFulfillment(catalog.hiddenFulfillmentStages)
  }

  useEffect(() => {
    if (!token) return
    setLoading(true)
    reload()
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])


  const visibleCountByStatus = useMemo(() => {
    const counts = new Map<string, number>()
    for (const stage of stages) {
      counts.set(stage.globalStatus, (counts.get(stage.globalStatus) ?? 0) + 1)
    }
    return counts
  }, [stages])

  // Canonical flow order (then the merchant's order within one status); tabs and Home cards use the same.
  const filteredStages = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const matching = needle
      ? stages.filter(
          (stage) =>
            stageLabel(stage).toLowerCase().includes(needle) ||
            t(statusLabelKey(stage.globalStatus)).toLowerCase().includes(needle),
        )
      : stages
    return [...matching].sort(compareFlowStages)
  }, [stages, query, t, stageLabel])
  const activeStages = useMemo(() => filteredStages.filter((stage) => stage.activeInMode), [filteredStages])
  const otherModeStages = useMemo(() => filteredStages.filter((stage) => !stage.activeInMode), [filteredStages])

  const draftOriginal = draft?.id ? stages.find((stage) => stage.id === draft.id) : undefined
  const reassignFirst = reassignShown ? stages.find((stage) => stage.id === reassignShown.ids[0]) : undefined


  function openCreate(status?: OrderStatusApi) {
    const target = globals.find((global) => global.status === status) ?? globals[0]
    setDraft(emptyDraft(target?.color ?? palette[0] ?? '#334155', status ?? target?.status ?? 'PENDING'))
    setDirty(false)
    setSaveError(null)
  }

  function openEdit(stage: WorkflowStage) {
    setDraft({
      id: stage.id,
      name: isDefaultStageName(stage.name, stage.globalStatus) ? '' : stage.name,
      nameI18n: { ...emptyNameI18n(), ...stage.nameI18n },
      description: stage.description,
      color: stage.color,
      globalStatus: stage.globalStatus,
      isDefault: stage.isDefault,
    })
    setDirty(false)
    setSaveError(null)
  }

  async function saveDraft() {
    if (!token || !draft) return
    const original = draft.id ? stages.find((stage) => stage.id === draft.id) : undefined
    if (original && draft.globalStatus !== original.globalStatus && original.orderCount > 0) {
      setMoveOrders({ targetId: '' })
      return
    }
    await persistDraft()
  }

  async function persistDraft(reassignToStageId?: string) {
    if (!token || !draft) return
    setSaving(true)
    setSaveError(null)
    try {
      const original = draft.id ? stages.find((stage) => stage.id === draft.id) : undefined
      const name =
        draft.name.trim() ||
        (original && original.globalStatus === draft.globalStatus
          ? original.name
          : (STAGE_STATUS_LABELS[draft.globalStatus]?.fr ?? draft.globalStatus))
      const nameI18n: StageNameI18n = {}
      for (const locale of STAGE_LOCALES) {
        const value = draft.nameI18n[locale].trim()
        if (value) nameI18n[locale] = value
      }
      const body = {
        name,
        nameI18n,
        description: draft.description,
        color: draft.color,
        globalStatus: draft.globalStatus,
        isDefault: draft.isDefault,
        ...(reassignToStageId ? { reassignToStageId } : {}),
      }
      if (draft.id) await updateStage(token, draft.id, body)
      else await createStage(token, body)
      setDraft(null)
      setMoveOrders(null)
      await reload()
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && draft.id && !reassignToStageId) {
        setMoveOrders({ targetId: '' })
        return
      }
      setSaveError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setSaving(false)
    }
  }

  async function onToggle(stage: WorkflowStage, enabled: boolean) {
    if (!token) return
    try {
      await updateStage(token, stage.id, { enabled })
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    }
  }

  async function confirmReassign() {
    if (!token || !reassign || !reassignTo) return
    const [id, ...rest] = reassign.ids
    if (reassignTo === '__system__') await deleteStage(token, id, undefined, true)
    else await deleteStage(token, id, reassignTo)
    setReassignTo('')
    if (rest.length) {
      const next = stages.find((stage) => stage.id === rest[0])
      setReassign({ ids: rest, count: next?.orderCount ?? 0 })
      return
    }
    setReassign(null)
    setSelectedIds(new Set())
    await reload()
  }

  async function onDragEnd(event: DragEndEvent) {
    if (!token || !event.over || event.active.id === event.over.id) return
    const ids = filteredStages.map((stage) => stage.id)
    const from = ids.indexOf(String(event.active.id))
    const to = ids.indexOf(String(event.over.id))
    if (from < 0 || to < 0) return
    // The flow order is fixed: only stages sharing a status can be reordered among themselves.
    if (filteredStages[from]!.globalStatus !== filteredStages[to]!.globalStatus) return
    const nextVisible = arrayMove(ids, from, to)
    const visibleSet = new Set(ids)
    let cursor = 0
    const flat = stages.map((stage) => {
      if (!visibleSet.has(stage.id)) return stage.id
      const id = nextVisible[cursor]
      cursor += 1
      return id
    })
    setStages((prev) => {
      const rank = new Map(flat.map((id, index) => [id, (index + 1) * 10]))
      const byId = new Map(prev.map((stage) => [stage.id, stage]))
      return flat.map((id) => ({ ...byId.get(id)!, position: rank.get(id)! }))
    })
    await reorderStages(token, flat)
  }

  async function bulkSetEnabled(enabled: boolean) {
    if (!token || selectedIds.size === 0) return
    setError(null)
    try {
      for (const id of selectedIds) {
        const stage = stages.find((row) => row.id === id)
        if (stage && stage.enabled !== enabled) await updateStage(token, id, { enabled })
      }
      setSelectedIds(new Set())
      await reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
      await reload()
    }
  }

  async function bulkDelete() {
    if (!token || selectedIds.size === 0) return
    setError(null)
    const chosen = stages.filter((stage) => selectedIds.has(stage.id))
    const withOrders = chosen.filter((stage) => stage.orderCount > 0)
    try {
      for (const stage of chosen.filter((row) => row.orderCount === 0)) await deleteStage(token, stage.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
      await reload()
      return
    }
    if (withOrders.length) {
      // Dialogue de déplacement, étape par étape (repli système proposé).
      setReassign({ ids: withOrders.map((stage) => stage.id), count: withOrders[0].orderCount })
      setReassignTo('')
      await reload()
      return
    }
    setSelectedIds(new Set())
    await reload()
  }

  function renderRow(stage: WorkflowStage, dimmed = false) {
    return (
      <FlatStageRow
        key={stage.id}
        stage={stage}
        dimmed={dimmed}
        checked={selectedIds.has(stage.id)}
        onCheck={(checked) =>
          setSelectedIds((prev) => {
            const next = new Set(prev)
            if (checked) next.add(stage.id)
            else next.delete(stage.id)
            return next
          })
        }
        showDefaultBadge={(visibleCountByStatus.get(stage.globalStatus) ?? 0) >= 2}
        statusColor={globals.find((global) => global.status === stage.globalStatus)?.color ?? stage.color}
        onOpen={() => openEdit(stage)}
        onToggle={(enabled) => void onToggle(stage, enabled)}
      />
    )
  }

  if (loading) return <SettingsPageSkeleton variant="stages" />

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
          <input
            className={cn(sx.control, 'ps-9')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('settings.workflow.searchStage')}
            aria-label={t('settings.workflow.searchStageLabel')}
          />
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button variant="primary" type="button" onClick={() => openCreate()}>
            <Plus className="size-4" />
            {t('settings.workflow.newStage')}
          </Button>
        </div>
      </div>
      {error ? (
        <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">{error}</p>
      ) : null}

      {selectedIds.size > 0 ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-surface-border bg-surface-2 shadow-card px-3 py-2">
          <span className="text-[13px] font-medium">{t('settings.workflow.selectedCount', { count: selectedIds.size })}</span>
          <span className="mx-1 h-4 w-px bg-neutral-200 dark:bg-neutral-700" />
          <Button variant="ghost" size="sm" onClick={() => void bulkSetEnabled(true)}>
            {t('settings.workflow.show')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void bulkSetEnabled(false)}>
            {t('settings.workflow.hide')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-red-700 hover:text-red-800 dark:text-red-300"
            onClick={() => void bulkDelete()}
          >
            {t('settings.workflow.delete')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="ms-auto text-neutral-500"
            onClick={() => setSelectedIds(new Set())}
          >
            {t('settings.workflow.deselectAll')}
          </Button>
        </div>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-neutral-500 dark:text-neutral-400">
        <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[12px] font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
          {t(mode === 'PARCEL_ONLY' ? 'settings.workflow.flowModeParcel' : 'settings.workflow.flowModeShelf')}
        </span>
        <span>{t('settings.workflow.flowHelp')}</span>
      </div>
      {hiddenFulfillment.length > 0 ? (
        <p className="mb-3 text-[12px] text-neutral-500 dark:text-neutral-400">
          {t('settings.workflow.fulfillmentHidden', { names: hiddenFulfillment.map((row) => row.name).join(', ') })}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2 shadow-card">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => void onDragEnd(event)}>
          <table className="w-full min-w-[620px] text-[13px]">
            <thead>
              <tr className="border-b border-neutral-200 text-left text-[11px] font-medium uppercase tracking-wide text-neutral-400 dark:border-neutral-700">
                <th className="w-8 px-2 py-2.5" />
                <th className="w-8 px-2 py-2.5">
                  <input
                    type="checkbox"
                    className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                    aria-label={t('settings.workflow.selectAll')}
                    checked={filteredStages.length > 0 && filteredStages.every((stage) => selectedIds.has(stage.id))}
                    onChange={(event) =>
                      setSelectedIds(event.target.checked ? new Set(filteredStages.map((stage) => stage.id)) : new Set())
                    }
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">{t('settings.workflow.col.stage')}</th>
                <th className="px-3 py-2.5 font-medium">{t('settings.workflow.col.systemStatus')}</th>
                <th className="w-px whitespace-nowrap px-3 py-2.5 text-right font-medium">{t('settings.workflow.col.teams')}</th>
                <th className="w-px whitespace-nowrap px-3 py-2.5 text-right font-medium">{t('settings.workflow.col.visible')}</th>
              </tr>
            </thead>
            <SortableContext items={activeStages.map((stage) => stage.id)} strategy={verticalListSortingStrategy}>
              <tbody>
                {FLOW_GROUPS.map((group) => {
                  const rows = activeStages.filter((stage) => stage.group === group)
                  if (rows.length === 0) return null
                  return (
                    <Fragment key={group}>
                      <GroupHeaderRow label={t(`settings.workflow.group.${group}` as MessageKey)} count={rows.length} />
                      {rows.map((stage) => renderRow(stage))}
                    </Fragment>
                  )
                })}
              </tbody>
            </SortableContext>
            {otherModeStages.length > 0 ? (
              <SortableContext items={otherModeStages.map((stage) => stage.id)} strategy={verticalListSortingStrategy}>
                <tbody>
                  <GroupHeaderRow
                    label={t('settings.workflow.otherMode')}
                    count={otherModeStages.length}
                    help={t('settings.workflow.otherModeHelp')}
                  />
                  {otherModeStages.map((stage) => renderRow(stage, true))}
                </tbody>
              </SortableContext>
            ) : null}
          </table>
        </DndContext>
        {filteredStages.length === 0 ? (
          <p className="px-3 py-6 text-center text-[13px] text-neutral-500">{t('settings.workflow.noStageMatch', { query })}</p>
        ) : null}
      </div>

      <p className="mt-3 text-[13px] text-neutral-500 dark:text-neutral-400">
        {t('settings.workflow.afterCall')}{' '}
        <Link
          to="/app/settings/confirmation/horaires"
          className="font-medium text-neutral-700 underline-offset-2 hover:underline dark:text-neutral-200"
        >
          {t('settings.workflow.confirmationLink')}
        </Link>
      </p>

      <Sheet open={Boolean(draft)} onOpenChange={(open) => { if (!open) setDraft(null) }}>
        <SheetContent className="w-full gap-0 overflow-hidden p-0 max-sm:w-full! sm:max-w-[520px]">
          {draft ? (
            <form
              className="flex h-full min-h-0 flex-col"
              onSubmit={(event) => {
                event.preventDefault()
                if (dirty && (draft.id || draft.name.trim()) && !saving) void saveDraft()
              }}
            >
              <SheetHeader className="shrink-0 border-b border-neutral-200 px-5 py-4 pe-12 dark:border-neutral-700">
                <SheetTitle className="text-[16px] font-semibold">
                  {draft.id ? t('settings.workflow.editStage') : t('settings.workflow.newStage')}
                </SheetTitle>
                <SheetDescription className="text-[13px] text-neutral-500">
                  {t('settings.workflow.sheetSubtitle')}
                </SheetDescription>
              </SheetHeader>

              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
                <label className="block">
                  <span className={sx.label}>
                    {t('settings.workflow.field.name')} {draft.id ? null : <span className="text-red-600">*</span>}
                  </span>
                  <input
                    className={cn(sx.control, 'mt-1.5')}
                    value={draft.name}
                    autoFocus
                    maxLength={60}
                    placeholder={draft.id ? t(statusLabelKey(draft.globalStatus)) : t('settings.workflow.namePlaceholder')}
                    onChange={(event) => { setDraft({ ...draft, name: event.target.value }); setDirty(true) }}
                  />
                  {draft.id ? <span className={sx.help}>{t('settings.workflow.nameDefaultHelp')}</span> : null}
                </label>

                <div className="block">
                  <span className={sx.label}>{t('settings.workflow.field.nameI18n')}</span>
                  <div className="mt-1.5 space-y-2">
                    {STAGE_LOCALES.map((locale) => (
                      <label key={locale} className="flex items-center gap-2">
                        <span className="w-8 shrink-0 text-[12px] font-medium uppercase text-neutral-500">{locale}</span>
                        <input
                          className={sx.control}
                          dir={locale === 'ar' ? 'rtl' : 'ltr'}
                          lang={locale}
                          value={draft.nameI18n[locale]}
                          maxLength={60}
                          aria-label={t('settings.workflow.nameInLocale', { locale: locale.toUpperCase() })}
                          placeholder={resolveStageLabel(
                            { name: draft.name, globalStatus: draft.globalStatus },
                            locale,
                            (key) => translate(locale, key),
                          )}
                          onChange={(event) => {
                            setDraft({ ...draft, nameI18n: { ...draft.nameI18n, [locale]: event.target.value } })
                            setDirty(true)
                          }}
                        />
                      </label>
                    ))}
                  </div>
                  <span className={sx.help}>{t('settings.workflow.nameI18nHelp')}</span>
                </div>

                <label className="block">
                  <span className={sx.label}>{t('settings.workflow.field.description')}</span>
                  <textarea
                    className={cn(sx.control, 'mt-1.5 h-20 py-2')}
                    value={draft.description}
                    maxLength={160}
                    placeholder={t('settings.workflow.descriptionPlaceholder')}
                    onChange={(event) => { setDraft({ ...draft, description: event.target.value }); setDirty(true) }}
                  />
                  <span className={sx.help}>{t('settings.workflow.optionalInternal')}</span>
                </label>

                <div className="block">
                  <span className={sx.label}>{t('settings.workflow.field.systemStatus')}</span>
                  <StatusSelect
                    value={draft.globalStatus}
                    globals={globals}
                    onChange={(status) => {
                      const global = globals.find((row) => row.status === status)
                      setDraft({ ...draft, globalStatus: status, color: global?.color ?? draft.color })
                      setDirty(true)
                    }}
                  />
                  <span className={sx.help}>
                    {t('settings.workflow.systemStatusHelp')}
                    {draft.id && stages.find((stage) => stage.id === draft.id)?.orderCount
                      ? t('settings.workflow.systemStatusMoveHint')
                      : ''}
                  </span>
                </div>

                <ToggleCard
                  label={t('settings.workflow.defaultForStatus')}
                  help={t('settings.workflow.defaultForStatusHelp')}
                  checked={draft.isDefault}
                  onCheckedChange={(checked) => { setDraft({ ...draft, isDefault: checked }); setDirty(true) }}
                />

                <div>
                  <span className={sx.label}>{t('settings.workflow.teamAccess')}</span>
                  <div className="mt-1.5 rounded-xl border border-neutral-200 px-3 py-2.5 dark:border-neutral-700">
                    {draft.id ? (
                      <>
                        <span className="flex flex-wrap gap-1">
                          {(stages.find((stage) => stage.id === draft.id)?.teams ?? []).length === 0 ? (
                            <span className="text-[13px] text-neutral-500">
                              {t('settings.workflow.visibleByUnrestricted')}
                            </span>
                          ) : (
                            (stages.find((stage) => stage.id === draft.id)?.teams ?? []).map((team) => (
                              <span
                                key={team.id}
                                className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                              >
                                {team.name}
                              </span>
                            ))
                          )}
                        </span>
                        <span className={sx.help}>
                          {t('settings.workflow.teamAccessReadonly')}
                        </span>
                      </>
                    ) : (
                      <span className={sx.help}>
                        {t('settings.workflow.teamAccessAfterCreate')}
                      </span>
                    )}
                    <a
                      href="/app/settings/teams"
                      className="mt-1.5 inline-block text-[13px] font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {t('settings.workflow.manageTeams')}
                    </a>
                  </div>
                </div>
              </div>

              <div className="shrink-0 border-t border-neutral-200 px-5 py-4 dark:border-neutral-700">
                {saveError ? (
                  <p className="mb-3 flex gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] leading-5 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    {saveError}
                  </p>
                ) : null}
                <div className="flex items-center gap-3">
                  <span className="flex min-w-0 flex-1 items-center gap-1.5 text-[12px] text-neutral-500">
                    {dirty ? (
                      <>
                        <span className="size-1.5 shrink-0 rounded-full bg-amber-500" />
                        {t('settings.workflow.unsaved')}
                      </>
                    ) : draft.id ? (
                      t('settings.workflow.noChanges')
                    ) : (
                      t('settings.workflow.readyToCreate')
                    )}
                  </span>
                  <Button variant="secondary" type="button" onClick={() => setDraft(null)}>
                    {t('common.cancel')}
                  </Button>
                  <Button variant="primary" type="submit"
                    disabled={!dirty || (!draft.id && !draft.name.trim()) || saving}
                    loading={saving}>
                    {saving ? t('common.saving') : draft.id ? t('common.save') : t('settings.workflow.createStage')}
                  </Button>
                </div>
                {!draft.id && !draft.name.trim() ? (
                  <p className="mt-2 text-end text-[12px] text-neutral-400">{t('settings.workflow.nameRequired')}</p>
                ) : null}
              </div>
            </form>
          ) : null}
        </SheetContent>
      </Sheet>

      <Dialog open={Boolean(moveOrders && draft?.id)} onOpenChange={(open) => !open && setMoveOrders(null)}>
        <DialogContent className="max-w-md bg-surface-2">
          {moveOrdersShown && draft?.id ? (
            <div className="min-h-0 overflow-y-auto p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                  <AlertTriangle className="size-4" />
                </span>
                <div className="min-w-0">
                  <DialogTitle className="text-[15px] font-semibold">{t('settings.workflow.moveFirst.title')}</DialogTitle>
                  <DialogDescription className="mt-1 text-[13px] leading-5 text-neutral-500">
                    {t('settings.workflow.moveFirst.body', {
                      name: draftOriginal ? stageLabel(draftOriginal) : '',
                      count: stages.find((stage) => stage.id === draft.id)?.orderCount ?? 0,
                      status: t(statusLabelKey(stages.find((stage) => stage.id === draft.id)?.globalStatus ?? draft.globalStatus)),
                    })}
                  </DialogDescription>
                </div>
              </div>
              <div className="mt-4 space-y-2">
                {stages
                  .filter((stage) => {
                    const source = stages.find((row) => row.id === draft.id)
                    return source && stage.id !== source.id && stage.globalStatus === source.globalStatus && stage.enabled
                  })
                  .map((stage) => {
                    const selected = moveOrdersShown.targetId === stage.id
                    return (
                      <Button
                        key={stage.id}
                        variant="ghost"
                        aria-pressed={selected}
                        className={cn(
                          'flex h-auto w-full items-center justify-start gap-2 whitespace-normal rounded-xl border px-3 py-2.5 text-start font-normal transition-colors active:scale-100',
                          selected
                            ? 'border-primary/40 bg-primary/5'
                            : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800',
                        )}
                        onClick={() => setMoveOrders({ targetId: stage.id })}
                      >
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: stage.color }} />
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{stageLabel(stage)}</span>
                        {selected ? <Check className="size-4 shrink-0 text-primary" /> : null}
                      </Button>
                    )
                  })}
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="secondary" type="button" onClick={() => setMoveOrders(null)}>
                  {t('settings.workflow.back')}
                </Button>
                <Button variant="primary" type="button"
                  disabled={!moveOrdersShown.targetId || saving}
                  onClick={() => void persistDraft(moveOrdersShown.targetId)}
                >
                  {t('settings.workflow.moveAndSave')}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(reassign)}
        onOpenChange={(open) => {
          if (open) return
          setReassign(null)
          setReassignTo('')
          void reload()
        }}
      >
        <DialogContent className="max-w-md bg-surface-2">
          {reassignShown ? (
            <div className="min-h-0 overflow-y-auto p-5">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                  <AlertTriangle className="size-4" />
                </span>
                <div className="min-w-0">
                  <DialogTitle className="text-[15px] font-semibold">{t('settings.workflow.deleteStage.title')}</DialogTitle>
                  <DialogDescription className="mt-1 text-[13px] leading-5 text-neutral-500">
                    {t('settings.workflow.deleteStage.body', {
                      name: reassignFirst ? stageLabel(reassignFirst) : '',
                      count: reassignShown.count,
                      status: t(statusLabelKey(stages.find((stage) => stage.id === reassignShown.ids[0])?.globalStatus ?? 'PENDING')),
                    })}
                    {reassignShown.ids.length > 1 ? t('settings.workflow.deleteStage.more', { count: reassignShown.ids.length - 1 }) : ''}
                  </DialogDescription>
                </div>
              </div>
              <div className="mt-4 space-y-2">
                {stages
                  .filter((stage) => {
                    const source = stages.find((row) => row.id === reassignShown.ids[0])
                    return source && stage.id !== source.id && stage.globalStatus === source.globalStatus && stage.enabled
                  })
                  .map((stage) => {
                    const selected = reassignTo === stage.id
                    return (
                      <Button
                        key={stage.id}
                        variant="ghost"
                        aria-pressed={selected}
                        className={cn(
                          'flex h-auto w-full items-center justify-start gap-2 whitespace-normal rounded-xl border px-3 py-2.5 text-start font-normal transition-colors active:scale-100',
                          selected
                            ? 'border-primary/40 bg-primary/5'
                            : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800',
                        )}
                        onClick={() => setReassignTo(stage.id)}
                      >
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: stage.color }} />
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{stageLabel(stage)}</span>
                        {selected ? <Check className="size-4 shrink-0 text-primary" /> : null}
                      </Button>
                    )
                  })}
                <Button
                  variant="ghost"
                  aria-pressed={reassignTo === '__system__'}
                  className={cn(
                    'flex h-auto w-full items-center justify-start gap-2 whitespace-normal rounded-xl border px-3 py-2.5 text-start font-normal transition-colors active:scale-100',
                    reassignTo === '__system__'
                      ? 'border-primary/40 bg-primary/5'
                      : 'border-neutral-200 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-800',
                  )}
                  onClick={() => setReassignTo('__system__')}
                >
                  <span className="size-2.5 shrink-0 rounded-full bg-neutral-400" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{t('settings.workflow.systemFallback')}</span>
                    <span className="block text-[12px] text-neutral-500">{t('settings.workflow.systemFallbackHint')}</span>
                  </span>
                  {reassignTo === '__system__' ? <Check className="size-4 shrink-0 text-primary" /> : null}
                </Button>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="secondary" type="button" onClick={() => { setReassign(null); setReassignTo(''); void reload() }}>
                  {t('common.cancel')}
                </Button>
                <Button variant="primary" type="button" disabled={!reassignTo} onClick={() => void confirmReassign()}>
                  {t('settings.workflow.moveAndDelete')}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ToggleCard({
  label,
  help,
  checked,
  onCheckedChange,
}: {
  label: string
  help: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-neutral-200 px-3.5 py-3 dark:border-neutral-700">
      <div className="min-w-0 flex flex-wrap items-center gap-1.5">
        <p className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">{label}</p>
        <InfoTip text={help} />
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} aria-label={label} />
    </div>
  )
}

function StatusSelect({
  value,
  globals,
  onChange,
}: {
  value: OrderStatusApi
  globals: GlobalRow[]
  onChange: (status: OrderStatusApi) => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const selected = globals.find((global) => global.status === value)
  const rows = globals.filter(
    (global) =>
      t(statusLabelKey(global.status)).toLowerCase().includes(filter.trim().toLowerCase()) ||
      t(statusHintKey(global.status)).toLowerCase().includes(filter.trim().toLowerCase()),
  )
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="secondary"
          className="mt-1.5 w-full justify-start gap-2 text-start font-normal"
          aria-expanded={open}
        >
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: selected?.color ?? '#94a3b8' }} />
          <span className="min-w-0 flex-1 truncate">{selected ? t(statusLabelKey(selected.status)) : value}</span>
          <ChevronDown className="size-4 shrink-0 text-neutral-400" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] overflow-hidden p-0">
        <div className="relative border-b border-neutral-100 dark:border-neutral-800">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-neutral-400" />
          <input
            className="w-full bg-transparent py-2 pe-3 ps-8 text-[13px] outline-none"
            placeholder={t('settings.workflow.statusSearch')}
            value={filter}
            autoFocus
            onChange={(event) => setFilter(event.target.value)}
          />
        </div>
        <div className="max-h-64 overflow-y-auto py-1">
          {rows.map((global) => (
            <Button
              key={global.status}
              variant="ghost"
              className="flex h-auto w-full items-center justify-start gap-2 whitespace-normal rounded-none px-3 py-2 text-start font-normal active:scale-100"
              onClick={() => {
                onChange(global.status)
                setOpen(false)
                setFilter('')
              }}
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: global.color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{t(statusLabelKey(global.status))}</span>
                <span className="block truncate text-[12px] text-neutral-400">{t(statusHintKey(global.status))}</span>
              </span>
              {global.status === value ? <Check className="size-4 shrink-0 text-primary" /> : null}
            </Button>
          ))}
          {rows.length === 0 ? (
            <p className="px-3 py-3 text-[13px] text-neutral-500">{t('settings.workflow.noStatusMatch')}</p>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function GroupHeaderRow({ label, count, help }: { label: string; count: number; help?: string }) {
  return (
    <tr className="border-b border-surface-border bg-neutral-50 dark:bg-white/[0.03]">
      <th colSpan={6} scope="colgroup" className="px-3 py-1.5 text-start text-[11px] font-semibold uppercase tracking-wide text-neutral-500 dark:text-neutral-400">
        <span className="inline-flex items-center gap-1.5">
          {label}
          <span className="rounded-full bg-neutral-200/70 px-1.5 text-[10px] font-medium tabular-nums dark:bg-white/10">{count}</span>
          {help ? <InfoTip text={help} /> : null}
        </span>
      </th>
    </tr>
  )
}

function FlatStageRow({
  stage,
  dimmed = false,
  statusColor,
  showDefaultBadge,
  checked,
  onCheck,
  onOpen,
  onToggle,
}: {
  stage: WorkflowStage
  /** Stage of the other reservation mode: shown greyed. */
  dimmed?: boolean
  statusColor: string
  /** Badge « Défaut » seulement si le statut a 2+ étapes visibles (sinon c’est du bruit). */
  showDefaultBadge: boolean
  checked: boolean
  onCheck: (checked: boolean) => void
  onOpen: () => void
  onToggle: (enabled: boolean) => void
}) {
  const { t } = useI18n()
  const stageLabel = useStageLabel()
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: stage.id })
  return (
    <tr
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'cursor-pointer border-b border-neutral-100 transition-colors last:border-b-0 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-800/50',
        (!stage.enabled || dimmed) && 'opacity-50',
        checked && 'bg-neutral-50 dark:bg-neutral-800/50',
      )}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('button, input, a, label')) return
        onOpen()
      }}
    >
      <td className="px-2 py-2">
        <Button
          variant="ghost"
          size="icon-sm"
          className="cursor-grab text-neutral-300 hover:text-neutral-500 active:cursor-grabbing dark:text-neutral-600"
          aria-label={t('settings.workflow.drag')}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-4" />
        </Button>
      </td>
      <td className="px-2 py-2">
        <input
          type="checkbox"
          className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
          aria-label={t('settings.workflow.selectStage', { name: stageLabel(stage) })}
          checked={checked}
          onChange={(event) => onCheck(event.target.checked)}
        />
      </td>
      <td className="px-3 py-2">
        <span className="flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: stage.color }} aria-hidden />
          <span className="truncate text-[13px] font-medium">{stageLabel(stage)}</span>
          {stage.isDefault && showDefaultBadge ? (
            <span className="shrink-0 rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
              {t('settings.workflow.defaultBadge')}
            </span>
          ) : null}
        </span>
        {stage.description ? (
          <span className="mt-0.5 block max-w-[320px] truncate text-[12px] text-neutral-400">{stage.description}</span>
        ) : null}
      </td>
      <td className="px-3 py-2 text-neutral-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: statusColor }} />
          {t(statusLabelKey(stage.globalStatus))}
        </span>
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-right">
        {stage.teams.length === 0 ? (
          <span className="text-neutral-400 dark:text-neutral-500">{t('settings.workflow.allTeams')}</span>
        ) : (
          <span className="flex flex-wrap justify-end gap-1">
            {stage.teams.map((team) => (
              <span
                key={team.id}
                className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
              >
                {team.name}
              </span>
            ))}
          </span>
        )}
      </td>
      <td className="whitespace-nowrap px-3 py-2 text-right">
        <Switch
          size="sm"
          checked={stage.enabled}
          onCheckedChange={onToggle}
          aria-label={t('settings.workflow.showAsTab', { name: stageLabel(stage) })}
        />
      </td>
    </tr>
  )
}
