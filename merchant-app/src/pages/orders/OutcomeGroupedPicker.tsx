/* i18n: all user-visible strings via t() */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Spinner } from '@afterlead/ui'

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  OUTCOME_COLOR_GROUPS,
  isCallOutcomeEnabled,
  outcomeEffectTone,
  outcomeStyle,
  type OutcomeEffectId,
} from '@/lib/call-outcome-groups'
import {
  confirmationOutcomeLabel,
  type CallOutcome,
  type CallOutcomeRule,
} from '@/lib/confirmation-api'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { formatDelay } from '@/pages/settings/outcome-rules-logic'

const DISQUALIFIED_REASONS = [
  'not_serious',
  'minor',
  'test_order',
  'existing_customer',
  'other',
] as const

/** Outcomes shown in the grouped picker (Confirmée stays on the primary CTA). */
const PICKER_SKIP = new Set(['confirmed', 'wrong_number', 'postpone', 'test_order'])

export type OutcomePickOpts = {
  reason?: string
  recallPreset?: string
  callbackAt?: string
}

type PanelKind = 'none' | 'cancelled' | 'disqualified' | 'other'

/** Default retry delays (minutes) when settings have not loaded yet. */
const DEFAULT_RETRY_MINUTES: Record<string, number> = {
  no_answer: 60,
  busy: 30,
  phone_off: 180,
  rejected: 60,
  recall: 60,
  hesitant: 120,
  other: 60,
}

/** Delay / effect shown on hover, focus, and in the save toast — never on the tile. */
export function outcomeEffectHint(
  rule: CallOutcomeRule | undefined,
  outcome: string,
  effect: OutcomeEffectId,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
): string {
  if (outcome === 'disqualified' || outcome === 'cancelled') {
    return t('confirmationQueue.hint.tooltip.reason')
  }
  if (outcome === 'other') return t('confirmationQueue.hint.tooltip.note')
  const delayMinutes = rule?.delayMinutes ?? DEFAULT_RETRY_MINUTES[outcome]
  const delay =
    delayMinutes != null
      ? formatDelay(delayMinutes, (k, v) => t(k as MessageKey, v))
      : ''
  if (outcome === 'recall' && delay) {
    return t('confirmationQueue.hint.tooltip.retryIn', { delay })
  }
  if (effect === 'closed') return t('confirmationQueue.hint.tooltip.closes')
  if (effect === 'cancel') return t('confirmationQueue.hint.tooltip.cancels')
  if ((effect === 'retry' || rule?.retryable) && delay) {
    return t('confirmationQueue.hint.tooltip.retryIn', { delay })
  }
  if (rule?.targetStatus === 'CANCELLED') return t('confirmationQueue.hint.tooltip.cancels')
  return ''
}

function displayLabel(outcome: string, t: (key: MessageKey) => string): string {
  if (outcome === 'recall') return t('confirmationQueue.outcome.recall')
  if (outcome === 'cancelled') return t('confirmationQueue.outcome.cancelled')
  return confirmationOutcomeLabel(outcome, t)
}

export function OutcomeGroupedPicker({
  rules,
  disabled,
  readOnly,
  pendingOutcome,
  onPick,
  onRecallOpen,
  className,
}: {
  rules: CallOutcomeRule[]
  disabled?: boolean
  /** No active call: tiles stay visible, desaturated, and show « Lecture seule ». */
  readOnly?: boolean
  /** Outcome currently submitting — shows a spinner instead of the icon. */
  pendingOutcome?: string | null
  onPick: (outcome: CallOutcome, opts?: OutcomePickOpts) => void
  /** Opens the existing Rappeler preset menu instead of firing immediately. */
  onRecallOpen?: () => void
  className?: string
}) {
  const { t } = useI18n()
  const [panel, setPanel] = useState<PanelKind>('none')
  const [panelGroupId, setPanelGroupId] = useState<string | null>(null)
  const [disqReason, setDisqReason] = useState<(typeof DISQUALIFIED_REASONS)[number] | null>(null)
  const [note, setNote] = useState('')
  const panelRef = useRef<HTMLDivElement | null>(null)
  const [pressed, setPressed] = useState<string | null>(null)
  const pressTimer = useRef<number | null>(null)

  function flash(outcome: string) {
    setPressed(outcome)
    if (pressTimer.current != null) window.clearTimeout(pressTimer.current)
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null
      setPressed(null)
    }, 150)
  }

  useEffect(() => {
    return () => {
      if (pressTimer.current != null) window.clearTimeout(pressTimer.current)
    }
  }, [])

  useEffect(() => {
    if (disabled || readOnly) return
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target
      if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return
      }
      const outcome = outcomeShortcutMap(rules, t).get(e.key)
      if (outcome) flash(outcome)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [disabled, readOnly, rules, t])

  const ruleByOutcome = useMemo(() => {
    const map = new Map<string, CallOutcomeRule>()
    for (const r of rules) map.set(r.outcome, r)
    return map
  }, [rules])

  const flat = useMemo(() => {
    const items: Array<{
      outcome: string
      groupId: string
      effect: OutcomeEffectId
      label: string
      hint: string
    }> = []
    for (const group of OUTCOME_COLOR_GROUPS) {
      for (const outcome of group.outcomes) {
        if (PICKER_SKIP.has(outcome)) continue
        if (!isCallOutcomeEnabled(outcome, rules)) continue
        const rule = ruleByOutcome.get(outcome)
        const effect = outcomeEffectTone(outcome, rule)
        items.push({
          outcome,
          groupId: group.id,
          effect,
          label: displayLabel(outcome, t),
          hint: outcomeEffectHint(rule, outcome, effect, t),
        })
      }
    }
    return items
  }, [ruleByOutcome, rules, t])

  const shortcutOutcomes = flat.slice(0, 9)

  useEffect(() => {
    if (panel === 'none') return
    panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [panel, panelGroupId])

  function openPanel(kind: Exclude<PanelKind, 'none'>, groupId: string) {
    setPanel(kind)
    setPanelGroupId(groupId)
  }

  function closePanel() {
    setPanel('none')
    setPanelGroupId(null)
    setDisqReason(null)
    setNote('')
  }

  function fire(outcome: string, groupId: string) {
    if (disabled || readOnly) return
    flash(outcome)
    if (outcome === 'recall' && onRecallOpen) {
      onRecallOpen()
      return
    }
    if (outcome === 'cancelled') {
      openPanel('cancelled', groupId)
      return
    }
    if (outcome === 'disqualified') {
      setDisqReason(null)
      setNote('')
      openPanel('disqualified', groupId)
      return
    }
    if (outcome === 'other') {
      setNote('')
      openPanel('other', groupId)
      return
    }
    closePanel()
    onPick(outcome as CallOutcome)
  }

  function reasonPanel(kind: PanelKind) {
    if (kind === 'cancelled') {
      return (
        <div
          ref={panelRef}
          className="mt-2 rounded-[10px] border border-critical-soft bg-critical-soft/40 p-2"
        >
          <p className="px-1 pb-1.5 text-body-sm text-critical-strong">
            {t('confirmationQueue.cancelReason')}
          </p>
          <div className="grid grid-cols-1 gap-1">
            {(
              [
                {
                  reason: 'client_cancelled',
                  label: 'confirmationQueue.cancel.clientCancelled' as MessageKey,
                },
                { reason: 'other', label: 'confirmationQueue.cancel.other' as MessageKey },
              ] as const
            ).map((chip) => (
              <button
                key={chip.reason}
                type="button"
                disabled={disabled}
                onClick={() => {
                  closePanel()
                  onPick('cancelled', { reason: chip.reason })
                }}
                className="inline-flex h-10 items-center rounded-lg bg-card px-3 text-start text-body-md text-critical-strong hover:bg-critical-soft disabled:opacity-50"
              >
                {t(chip.label)}
              </button>
            ))}
            <button
              type="button"
              className="h-8 text-body-sm text-content-secondary underline-offset-2 hover:underline"
              onClick={closePanel}
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      )
    }
    if (kind === 'disqualified') {
      return (
        <div
          ref={panelRef}
          className="mt-2 rounded-[10px] border border-neutral-soft bg-neutral-soft/40 p-2"
        >
          <p className="px-1 pb-1.5 text-body-sm text-neutral-strong">
            {t('confirmationQueue.disqualified.reason')}
          </p>
          <div className="grid grid-cols-1 gap-1">
            {DISQUALIFIED_REASONS.map((code) => (
              <button
                key={code}
                type="button"
                disabled={disabled}
                onClick={() => {
                  if (code === 'other') {
                    setDisqReason('other')
                    return
                  }
                  closePanel()
                  onPick('disqualified', { reason: code })
                }}
                className={cn(
                  'inline-flex h-10 items-center rounded-lg bg-card px-3 text-start text-body-md text-neutral-strong hover:bg-neutral-soft disabled:opacity-50',
                  disqReason === code && 'ring-1 ring-neutral-strong/40',
                )}
              >
                {t(`confirmationQueue.disqualified.${code}` as MessageKey)}
              </button>
            ))}
            {disqReason === 'other' ? (
              <div className="flex flex-col gap-1.5 pt-1">
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={t('confirmationQueue.disqualified.otherNote')}
                  className="h-9 rounded-lg border border-surface-border bg-card px-2 text-body-md"
                />
                <button
                  type="button"
                  disabled={disabled || note.trim().length < 3}
                  onClick={() => {
                    closePanel()
                    onPick('disqualified', { reason: `other:${note.trim()}` })
                  }}
                  className="h-9 rounded-lg bg-neutral-strong text-body-md text-on-inverse disabled:opacity-40"
                >
                  {t('common.save')}
                </button>
              </div>
            ) : null}
            <button
              type="button"
              className="h-8 text-body-sm text-content-secondary underline-offset-2 hover:underline"
              onClick={closePanel}
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      )
    }
    if (kind === 'other') {
      return (
        <div
          ref={panelRef}
          className="mt-2 rounded-[10px] border border-info-soft bg-info-soft/40 p-2"
        >
          <p className="px-1 pb-1.5 text-body-sm text-info-strong">{t('confirmationQueue.other.note')}</p>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('confirmationQueue.other.notePh')}
            rows={3}
            className="w-full rounded-lg border border-surface-border bg-card px-2 py-1.5 text-body-md"
          />
          <div className="mt-1.5 flex items-center gap-2">
            <button
              type="button"
              disabled={disabled || note.trim().length < 5}
              onClick={() => {
                closePanel()
                onPick('other', { reason: note.trim() })
              }}
              className="h-9 flex-1 rounded-lg bg-info-strong text-body-md text-on-inverse disabled:opacity-40"
            >
              {t('common.save')}
            </button>
            <button
              type="button"
              className="h-9 px-2 text-body-sm text-content-secondary underline-offset-2 hover:underline"
              onClick={closePanel}
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      )
    }
    return null
  }

  return (
    <TooltipProvider delayDuration={200}>
    <div className={cn('flex flex-col', className)}>
      {OUTCOME_COLOR_GROUPS.map((group) => {
        const rows = flat.filter((it) => it.groupId === group.id)
        if (rows.length === 0) return null
        const oddLast = rows.length % 2 === 1
        const showPanelHere = panel !== 'none' && panelGroupId === group.id
        return (
          <section key={group.id} className="mt-0.5 first:mt-0">
            {/* typography-ignore — group label 10.5 */}
            <p className="mb-0.5 px-0.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#9a9a9a]">
              {t(`confirmationQueue.group.${group.id}` as MessageKey)}
            </p>
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-[9px]">
              {rows.map((row, idx) => {
                const shortcutIdx = shortcutOutcomes.findIndex((s) => s.outcome === row.outcome)
                const shortcut = shortcutIdx >= 0 ? String(shortcutIdx + 1) : null
                const style = outcomeStyle(row.outcome, ruleByOutcome.get(row.outcome))
                const Icon = style.icon
                const spanFull = oddLast && idx === rows.length - 1
                const pending = pendingOutcome === row.outcome
                const selected =
                  pending ||
                  (panel === 'cancelled' && row.outcome === 'cancelled') ||
                  (panel === 'disqualified' && row.outcome === 'disqualified') ||
                  (panel === 'other' && row.outcome === 'other')
                const tooltip = readOnly
                  ? t('confirmationQueue.outcome.readOnly')
                  : row.hint
                const tile = (
                  <button
                    type="button"
                    disabled={disabled && !readOnly}
                    data-outcome={row.outcome}
                    data-shortcut={shortcut ?? undefined}
                    data-hint={row.hint || undefined}
                    data-readonly={readOnly ? 'true' : undefined}
                    data-selected={selected ? 'true' : undefined}
                    data-pressed={pressed === row.outcome ? 'true' : undefined}
                    aria-disabled={readOnly || disabled || undefined}
                    onClick={() => fire(row.outcome, group.id)}
                    className={cn(
                      'outcome-tile flex h-[50px] items-center gap-[9px] rounded-[12px] border-0 px-[10px] py-0 text-start shadow-none',
                      spanFull && 'col-span-2',
                    )}
                    style={{
                      ['--ot-c' as string]: style.badgeVar,
                      ['--ot-bg' as string]: style.bgVar,
                      ['--ot-hv' as string]: style.hoverVar,
                      ['--ot-on' as string]: style.activeVar,
                      ['--ot-tx' as string]: style.textVar,
                      ['--ot-sub' as string]: style.hintVar,
                      ['--ot-badge' as string]: style.badgeVar,
                    }}
                  >
                    <span
                      className="outcome-badge grid size-[28px] shrink-0 place-items-center rounded-[9px]"
                      aria-hidden
                    >
                      {pending ? (
                        <Spinner className="icon-on-solid size-4 text-white" />
                      ) : (
                        <Icon className="icon-on-solid size-4 text-white" strokeWidth={2.2} />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      {/* typography-ignore — v12 label 13.5 */}
                      <span
                        className={cn(
                          'block truncate text-[13.5px] font-semibold leading-[1.2]',
                          style.textClass,
                        )}
                      >
                        {row.label}
                      </span>
                    </span>
                    {shortcut ? (
                      // typography-ignore — shortcut badge 10.5
                      <kbd className="grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-[6px] px-0.5 text-[10.5px] font-semibold tabular-nums">
                        {shortcut}
                      </kbd>
                    ) : null}
                  </button>
                )
                return (
                  <Tooltip key={row.outcome}>
                    <TooltipTrigger asChild>{tile}</TooltipTrigger>
                    <TooltipContent side="top">{tooltip || row.label}</TooltipContent>
                  </Tooltip>
                )
              })}
            </div>
            {showPanelHere ? reasonPanel(panel) : null}
          </section>
        )
      })}
    </div>
    </TooltipProvider>
  )
}

/** Keyboard helper: digit 1–9 maps to the first 9 visible picker rows. */
export function outcomeShortcutMap(
  rules: CallOutcomeRule[],
  t: (key: MessageKey) => string,
): Map<string, string> {
  const map = new Map<string, string>()
  let n = 0
  for (const group of OUTCOME_COLOR_GROUPS) {
    for (const outcome of group.outcomes) {
      if (PICKER_SKIP.has(outcome)) continue
      if (!isCallOutcomeEnabled(outcome, rules)) continue
      n += 1
      if (n > 9) return map
      map.set(String(n), outcome)
      void t
    }
  }
  return map
}
