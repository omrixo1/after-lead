import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  type DragEndEvent,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/auth/auth-context'
import { ActionFooter } from '@/components/ui/action-footer'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@afterlead/ui'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import {
  fetchConfirmationSettings,
  patchConfirmationSettings,
  type PriorityCriterionKey,
  type PriorityOrderItem,
  type TenantConfirmationSettings,
} from '@/lib/confirmation-api'
import { fetchOrderSources } from '@/lib/orders-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'

export const DEFAULT_PRIORITY_ORDER: PriorityOrderItem[] = [
  { key: 'callbacks', enabled: true, params: { lateCapHours: 2 } },
  { key: 'new_orders', enabled: true },
  { key: 'sla_waiting', enabled: true, params: { slaHours: 24 } },
  { key: 'retries', enabled: true },
  { key: 'amount', enabled: true },
  { key: 'store', enabled: true },
]

const CRITERION_META: Record<
  PriorityCriterionKey,
  { label: MessageKey; help: MessageKey | null }
> = {
  callbacks: { label: 'callPriority.callbacks.label', help: 'callPriority.callbacks.help' },
  new_orders: { label: 'callPriority.newOrders.label', help: 'callPriority.newOrders.help' },
  sla_waiting: { label: 'callPriority.slaWaiting.label', help: null },
  retries: { label: 'callPriority.retries.label', help: 'callPriority.retries.help' },
  amount: { label: 'callPriority.amount.label', help: 'callPriority.amount.help' },
  store: { label: 'callPriority.store.label', help: 'callPriority.store.help' },
}

function normalizeOrder(raw: PriorityOrderItem[] | undefined | null): PriorityOrderItem[] {
  const byKey = new Map<PriorityCriterionKey, PriorityOrderItem>()
  for (const item of raw ?? []) {
    if (!item?.key || !(item.key in CRITERION_META)) continue
    byKey.set(item.key, {
      key: item.key,
      enabled: item.enabled !== false,
      params: { ...item.params },
    })
  }
  const ordered: PriorityOrderItem[] = []
  const seen = new Set<PriorityCriterionKey>()
  for (const item of raw ?? []) {
    if (!item?.key || seen.has(item.key) || !byKey.has(item.key)) continue
    const def = DEFAULT_PRIORITY_ORDER.find((d) => d.key === item.key)
    ordered.push({
      ...byKey.get(item.key)!,
      params: { ...def?.params, ...byKey.get(item.key)!.params },
    })
    seen.add(item.key)
  }
  for (const def of DEFAULT_PRIORITY_ORDER) {
    if (seen.has(def.key)) continue
    ordered.push(byKey.get(def.key) ?? { ...def, params: { ...def.params } })
  }
  return ordered
}

type EditorProps = {
  settings: TenantConfirmationSettings
  onChange: (next: TenantConfirmationSettings) => void
  stores: Array<{ id: string; name: string; status: string }>
  readOnly?: boolean
  /** Compact for settings page embed */
  embedded?: boolean
}

function SortableRow({
  item,
  index,
  readOnly,
  stores,
  preferredStoreId,
  onToggle,
  onParams,
  onStore,
}: {
  item: PriorityOrderItem
  index: number
  readOnly: boolean
  stores: Array<{ id: string; name: string }>
  preferredStoreId: string
  onToggle: (enabled: boolean) => void
  onParams: (params: PriorityOrderItem['params']) => void
  onStore: (storeId: string) => void
}) {
  const { t } = useI18n()
  const meta = CRITERION_META[item.key]
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.key,
    disabled: readOnly,
  })
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }
  const lateCap = item.params?.lateCapHours ?? 2
  const slaHours = item.params?.slaHours ?? 24

  if (item.key === 'store' && stores.length < 2) return null

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'rounded-xl border border-surface-border bg-surface-2 shadow-card px-3 py-2.5',
        isDragging && ['z-10', 'shadow-md'],
        !item.enabled && 'opacity-55',
      )}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          className={cn(
            'mt-0.5 cursor-grab touch-none px-0.5 text-neutral-400 active:cursor-grabbing',
            readOnly && 'cursor-default opacity-40',
          )}
          aria-label={t('callPriority.reorder')}
          disabled={readOnly}
          {...attributes}
          {...listeners}
        >
          ⋮⋮
        </button>
        <span className="mt-0.5 w-5 shrink-0 text-center text-[12px] font-semibold text-neutral-500">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100">
                {t(meta.label)}
              </p>
              {item.key === 'sla_waiting' ? (
                <p className="mt-0.5 text-[12px] text-neutral-500">
                  {t('callPriority.sla.before')}{' '}
                  <input
                    type="number"
                    min={1}
                    max={168}
                    disabled={readOnly || !item.enabled}
                    value={slaHours}
                    onChange={(e) =>
                      onParams({
                        ...item.params,
                        slaHours: Math.max(1, Number(e.target.value) || 24),
                      })
                    }
                    className="mx-0.5 inline-block h-7 w-14 rounded-md border border-neutral-300 bg-white px-1.5 text-center text-[12px] outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-900/15 disabled:opacity-50 dark:border-neutral-500 dark:bg-neutral-950"
                  />{' '}
                  {t('callPriority.hours')}
                </p>
              ) : (
                <p className="mt-0.5 text-[12px] text-neutral-500">{meta.help ? t(meta.help) : ''}</p>
              )}
            </div>
            <Switch
              checked={item.enabled}
              disabled={readOnly}
              onCheckedChange={onToggle}
              aria-label={t(meta.label)}
            />
          </div>
          {item.key === 'callbacks' ? (
            <p className="mt-1.5 text-[12px] text-neutral-500">
              {t('callPriority.callbacks.before')}{' '}
              <input
                type="number"
                min={0}
                max={72}
                step={0.5}
                disabled={readOnly || !item.enabled}
                value={lateCap}
                onChange={(e) =>
                  onParams({
                    ...item.params,
                    lateCapHours: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="mx-0.5 inline-block h-7 w-14 rounded-md border border-neutral-300 bg-white px-1.5 text-center text-[12px] outline-none focus:border-neutral-500 focus:ring-2 focus:ring-neutral-900/15 disabled:opacity-50 dark:border-neutral-500 dark:bg-neutral-950"
              />{' '}
              {t('callPriority.callbacks.after')}
            </p>
          ) : null}
          {item.key === 'store' && stores.length >= 2 ? (
            <select
              disabled={readOnly || !item.enabled}
              value={preferredStoreId}
              onChange={(e) => onStore(e.target.value)}
              className="mt-1.5 h-8 w-full max-w-xs rounded-md border border-neutral-200 px-2 text-[12px] disabled:opacity-50 dark:border-white/10 dark:bg-[#242424]"
            >
              <option value="">{t('callPriority.chooseStore')}</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** Éditeur partagé (file Confirmation + Réglages). */
export function CallOrderPriorityEditor({
  settings,
  onChange,
  stores,
  readOnly = false,
  embedded = false,
}: EditorProps) {
  const { t } = useI18n()
  const order = useMemo(
    () => normalizeOrder(settings.priorityOrder),
    [settings.priorityOrder],
  )
  const connected = stores.filter((s) => s.status === 'CONNECTED')
  const preferredStoreId =
    Object.entries(settings.storePriority ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function setOrder(next: PriorityOrderItem[]) {
    const sla = next.find((i) => i.key === 'sla_waiting')?.params?.slaHours
    const late = next.find((i) => i.key === 'callbacks')?.params?.lateCapHours
    onChange({
      ...settings,
      priorityOrder: next,
      slaHours: Math.max(1, Math.round(Number(sla ?? settings.slaHours) || 24)),
      callbackLatenessCapHours: Math.max(
        0,
        Number(late ?? settings.callbackLatenessCapHours) || 0,
      ),
    })
  }

  const prioritizeOn = settings.prioritizeEnabled !== false
  const criteriaLocked = readOnly || !prioritizeOn

  function onDragEnd(event: DragEndEvent) {
    if (criteriaLocked) return
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = order.findIndex((i) => i.key === active.id)
    const newIndex = order.findIndex((i) => i.key === over.id)
    if (oldIndex < 0 || newIndex < 0) return
    setOrder(arrayMove(order, oldIndex, newIndex))
  }
  const visibleKeys = order
    .filter((i) => !(i.key === 'store' && connected.length < 2))
    .map((i) => i.key)

  return (
    <div className={cn('space-y-4', embedded && 'space-y-3')}>
      <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 px-3 py-2.5 dark:border-white/10">
        <div>
          <p className="text-[13px] font-medium">{t('callPriority.smart.title')}</p>
          {prioritizeOn ? (
            <p className="mt-0.5 text-[12px] text-neutral-500">
              {t('callPriority.smart.on')}
            </p>
          ) : (
            <p className="mt-0.5 text-[12px] text-neutral-500">
              {t('callPriority.smart.off')}
            </p>
          )}
        </div>
        <Switch
          checked={prioritizeOn}
          disabled={readOnly}
          onCheckedChange={(v) => onChange({ ...settings, prioritizeEnabled: v })}
        />
      </div>

      {!prioritizeOn ? (
        <p className="rounded-xl border border-dashed border-neutral-200 px-3 py-2.5 text-[12px] text-neutral-500 dark:border-white/10">
          {t('callPriority.smart.enableHint')}
        </p>
      ) : (
      <div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={visibleKeys} strategy={verticalListSortingStrategy}>
            <ul className="space-y-2">
              {order.map((item, index) => {
                if (item.key === 'store' && connected.length < 2) return null
                const visualIndex = order
                  .filter((i) => !(i.key === 'store' && connected.length < 2))
                  .findIndex((i) => i.key === item.key)
                return (
                  <li key={item.key}>
                    <SortableRow
                      item={item}
                      index={visualIndex >= 0 ? visualIndex : index}
                      readOnly={criteriaLocked}
                      stores={connected}
                      preferredStoreId={preferredStoreId}
                      onToggle={(enabled) =>
                        setOrder(order.map((i) => (i.key === item.key ? { ...i, enabled } : i)))
                      }
                      onParams={(params) =>
                        setOrder(order.map((i) => (i.key === item.key ? { ...i, params } : i)))
                      }
                      onStore={(storeId) => {
                        const storePriority: Record<string, number> = {}
                        for (const s of connected) {
                          storePriority[s.id] = s.id === storeId ? 100 : 0
                        }
                        onChange({ ...settings, storePriority, priorityOrder: order })
                      }}
                    />
                  </li>
                )
              })}
            </ul>
          </SortableContext>
        </DndContext>
      </div>
      )}
    </div>
  )
}

type DialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  token: string
  readOnly?: boolean
  onSaved?: (settings: TenantConfirmationSettings) => void
}

/**
 * Ordre des appels — Supervision et Réglages → Confirmation.
 */
export function PriorityCriteriaDialog({
  open,
  onOpenChange,
  token,
  readOnly = false,
  onSaved,
}: DialogProps) {
  const { user } = useAuth()
  const { t } = useI18n()
  const [settings, setSettings] = useState<TenantConfirmationSettings | null>(null)
  const [stores, setStores] = useState<Array<{ id: string; name: string; status: string }>>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !token) return
    let cancelled = false
    setLoading(true)
    setError(null)
    Promise.all([fetchConfirmationSettings(token), fetchOrderSources(token)])
      .then(([s, sources]) => {
        if (cancelled) return
        setSettings({
          ...s,
          priorityOrder: normalizeOrder(s.priorityOrder),
        })
        setStores(sources.connections ?? [])
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, token])

  async function save() {
    if (!token || !settings || readOnly) return
    setSaving(true)
    setError(null)
    try {
      const next = await patchConfirmationSettings(token, {
        prioritizeEnabled: settings.prioritizeEnabled,
        slaHours: settings.slaHours,
        callbackLatenessCapHours: settings.callbackLatenessCapHours,
        storePriority: settings.storePriority,
        priorityOrder: settings.priorityOrder,
      })
      setSettings({ ...next, priorityOrder: normalizeOrder(next.priorityOrder) })
      onSaved?.(next)
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('callPriority.error'))
    } finally {
      setSaving(false)
    }
  }

  function resetRecommended() {
    if (!settings || readOnly) return
    const recommended = DEFAULT_PRIORITY_ORDER.map((i) => ({ ...i, params: { ...i.params } }))
    setSettings({
      ...settings,
      prioritizeEnabled: true,
      priorityOrder: recommended,
      slaHours: 24,
      callbackLatenessCapHours: 2,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-md gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <DialogHeader className="border-b border-neutral-100 px-5 py-4 dark:border-white/[0.06]">
          <DialogTitle className="text-[16px]">{t('callPriority.dialog.title')}</DialogTitle>
          <DialogDescription className="text-[12px]">
            {readOnly
              ? t('callPriority.dialog.managed')
              : t('callPriority.dialog.desc')}
          </DialogDescription>
        </DialogHeader>

        <div className="px-5 py-4">
          {loading || !settings ? (
            <div className="space-y-2" aria-busy aria-label={t('callPriority.loading')}>
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-11 w-full rounded-lg" />
              ))}
            </div>
          ) : (
            <>
              <CallOrderPriorityEditor
                settings={settings}
                onChange={setSettings}
                stores={stores}
                readOnly={readOnly}
              />
              {error ? <p className="mt-3 text-[12px] text-red-600">{error}</p> : null}
              {readOnly && user?.membershipRole === 'AGENT' ? (
                <p className="mt-3 text-[11px] text-neutral-500">{t('callPriority.dialog.managed')}</p>
              ) : null}
            </>
          )}
        </div>

        {readOnly ? (
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              {t('callPriority.close')}
            </Button>
          </DialogFooter>
        ) : (
          <ActionFooter
            primary={{
              id: 'save',
              label: saving ? t('common.saving') : t('common.save'),
              disabled: saving || loading || !settings,
              onSelect: () => void save(),
            }}
            secondary={{
              id: 'cancel',
              label: t('common.cancel'),
              onSelect: () => onOpenChange(false),
            }}
            more={[
              {
                id: 'reset',
                label: t('callPriority.reset'),
                onSelect: resetRecommended,
              },
            ]}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
