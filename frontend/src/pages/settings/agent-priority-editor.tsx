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
import { Loader2, RefreshCw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
  DEFAULT_AGENT_PRIORITY_SETTINGS,
  type AgentCriterionKey,
  type AgentPrioritySettings,
} from '@/lib/confirmation-api'
import { currentAppDateLocale } from '@/lib/date-format'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { SettingsField, SettingsToggleRow, sx } from '@/pages/settings/settings-ui'

const CRITERION_KEYS: AgentCriterionKey[] = [
  'delivery_rate',
  'confirmation_rate',
  'callbacks',
  'speed',
]

function normalizeCriteria(
  criteria: AgentPrioritySettings['criteria'] | undefined,
): AgentPrioritySettings['criteria'] {
  const byKey = new Map<AgentCriterionKey, boolean>()
  const order: AgentCriterionKey[] = []
  for (const item of criteria ?? []) {
    if (!CRITERION_KEYS.includes(item.key) || byKey.has(item.key)) continue
    byKey.set(item.key, item.enabled !== false)
    order.push(item.key)
  }
  for (const def of DEFAULT_AGENT_PRIORITY_SETTINGS.criteria) {
    if (!byKey.has(def.key)) {
      byKey.set(def.key, def.enabled)
      order.push(def.key)
    }
  }
  return order.map((key) => ({ key, enabled: byKey.get(key) ?? true }))
}

function SortableCriterionRow({
  itemKey,
  index,
  enabled,
  readOnly,
  onToggle,
}: {
  itemKey: AgentCriterionKey
  index: number
  enabled: boolean
  readOnly: boolean
  onToggle: (enabled: boolean) => void
}) {
  const { t } = useI18n()
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: itemKey,
    disabled: readOnly,
  })
  const style = { transform: CSS.Transform.toString(transform), transition }
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'rounded-xl border border-neutral-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-neutral-900',
        isDragging && 'z-10 shadow-md',
        !enabled && 'opacity-55',
      )}
    >
      <div className="flex items-start gap-2">
        <span
          className={cn(
            'mt-0.5 cursor-grab touch-none px-0.5 text-neutral-400 active:cursor-grabbing',
            readOnly && 'cursor-default opacity-40',
          )}
          aria-label={t('settings.orders.drag')}
          {...attributes}
          {...listeners}
        >
          ⋮⋮
        </span>
        <span className="mt-0.5 w-5 shrink-0 text-center text-[12px] font-semibold text-neutral-500">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[13px] font-medium text-neutral-900 dark:text-neutral-100">
                {t(`settings.agentPriority.crit.${itemKey}` as 'settings.agentPriority.crit.delivery_rate')}
              </p>
              <p className="mt-0.5 text-[12px] leading-5 text-neutral-500">
                {t(`settings.agentPriority.crit.${itemKey}.help` as 'settings.agentPriority.crit.delivery_rate.help')}
              </p>
            </div>
            <Switch
              checked={enabled}
              disabled={readOnly}
              onCheckedChange={onToggle}
              aria-label={t(`settings.agentPriority.crit.${itemKey}` as 'settings.agentPriority.crit.delivery_rate')}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

type Props = {
  value: AgentPrioritySettings
  onChange: (next: AgentPrioritySettings) => void
  stores: Array<{ id: string; name: string; status: string }>
  readOnly?: boolean
  onRecalculate?: () => void
  recalculating?: boolean
  lastComputedAt?: string | null
}

export function AgentPriorityEditor({
  value,
  onChange,
  stores,
  readOnly = false,
  onRecalculate,
  recalculating = false,
  lastComputedAt,
}: Props) {
  const { t } = useI18n()
  const criteria = normalizeCriteria(value.criteria)
  const connected = stores.filter((s) => s.status === 'CONNECTED')
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function patch(next: Partial<AgentPrioritySettings>) {
    onChange({ ...value, ...next, criteria })
  }

  function onDragEnd(event: DragEndEvent) {
    if (readOnly) return
    const { active, over } = event
    if (!over || active.id === over.id) return
    const oldIndex = criteria.findIndex((c) => c.key === active.id)
    const newIndex = criteria.findIndex((c) => c.key === over.id)
    if (oldIndex < 0 || newIndex < 0) return
    onChange({ ...value, criteria: arrayMove(criteria, oldIndex, newIndex) })
  }

  const numberInput = (props: {
    value: number
    min: number
    max: number
    disabled?: boolean
    onValue: (n: number) => void
    ariaLabel: string
  }) => (
    <input
      type="number"
      min={props.min}
      max={props.max}
      disabled={readOnly || props.disabled}
      value={props.value}
      aria-label={props.ariaLabel}
      onChange={(e) =>
        props.onValue(Math.min(props.max, Math.max(props.min, Number(e.target.value) || props.min)))
      }
      className={sx.control}
    />
  )

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 px-3 py-2.5 dark:border-white/10">
        <div>
          <p className="text-[13px] font-medium">{t('settings.agentPriority.enableLabel')}</p>
          <p className="mt-0.5 text-[12px] leading-5 text-neutral-500">
            {t('settings.agentPriority.enableHelp')}
          </p>
        </div>
        <Switch
          checked={value.enabled}
          disabled={readOnly}
          onCheckedChange={(enabled) => patch({ enabled })}
          aria-label={t('settings.agentPriority.enableLabel')}
        />
      </div>

      {!value.enabled ? (
        <p className="rounded-xl border border-dashed border-neutral-200 px-3 py-2.5 text-[12px] text-neutral-500 dark:border-white/10">
          {t('settings.agentPriority.enableOffNote')}
        </p>
      ) : (
        <>
          <div className="space-y-3">
            <p className="text-[13px] font-medium">{t('settings.agentPriority.scoreTitle')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <SettingsField label={t('settings.agentPriority.windowLabel')}>
                <select
                  className={sx.control}
                  disabled={readOnly}
                  value={value.windowDays}
                  onChange={(e) => patch({ windowDays: Number(e.target.value) === 7 ? 7 : 30 })}
                >
                  <option value={7}>{t('settings.agentPriority.window7')}</option>
                  <option value={30}>{t('settings.agentPriority.window30')}</option>
                </select>
              </SettingsField>
              <SettingsField label={t('settings.agentPriority.minHandledLabel')}>
                {numberInput({
                  value: value.minHandled,
                  min: 1,
                  max: 500,
                  onValue: (minHandled) => patch({ minHandled }),
                  ariaLabel: t('settings.agentPriority.minHandledLabel'),
                })}
              </SettingsField>
            </div>
            <p className="text-[12px] leading-5 text-neutral-500">
              {t('settings.agentPriority.minHandledHelp', { count: value.minHandled })}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              {onRecalculate ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={readOnly || recalculating}
                  onClick={onRecalculate}
                >
                  {recalculating ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="size-3.5" />
                  )}
                  {recalculating
                    ? t('settings.agentPriority.recalculating')
                    : t('settings.agentPriority.recalc')}
                </Button>
              ) : null}
              <span className="text-[12px] text-neutral-500">
                {lastComputedAt
                  ? t('settings.agentPriority.lastComputed', {
                      date: new Date(lastComputedAt).toLocaleString(currentAppDateLocale()),
                    })
                  : t('settings.agentPriority.neverComputed')}
              </span>
            </div>
          </div>

          <div className="space-y-2 border-t border-neutral-100 pt-4 dark:border-white/[0.06]">
            <p className="text-[13px] font-medium">{t('settings.agentPriority.criteriaTitle')}</p>
            <p className="text-[12px] leading-5 text-neutral-500">
              {t('settings.agentPriority.criteriaHelp')}
            </p>
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext
                items={criteria.map((c) => c.key)}
                strategy={verticalListSortingStrategy}
              >
                <ul className="space-y-2">
                  {criteria.map((item, index) => (
                    <li key={item.key}>
                      <SortableCriterionRow
                        itemKey={item.key}
                        index={index}
                        enabled={item.enabled}
                        readOnly={readOnly}
                        onToggle={(enabled) =>
                          onChange({
                            ...value,
                            criteria: criteria.map((c) =>
                              c.key === item.key ? { ...c, enabled } : c,
                            ),
                          })
                        }
                      />
                    </li>
                  ))}
                </ul>
              </SortableContext>
            </DndContext>
          </div>

          <div className="space-y-3 border-t border-neutral-100 pt-4 dark:border-white/[0.06]">
            <p className="text-[13px] font-medium">{t('settings.agentPriority.rulesTitle')}</p>
            <SettingsToggleRow
              label={t('settings.agentPriority.highValue')}
              help={t('settings.agentPriority.highValueHelp')}
              checked={value.highValueEnabled}
              disabled={readOnly}
              onCheckedChange={(highValueEnabled) => patch({ highValueEnabled })}
            />
            {value.highValueEnabled ? (
              <SettingsField label={t('settings.agentPriority.highValueThreshold')}>
                {numberInput({
                  value: value.highValueMinTnd,
                  min: 0,
                  max: 100000,
                  onValue: (highValueMinTnd) => patch({ highValueMinTnd }),
                  ariaLabel: t('settings.agentPriority.highValueThreshold'),
                })}
              </SettingsField>
            ) : null}
            <SettingsToggleRow
              label={t('settings.agentPriority.fresh')}
              help={t('settings.agentPriority.freshHelp')}
              checked={value.freshEnabled}
              disabled={readOnly}
              onCheckedChange={(freshEnabled) => patch({ freshEnabled })}
            />
            {value.freshEnabled ? (
              <SettingsField label={t('settings.agentPriority.freshMinutes')}>
                {numberInput({
                  value: value.freshMinutes,
                  min: 1,
                  max: 1440,
                  onValue: (freshMinutes) => patch({ freshMinutes }),
                  ariaLabel: t('settings.agentPriority.freshMinutes'),
                })}
              </SettingsField>
            ) : null}
            <SettingsToggleRow
              label={t('settings.agentPriority.channels')}
              help={t('settings.agentPriority.channelsHelp')}
              checked={value.channelsEnabled}
              disabled={readOnly}
              onCheckedChange={(channelsEnabled) => patch({ channelsEnabled })}
            />
            {value.channelsEnabled ? (
              connected.length > 0 ? (
                <div className="space-y-1.5">
                  {connected.map((store) => {
                    const checked = value.channelIds.includes(store.id)
                    return (
                      <label
                        key={store.id}
                        className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-neutral-200 px-3 py-2.5 dark:border-neutral-700"
                      >
                        <input
                          type="checkbox"
                          className="size-3.5 accent-neutral-900 dark:accent-neutral-100"
                          checked={checked}
                          disabled={readOnly}
                          onChange={(e) =>
                            patch({
                              channelIds: e.target.checked
                                ? [...value.channelIds, store.id]
                                : value.channelIds.filter((id) => id !== store.id),
                            })
                          }
                        />
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                          {store.name}
                        </span>
                      </label>
                    )
                  })}
                </div>
              ) : (
                <p className="text-[12px] text-neutral-500">
                  {t('settings.agentPriority.channelsNone')}
                </p>
              )
            ) : null}
          </div>

          <div className="grid gap-3 border-t border-neutral-100 pt-4 sm:grid-cols-2 dark:border-white/[0.06]">
            <SettingsField label={t('settings.agentPriority.fallbackLabel')}>
              {numberInput({
                value: value.fallbackSeconds,
                min: 5,
                max: 600,
                onValue: (fallbackSeconds) => patch({ fallbackSeconds }),
                ariaLabel: t('settings.agentPriority.fallbackLabel'),
              })}
            </SettingsField>
            <SettingsField label={t('settings.agentPriority.fairnessLabel')}>
              {numberInput({
                value: value.fairnessMinSharePct,
                min: 0,
                max: 50,
                onValue: (fairnessMinSharePct) => patch({ fairnessMinSharePct }),
                ariaLabel: t('settings.agentPriority.fairnessLabel'),
              })}
            </SettingsField>
            <p className="text-[12px] leading-5 text-neutral-500 sm:col-span-2">
              {t('settings.agentPriority.fallbackHelp')}
            </p>
            <p className="text-[12px] leading-5 text-neutral-500 sm:col-span-2">
              {t('settings.agentPriority.fairnessHelp')}
            </p>
          </div>
        </>
      )}
    </div>
  )
}
