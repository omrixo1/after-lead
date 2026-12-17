import { useState, type ComponentType } from 'react'
import { Link } from 'react-router-dom'
import {
  Ban,
  CheckCircle2,
  Copy,
  HelpCircle,
  MapPinOff,
  PackageX,
  Phone,
  PhoneCall,
  PhoneMissed,
  PhoneOff,
  Tag,
  XCircle,
} from 'lucide-react'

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

const OUTCOME_ICONS: Record<string, { icon: ComponentType<{ className?: string }>; className: string }> = {
  confirmed: { icon: CheckCircle2, className: 'text-emerald-500' },
  cancelled: { icon: XCircle, className: 'text-red-500' },
  recall: { icon: PhoneCall, className: 'text-sky-500' },
  hesitant: { icon: HelpCircle, className: 'text-amber-500' },
  price_refuse: { icon: Tag, className: 'text-orange-500' },
  delivery_refuse: { icon: XCircle, className: 'text-orange-500' },
  busy: { icon: Phone, className: 'text-violet-500' },
  no_answer: { icon: PhoneMissed, className: 'text-violet-500' },
  phone_off: { icon: PhoneOff, className: 'text-violet-500' },
  rejected: { icon: PhoneOff, className: 'text-violet-400' },
  fake_number: { icon: Ban, className: 'text-critical-strong' },
  duplicate: { icon: Copy, className: 'text-critical-strong' },
  out_of_zone: { icon: MapPinOff, className: 'text-emerald-600' },
  do_not_call: { icon: Ban, className: 'text-critical-strong' },
  product_unavailable: { icon: PackageX, className: 'text-emerald-600' },
  disqualified: { icon: Ban, className: 'text-critical-strong' },
  other: { icon: HelpCircle, className: 'text-sky-600' },
}

function outcomeLabel(rule: CallOutcomeRule, t: (key: MessageKey) => string): string {
  const key = OUTCOME_LABEL_KEYS[rule.outcome]
  return key ? t(key) : rule.label.replace(/\s*\(.*\)$/, '')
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
}: {
  rule: CallOutcomeRule
  customized: boolean
  sentence: string
  disabled: boolean
  onEdit: () => void
}) {
  const { t } = useI18n()
  const meta = OUTCOME_ICONS[rule.outcome] ?? { icon: Phone, className: 'text-neutral-400' }
  const Icon = meta.icon
  return (
    <div
      className={cn(
        'flex min-h-14 items-center gap-3 border-b border-neutral-100 px-3 py-2 last:border-b-0 dark:border-white/[0.06]',
        !disabled && 'cursor-pointer transition-colors hover:bg-neutral-50 dark:hover:bg-white/[0.03]',
      )}
      onClick={disabled ? undefined : onEdit}
    >
      <span className="flex min-w-0 shrink items-center gap-2 sm:max-w-[40%]">
        <Icon className={cn('size-4 shrink-0', meta.className)} />
        <span className="truncate whitespace-nowrap text-label text-neutral-800 dark:text-neutral-100">
          {outcomeLabel(rule, t)}
        </span>
        {customized ? (
          <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-body-xs text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
            {t('settings.outcomes.customized')}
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
}: {
  rules: CallOutcomeRule[]
  defaults: CallOutcomeRule[] | undefined
  stages: WorkflowStage[]
  statusLabels: Record<string, string>
  canManage: boolean
  onResetAll: () => void
  onEdit: (index: number) => void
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
                />
              ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
