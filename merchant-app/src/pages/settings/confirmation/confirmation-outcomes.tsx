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
 defaultRuleFor,
 defaultStageForStatus,
 isCustomized,
 isFinalOutcome,
 isRetryOutcome,
 OUTCOME_GROUPS,
 outcomeSentence,
} from '@/pages/settings/outcome-rules-logic'
import { sx } from '@/pages/settings/settings-ui'
import type { WorkflowStage } from '@/lib/workflow-api'

const OUTCOME_ICONS: Record<string, { icon: ComponentType<{ className?: string }>; className: string }> = {
 confirmed: { icon: CheckCircle2, className: 'text-tone-success-fg' },
 cancelled: { icon: XCircle, className: 'text-tone-critical-fg' },
 recall: { icon: PhoneCall, className: 'text-tone-info-fg' },
 hesitant: { icon: HelpCircle, className: 'text-tone-warning-fg' },
 price_refuse: { icon: Tag, className: 'text-tone-warning-fg' },
 delivery_refuse: { icon: XCircle, className: 'text-tone-warning-fg' },
 busy: { icon: Phone, className: 'text-tone-caution-fg' },
 no_answer: { icon: PhoneMissed, className: 'text-tone-caution-fg' },
 phone_off: { icon: PhoneOff, className: 'text-tone-caution-fg' },
 rejected: { icon: PhoneOff, className: 'text-tone-caution-fg' },
 fake_number: { icon: Ban, className: 'text-ink-disabled' },
 duplicate: { icon: Copy, className: 'text-ink-disabled' },
 out_of_zone: { icon: MapPinOff, className: 'text-ink-disabled' },
 do_not_call: { icon: Ban, className: 'text-ink-disabled' },
 product_unavailable: { icon: PackageX, className: 'text-ink-disabled' },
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
 const meta = OUTCOME_ICONS[rule.outcome] ?? { icon: Phone, className: 'text-ink-disabled' }
 const Icon = meta.icon
 return (
 <div
 className={cn(
 'flex min-h-14 items-center gap-3 border-b border-subtle px-3 py-2 last:border-b-0 border-default/[0.06]',
 !disabled && 'cursor-pointer transition-colors hover:bg-surface-hover hover:bg-surface/[0.03]',
 )}
 onClick={disabled ? undefined : onEdit}
 >
 <span className="flex min-w-0 shrink items-center gap-2 sm:max-w-[40%]">
 <Icon className={cn('size-4 shrink-0', meta.className)} />
 <span className="truncate whitespace-nowrap text-label text-ink text-ink-disabled">
 {outcomeLabel(rule, t)}
 </span>
 {customized ? (
 <span className="shrink-0 rounded-full bg-tone-warning px-1.5 py-0.5 text-body-xs text-tone-warning-fg bg-tone-warning/15 text-tone-warning">
 {t('settings.outcomes.customized')}
 </span>
 ) : null}
 </span>
 <TooltipProvider delayDuration={200}>
 <Tooltip>
 <TooltipTrigger asChild>
 <span
 className={cn(
 'min-w-0 flex-1 break-words text-body-md text-ink-secondary text-ink-disabled',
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
 const retry = isRetryOutcome(draft.outcome)
 const failureMissing = retry && !draft.failureStageId && !draft.failureStatus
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
 <p className="mt-2 rounded-lg bg-surface-secondary px-3 py-2 text-body-md text-ink bg-surface-0/60 text-ink-disabled">
 {sentence}
 </p>
 </ModalHeader>

 <ModalBody className="flex flex-col gap-4">
 <label className="block">
 <span className="mb-1 block text-label-sm font-medium text-ink-secondary">
 {t('settings.outcomes.drawer.targetStage')}
 </span>
 <select
 className={cn(sx.control, 'w-full')}
 disabled={!canManage}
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
 <div className="grid grid-cols-2 gap-3">
 <label className="block">
 <span className="mb-1 block text-label-sm font-medium text-ink-secondary">
 {t('settings.outcomes.drawer.delay')}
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
 <span className="mt-1 block text-details text-ink-secondary">
 {t('settings.outcomes.drawer.delayHintPrefix')}{' '}
 <Link
 to="/app/settings/confirmation/horaires"
 className="font-medium text-ink underline-offset-2 hover:underline text-ink-disabled"
 >
 {t('settings.confirmationGroup.tab.horaires')}
 </Link>
 .
 </span>
 </label>
 <label className="block">
 <span className="mb-1 block text-label-sm font-medium text-ink-secondary">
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
 </div>

 <label className="block">
 <span className="mb-1 block text-label-sm font-medium text-ink-secondary">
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
 <span className="mt-1 block text-body-sm text-tone-critical-fg text-tone-critical-fg">
 {t('settings.outcomes.drawer.failureRequired')}
 </span>
 ) : null}
 </label>

 <div className="flex items-center justify-between gap-3">
 <span className="text-body-md text-ink text-ink-disabled">
 {t('settings.outcomes.drawer.countsAsNoContact')}
 </span>
 <Switch
 size="sm"
 checked={draft.countsAsNoContact}
 disabled={!canManage}
 onCheckedChange={(v) => setDraft((d) => ({ ...d, countsAsNoContact: v }))}
 />
 </div>
 </>
 ) : null}

 <div className="flex items-center justify-between gap-3">
 <span className="text-body-md text-ink text-ink-disabled">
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
 {OUTCOME_GROUPS.map((group) => {
 const rows = rules
 .map((rule, index) => ({ rule, index }))
 .filter(({ rule }) => group.outcomes.includes(rule.outcome))
 if (rows.length === 0) return null
 return (
 <div key={group.id} className="mb-2">
 <p className="px-1 pb-1 pt-3 text-body-xs uppercase tracking-wide text-ink-disabled first:pt-1">
 {t(`settings.outcomes.group.${group.id}` as 'settings.outcomes.group.contact')}
 </p>
 <div className="overflow-hidden rounded-lg border border-default border-default">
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
 <div className="mb-2">
 <p className="px-1 pb-1 pt-3 text-body-xs uppercase tracking-wide text-ink-disabled">
 {t('settings.outcomes.group.other')}
 </p>
 <div className="overflow-hidden rounded-lg border border-default border-default">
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
