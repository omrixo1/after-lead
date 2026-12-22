import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'

import { Button } from '@afterlead/ui'
import { ModalBody, ModalFooter, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { OUTCOME_LABEL_KEYS, type CallOutcomeRule } from '@/lib/confirmation-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { useStageLabel, workflowStatusKey } from '@/lib/stage-label'
import { cn } from '@/lib/utils'
import {
  OUTCOME_COLOR_GROUPS,
  OUTCOME_GROUP_TONE_CLASS,
  OUTCOME_STYLE,
  OUTCOME_STYLE_PICKER_KEYS,
  isCallOutcomeEnabled,
  normalizeOutcomeKey,
  outcomeStyle,
} from '@/lib/call-outcome-groups'
import {
  defaultRuleFor,
  defaultStageForStatus,
  isCustomized,
  isFinalOutcome,
  isRetryOutcome,
  NO_CONTACT_RETRY_OUTCOMES,
  OUTCOME_GROUPS,
  outcomeSentence,
} from '@/pages/settings/outcome-rules-logic'
import { sx } from '@/pages/settings/settings-ui'
import type { WorkflowStage } from '@/lib/workflow-api'

function outcomeLabel(rule: CallOutcomeRule, t: (key: MessageKey) => string): string {
  const key = OUTCOME_LABEL_KEYS[rule.outcome]
  return key ? t(key) : rule.label.replace(/\s*\(.*\)$/, '')
}

/** Built-in outcomes keep a fixed style; unknown/custom ones pick from the palette. */
function isCustomOutcome(outcome: string): boolean {
  const key = normalizeOutcomeKey(outcome)
  return !(key in OUTCOME_STYLE) && key !== 'confirmed'
}

/**
 * Ligne résumé d’un résultat d’appel : phrase tronquée 1 ligne (desktop)
 * / 2 lignes max (étroit), toujours avec tooltip du texte complet.
 */
export function OutcomeSummaryRow({
  rule,
  customized,
  sentence,
  disabled,
  onEdit,
  onToggle,
}: {
  rule: CallOutcomeRule
  customized: boolean
  sentence: string
  disabled: boolean
  onEdit: () => void
  onToggle?: (enabled: boolean) => void
}) {
  const { t } = useI18n()
  const style = outcomeStyle(rule.outcome, rule)
  const Icon = rule.outcome === 'confirmed' ? CheckCircle2 : style.icon
  const enabled = isCallOutcomeEnabled(rule.outcome, [rule])
  const canToggle = Boolean(onToggle) && rule.outcome !== 'confirmed'
  return (
    <div
      className={cn(
        'flex min-h-14 items-center gap-3 border-b border-neutral-100 px-3 py-2 last:border-b-0 dark:border-white/[0.06]',
        !disabled && 'cursor-pointer transition-colors hover:bg-neutral-50 dark:hover:bg-white/[0.03]',
        !enabled && 'opacity-70',
      )}
      onClick={disabled ? undefined : onEdit}
    >
      <span className="flex min-w-0 shrink items-center gap-2 sm:max-w-[40%]">
        <span
          className={cn(
            'inline-flex size-[30px] shrink-0 items-center justify-center rounded-[8px]',
            rule.outcome === 'confirmed'
              ? 'bg-success-strong text-white'
              : cn(style.badgeClass, 'text-white'),
          )}
          aria-hidden
        >
          <Icon className="size-3.5" strokeWidth={2.2} />
        </span>
        <span className="truncate whitespace-nowrap text-label text-neutral-800 dark:text-neutral-100">
          {outcomeLabel(rule, t)}
        </span>
        {customized ? (
          <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-body-xs text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
            {t('settings.outcomes.customized')}
          </span>
        ) : null}
        {!enabled ? (
          <span className="shrink-0 rounded-full bg-neutral-100 px-1.5 py-0.5 text-body-xs text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
            {t('settings.outcomes.disabled')}
          </span>
        ) : null}
      </span>
      <TooltipProvider delayDuration={200}>
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              className={cn(
                'min-w-0 flex-1 break-words text-body-md text-neutral-500 dark:text-neutral-400',
                ['line-clamp-2', 'sm:line-clamp-1'],
              )}
            >
              {sentence}
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="max-w-sm text-body-sm">
            {sentence}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
      {canToggle ? (
        <span
          className="shrink-0"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Switch
            size="sm"
            checked={enabled}
            disabled={disabled}
            aria-label={t('settings.outcomes.enabledAria')}
            onCheckedChange={(next) => onToggle?.(next === true)}
          />
        </span>
      ) : null}
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="shrink-0"
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation()
          onEdit()
        }}
      >
        {t('settings.outcomes.edit')}
      </Button>
    </div>
  )
}

function StageOptions({ stages, includeId }: { stages: WorkflowStage[]; includeId?: string | null }) {
  const { t } = useI18n()
  const stageLabel = useStageLabel()
  const groups = new Map<string, { label: string; stages: WorkflowStage[] }>()
  for (const stage of stages) {
    if (!stage.enabled && stage.id !== includeId) continue
    const statusKey = workflowStatusKey(stage.globalStatus)
    const group = groups.get(stage.globalStatus) ?? { label: statusKey ? t(statusKey) : stage.globalLabel, stages: [] }
    group.stages.push(stage)
    groups.set(stage.globalStatus, group)
  }
  return (
    <>
      {[...groups.values()].map((group) => (
        <optgroup key={group.label} label={group.label}>
          {group.stages.map((stage) => (
            <option key={stage.id} value={stage.id}>
              {stageLabel(stage)}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  )
}

export function OutcomeRuleDrawer({
  rule,
  stages,
  statusLabels,
  defaults,
  canManage,
  onClose,
  onApply,
}: {
  rule: CallOutcomeRule
  stages: WorkflowStage[]
  statusLabels: Record<string, string>
  defaults: CallOutcomeRule[] | undefined
  canManage: boolean
  onClose: () => void
  onApply: (next: CallOutcomeRule) => void
}) {
  const { t } = useI18n()
  const stageLabel = useStageLabel()
  const [draft, setDraft] = useState<CallOutcomeRule>(() => {
    const base = { ...rule }
    if (isRetryOutcome(base.outcome) && !base.failureStageId && !base.failureStatus) {
      base.failureStatus =
        base.outcome === 'recall' || base.outcome === 'hesitant' ? 'CANCELLED' : 'UNREACHABLE'
    }
    return base
  })
  const [unit, setUnit] = useState<'min' | 'h'>(
    draft.delayMinutes >= 60 && draft.delayMinutes % 60 === 0 ? 'h' : 'min',
  )
  const isOther = draft.outcome === 'other'
  const retry = isRetryOutcome(draft.outcome) || (isOther && draft.retryable)
  const noContact = NO_CONTACT_RETRY_OUTCOMES.has(draft.outcome) || draft.countsAsNoContact
  const clientReport =
    draft.outcome === 'recall' ||
    draft.outcome === 'hesitant' ||
    draft.outcome === 'postpone' ||
    (isOther && draft.retryable)
  const failureMissing = retry && !draft.failureStageId && !draft.failureStatus && !noContact && !clientReport
  const otherMode: 'retry' | 'cancel' | 'pending' = !isOther
    ? 'retry'
    : draft.retryable
      ? 'retry'
      : draft.targetStatus === 'PENDING' || (!draft.targetStatus && !draft.targetStageId)
        ? 'pending'
        : 'cancel'
  const sentence = outcomeSentence(
    draft,
    stages,
    statusLabels,
    (key, vars) => t(key as 'settings.outcomes.title', vars),
    stageLabel,
  )
  const delayValue = unit === 'h' ? Math.round(draft.delayMinutes / 60) : draft.delayMinutes

  const stagePatch = (stageId: string) => {
    const stage = stages.find((s) => s.id === stageId)
    return stage
      ? { targetStageId: stage.id, targetStatus: stage.globalStatus }
      : { targetStageId: null, targetStatus: null }
  }
  const failurePatch = (stageId: string) => {
    const stage = stages.find((s) => s.id === stageId)
    return stage
      ? { failureStageId: stage.id, failureStatus: stage.globalStatus }
      : { failureStageId: null, failureStatus: null }
  }
  const effectiveTargetId =
    draft.targetStageId ?? defaultStageForStatus(stages, draft.targetStatus)?.id ?? ''
  const effectiveFailureId =
    draft.failureStageId ?? defaultStageForStatus(stages, draft.failureStatus)?.id ?? ''

  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose() }}>
      <SheetContent side="right" showCloseButton={false} className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        <ModalHeader title={outcomeLabel(rule, t)} onClose={onClose}>
          <p className="mt-2 rounded-lg bg-neutral-50 px-3 py-2 text-body-md text-neutral-700 dark:bg-neutral-800/60 dark:text-neutral-200">
            {sentence}
          </p>
        </ModalHeader>

        <ModalBody className="flex flex-col gap-4">
          {(() => {
            const style = outcomeStyle(draft.outcome, draft)
            const Icon = draft.outcome === 'confirmed' ? CheckCircle2 : style.icon
            const custom = isCustomOutcome(draft.outcome)
            const selectedKey = draft.styleKey
              ? normalizeOutcomeKey(draft.styleKey)
              : normalizeOutcomeKey(draft.outcome)
            return (
              <div className="grid gap-2">
                <span className="text-label-sm font-medium text-neutral-500">
                  {t('settings.outcomes.drawer.style')}
                </span>
                {custom ? (
                  <div className="grid grid-cols-8 gap-1.5">
                    {OUTCOME_STYLE_PICKER_KEYS.map((key) => {
                      const opt = OUTCOME_STYLE[key]!
                      const OptIcon = opt.icon
                      const active = selectedKey === key
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={!canManage}
                          title={key}
                          onClick={() => setDraft((d) => ({ ...d, styleKey: key }))}
                          className={cn(
                            'inline-flex size-8 items-center justify-center rounded-[8px] text-white transition-[filter,transform] duration-[120ms]',
                            'hover:brightness-[0.97] active:scale-[0.97]',
                            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                            'disabled:opacity-45',
                            opt.badgeClass,
                            active && 'ring-2 ring-offset-2 ring-neutral-900 dark:ring-white',
                          )}
                        >
                          <OptIcon className="size-3.5" strokeWidth={2.2} aria-hidden />
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <span
                    className={cn(
                      'inline-flex h-9 w-fit items-center gap-2 rounded-lg border px-2.5 text-body-sm font-medium',
                      draft.outcome === 'confirmed'
                        ? 'border-transparent bg-success-strong text-white'
                        : cn(style.bgClass, style.borderClass, style.textClass),
                    )}
                  >
                    <span
                      className={cn(
                        'grid size-5 shrink-0 place-items-center rounded-[6px] text-white',
                        draft.outcome === 'confirmed' ? 'bg-white/20' : style.badgeClass,
                      )}
                      aria-hidden
                    >
                      <Icon className="size-3" strokeWidth={2.2} />
                    </span>
                    {outcomeLabel(draft, t)}
                  </span>
                )}
              </div>
            )
          })()}
          {isOther ? (
            <label className="block">
              <span className="mb-1 block text-label-sm font-medium text-neutral-500">
                {t('settings.outcomes.drawer.otherMode')}
              </span>
              <select
                className={cn(sx.control, 'w-full')}
                disabled={!canManage}
                value={otherMode}
                onChange={(e) => {
                  const mode = e.target.value as 'retry' | 'cancel' | 'pending'
                  setDraft((d) => {
                    if (mode === 'retry') {
                      return {
                        ...d,
                        retryable: true,
                        targetStatus: 'POSTPONED',
                        targetStageId: null,
                        failureStatus: d.failureStatus ?? 'CANCELLED',
                        requiresReason: true,
                      }
                    }
                    if (mode === 'pending') {
                      return {
                        ...d,
                        retryable: false,
                        targetStatus: 'PENDING',
                        targetStageId: null,
                        failureStatus: null,
                        failureStageId: null,
                        requiresReason: true,
                      }
                    }
                    return {
                      ...d,
                      retryable: false,
                      targetStatus: 'CANCELLED',
                      targetStageId: null,
                      failureStatus: null,
                      failureStageId: null,
                      requiresReason: true,
                    }
                  })
                }}
              >
                <option value="retry">{t('settings.outcomes.drawer.otherMode.retry')}</option>
                <option value="cancel">{t('settings.outcomes.drawer.otherMode.cancel')}</option>
                <option value="pending">{t('settings.outcomes.drawer.otherMode.pending')}</option>
              </select>
            </label>
          ) : null}
          <label className="block">
            <span className="mb-1 block text-label-sm font-medium text-neutral-500">
              {t('settings.outcomes.drawer.targetStage')}
            </span>
            <select
              className={cn(sx.control, 'w-full')}
              disabled={!canManage || isOther}
              value={effectiveTargetId}
              onChange={(e) => setDraft((d) => ({ ...d, ...stagePatch(e.target.value) }))}
            >
              {!isFinalOutcome(draft.outcome) ? (
                <option value="">{t('settings.outcomes.drawer.currentStage')}</option>
              ) : null}
              <StageOptions stages={stages} includeId={draft.targetStageId} />
            </select>
          </label>

          {retry ? (
            <>
              <div className={cn('grid gap-3', noContact || clientReport ? 'grid-cols-1' : 'grid-cols-2')}>
                <label className="block">
                  <span className="mb-1 block text-label-sm font-medium text-neutral-500">
                    {noContact
                      ? t('settings.outcomes.drawer.minDelay')
                      : t('settings.outcomes.drawer.delay')}
                  </span>
                  <span className="flex">
                    <input
                      type="number"
                      min={0}
                      className={cn(sx.control, 'min-w-0 flex-1 rounded-r-none')}
                      disabled={!canManage}
                      value={delayValue}
                      onChange={(e) => {
                        const v = Math.max(0, Number(e.target.value) || 0)
                        setDraft((d) => ({ ...d, delayMinutes: unit === 'h' ? v * 60 : v }))
                      }}
                    />
                    <select
                      className={cn(sx.control, 'w-[72px] shrink-0 rounded-l-none border-l-0 px-2')}
                      disabled={!canManage}
                      value={unit}
                      aria-label={t('settings.outcomes.drawer.delay')}
                      onChange={(e) => setUnit(e.target.value === 'h' ? 'h' : 'min')}
                    >
                      <option value="min">{t('settings.outcomes.unit.min')}</option>
                      <option value="h">{t('settings.outcomes.unit.hour')}</option>
                    </select>
                  </span>
                  <span className="mt-1 block text-details text-neutral-500">
                    {t('settings.outcomes.drawer.delayHintPrefix')}{' '}
                    <Link
                      to="/app/settings/confirmation/horaires"
                      className="font-medium text-neutral-800 underline-offset-2 hover:underline dark:text-neutral-100"
                    >
                      {t('settings.confirmationGroup.tab.horaires')}
                    </Link>
                    .
                  </span>
                </label>
                {!noContact && !clientReport ? (
                  <label className="block">
                    <span className="mb-1 block text-label-sm font-medium text-neutral-500">
                      {t('settings.outcomes.drawer.maxAttempts')}
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      className={cn(sx.control, 'w-full')}
                      disabled={!canManage}
                      value={draft.maxAttempts}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          maxAttempts: Math.min(20, Math.max(1, Number(e.target.value) || 1)),
                        }))
                      }
                    />
                  </label>
                ) : (
                  <p className="text-body-sm text-neutral-500 dark:text-neutral-400">
                    {t('settings.outcomes.drawer.maxFromPlan')}
                  </p>
                )}
              </div>

              {!noContact && !clientReport ? (
                <label className="block">
                  <span className="mb-1 block text-label-sm font-medium text-neutral-500">
                    {t('settings.outcomes.drawer.then')}
                  </span>
                  <select
                    className={cn(sx.control, 'w-full')}
                    disabled={!canManage}
                    value={effectiveFailureId}
                    aria-invalid={failureMissing}
                    onChange={(e) => setDraft((d) => ({ ...d, ...failurePatch(e.target.value) }))}
                  >
                    {effectiveFailureId === '' ? (
                      <option value="">{t('settings.outcomes.drawer.failureRequired')}</option>
                    ) : null}
                    <StageOptions stages={stages} includeId={draft.failureStageId} />
                  </select>
                  {failureMissing ? (
                    <span className="mt-1 block text-body-sm text-red-600 dark:text-red-400">
                      {t('settings.outcomes.drawer.failureRequired')}
                    </span>
                  ) : null}
                </label>
              ) : null}

              <div className="flex items-center justify-between gap-3">
                <span className="text-body-md text-neutral-700 dark:text-neutral-200">
                  {t('settings.outcomes.drawer.countsAsNoContact')}
                </span>
                <Switch
                  size="sm"
                  checked={draft.countsAsNoContact}
                  disabled={!canManage || noContact}
                  onCheckedChange={(v) => setDraft((d) => ({ ...d, countsAsNoContact: v }))}
                />
              </div>
            </>
          ) : null}

          <div className="flex items-center justify-between gap-3">
            <span className="text-body-md text-neutral-700 dark:text-neutral-200">
              {t('settings.outcomes.drawer.requiresReason')}
            </span>
            <Switch
              size="sm"
              checked={draft.requiresReason}
              disabled={!canManage}
              onCheckedChange={(v) => setDraft((d) => ({ ...d, requiresReason: v }))}
            />
          </div>
        </ModalBody>

        <ModalFooter className="flex-row items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mr-auto"
            disabled={!canManage || !defaultRuleFor(draft.outcome, defaults)}
            onClick={() => {
              const def = defaultRuleFor(draft.outcome, defaults)
              if (def) {
                setDraft({ ...def })
                setUnit(def.delayMinutes >= 60 && def.delayMinutes % 60 === 0 ? 'h' : 'min')
              }
            }}
          >
            {t('settings.outcomes.resetDefault')}
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {t('settings.outcomes.drawer.cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={!canManage || failureMissing}
            onClick={() => {
              const next =
                isFinalOutcome(draft.outcome) && effectiveTargetId
                  ? { ...draft, ...stagePatch(effectiveTargetId) }
                  : draft
              onApply(next)
            }}
          >
            {t('settings.outcomes.drawer.save')}
          </Button>
        </ModalFooter>
      </SheetContent>
    </Sheet>
  )
}

export function OutcomesList({
  rules,
  defaults,
  stages,
  statusLabels,
  canManage,
  onResetAll,
  onEdit,
  onToggle,
}: {
  rules: CallOutcomeRule[]
  defaults: CallOutcomeRule[] | undefined
  stages: WorkflowStage[]
  statusLabels: Record<string, string>
  canManage: boolean
  onResetAll: () => void
  onEdit: (index: number) => void
  onToggle: (index: number, enabled: boolean) => void
}) {
  const { t } = useI18n()
  const stageLabel = useStageLabel()
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={!canManage || !defaults?.length}
          onClick={onResetAll}
        >
          {t('settings.outcomes.resetAll')}
        </Button>
      </div>
      {OUTCOME_COLOR_GROUPS.map((group) => {
        const tone = OUTCOME_GROUP_TONE_CLASS[group.tone]
        const rows = rules
          .map((rule, index) => ({ rule, index }))
          .filter(({ rule }) => group.outcomes.includes(rule.outcome))
        if (rows.length === 0) return null
        return (
          <div
            key={group.id}
            className="mb-3 overflow-hidden rounded-xl border border-neutral-200 shadow-card dark:border-neutral-700"
          >
            <p
              className={cn(
                'px-3 py-2 text-body-sm font-medium',
                tone.header,
              )}
            >
              {t(`settings.outcomes.group.${group.id}` as 'settings.outcomes.group.reached')}
            </p>
            <div className="bg-card">
              {rows.map(({ rule, index }) => (
                <OutcomeSummaryRow
                  key={rule.outcome}
                  rule={rule}
                  customized={isCustomized(rule, defaults)}
                  sentence={outcomeSentence(
                    rule,
                    stages,
                    statusLabels,
                    (key, vars) => t(key as 'settings.outcomes.title', vars),
                    stageLabel,
                  )}
                  disabled={!canManage}
                  onEdit={() => onEdit(index)}
                  onToggle={(enabled) => onToggle(index, enabled)}
                />
              ))}
            </div>
          </div>
        )
      })}
      {rules.some((rule) => !OUTCOME_GROUPS.some((g) => g.outcomes.includes(rule.outcome))) ? (
        <div className="mb-3 overflow-hidden rounded-xl border border-neutral-200 shadow-card dark:border-neutral-700">
          <p className={cn('px-3 py-2 text-body-sm font-medium', OUTCOME_GROUP_TONE_CLASS.info.header)}>
            {t('settings.outcomes.group.other')}
          </p>
          <div className="bg-card">
            {rules
              .map((rule, index) => ({ rule, index }))
              .filter(({ rule }) => !OUTCOME_GROUPS.some((g) => g.outcomes.includes(rule.outcome)))
              .map(({ rule, index }) => (
                <OutcomeSummaryRow
                  key={rule.outcome}
                  rule={rule}
                  customized={isCustomized(rule, defaults)}
                  sentence={outcomeSentence(
                    rule,
                    stages,
                    statusLabels,
                    (key, vars) => t(key as 'settings.outcomes.title', vars),
                    stageLabel,
                  )}
                  disabled={!canManage}
                  onEdit={() => onEdit(index)}
                  onToggle={(enabled) => onToggle(index, enabled)}
                />
              ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
