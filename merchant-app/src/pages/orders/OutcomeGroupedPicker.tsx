/* i18n: all user-visible strings via t() */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Ban, Clock, Copy, MessageSquare, Search, X, type LucideIcon } from 'lucide-react'

import {
  OUTCOME_COLOR_GROUPS,
  OUTCOME_EFFECT_TONE_CLASS,
  outcomeEffectTone,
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

function effectIcon(outcome: string, effect: OutcomeEffectId): LucideIcon {
  if (effect === 'retry') return Clock
  if (effect === 'cancel') return X
  if (effect === 'info') return MessageSquare
  if (normalizeDup(outcome)) return Copy
  return Ban
}

function normalizeDup(outcome: string) {
  return outcome.trim().toLowerCase().replace(/-/g, '_') === 'duplicate'
}

function outcomeHint(
  rule: CallOutcomeRule | undefined,
  outcome: string,
  effect: OutcomeEffectId,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
): string {
  if (outcome === 'disqualified' || outcome === 'cancelled') {
    return t('confirmationQueue.hint.reasonRequiredShort')
  }
  if (outcome === 'other') return t('confirmationQueue.hint.noteRequiredRetry')
  if (outcome === 'recall' && rule) {
    return t('confirmationQueue.hint.recallRequested', {
      delay: formatDelay(rule.delayMinutes, (k, v) => t(k as MessageKey, v)),
    })
  }
  if (effect === 'closed') return t('confirmationQueue.hint.closes')
  if (effect === 'cancel') return t('confirmationQueue.hint.cancelShort')
  if (effect === 'retry' && rule) {
    return t('confirmationQueue.hint.retryShort', {
      delay: formatDelay(rule.delayMinutes, (k, v) => t(k as MessageKey, v)),
    })
  }
  if (rule?.retryable) {
    return t('confirmationQueue.hint.retryShort', {
      delay: formatDelay(rule.delayMinutes, (k, v) => t(k as MessageKey, v)),
    })
  }
  if (rule?.targetStatus === 'CANCELLED') return t('confirmationQueue.hint.cancelShort')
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
  onPick,
  onRecallOpen,
  className,
}: {
  rules: CallOutcomeRule[]
  disabled?: boolean
  onPick: (outcome: CallOutcome, opts?: OutcomePickOpts) => void
  /** Opens the existing Rappeler preset menu instead of firing immediately. */
  onRecallOpen?: () => void
  className?: string
}) {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [panel, setPanel] = useState<PanelKind>('none')
  const [panelGroupId, setPanelGroupId] = useState<string | null>(null)
  const [disqReason, setDisqReason] = useState<(typeof DISQUALIFIED_REASONS)[number] | null>(null)
  const [note, setNote] = useState('')
  const panelRef = useRef<HTMLDivElement | null>(null)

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
        const rule = ruleByOutcome.get(outcome)
        const effect = outcomeEffectTone(outcome, rule)
        items.push({
          outcome,
          groupId: group.id,
          effect,
          label: displayLabel(outcome, t),
          hint: outcomeHint(rule, outcome, effect, t),
        })
      }
    }
    return items
  }, [ruleByOutcome, t])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return flat
    return flat.filter(
      (it) =>
        it.label.toLowerCase().includes(q) ||
        it.outcome.toLowerCase().includes(q) ||
        it.hint.toLowerCase().includes(q),
    )
  }, [flat, query])

  const showSearch = flat.length > 10
  const shortcutOutcomes = filtered.slice(0, 9)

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
    <div className={cn('flex flex-col gap-1', className)}>
      {showSearch ? (
        <label className="relative mb-1 block">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('confirmationQueue.picker.search')}
            className="h-9 w-full rounded-lg border border-surface-border bg-surface-2 pe-2 ps-8 text-body-md outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
        </label>
      ) : null}

      <div
        className="mb-1 flex flex-wrap items-center gap-x-3.5 gap-y-1 px-0.5 text-body-xs text-content-secondary"
        aria-hidden={false}
      >
        {(
          [
            ['retry', 'confirmationQueue.legend.retry'],
            ['cancel', 'confirmationQueue.legend.cancel'],
            ['closed', 'confirmationQueue.legend.closed'],
          ] as const
        ).map(([id, key]) => (
          <span key={id} className="inline-flex items-center gap-1.5">
            <span
              className={cn('size-2 shrink-0 rounded-full', OUTCOME_EFFECT_TONE_CLASS[id].dot)}
              aria-hidden
            />
            {t(key)}
          </span>
        ))}
      </div>

      {OUTCOME_COLOR_GROUPS.map((group) => {
        const rows = filtered.filter((it) => it.groupId === group.id)
        if (rows.length === 0) return null
        const oddLast = rows.length % 2 === 1
        const showPanelHere = panel !== 'none' && panelGroupId === group.id
        return (
          <section key={group.id} className="mt-2 first:mt-0">
            <p className="mb-1.5 px-0.5 text-body-xs font-semibold uppercase tracking-[0.04em] text-content-secondary">
              {t(`confirmationQueue.group.${group.id}` as MessageKey)}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {rows.map((row, idx) => {
                const shortcutIdx = shortcutOutcomes.findIndex((s) => s.outcome === row.outcome)
                const shortcut = shortcutIdx >= 0 ? String(shortcutIdx + 1) : null
                const tone = OUTCOME_EFFECT_TONE_CLASS[row.effect]
                const Icon = effectIcon(row.outcome, row.effect)
                const spanFull = oddLast && idx === rows.length - 1
                return (
                  <button
                    key={row.outcome}
                    type="button"
                    disabled={disabled}
                    data-outcome={row.outcome}
                    data-shortcut={shortcut ?? undefined}
                    onClick={() => fire(row.outcome, group.id)}
                    className={cn(
                      'relative flex min-h-[50px] items-start gap-2 rounded-[10px] border border-surface-border bg-card px-2.5 py-2 text-start transition-[border-color,background-color,transform] duration-[120ms]',
                      'active:scale-[0.97] disabled:opacity-50',
                      'focus-visible:outline-none focus-visible:ring-2',
                      tone.hover,
                      tone.ring,
                      spanFull && 'col-span-2',
                    )}
                  >
                    {shortcut ? (
                      <kbd className="pointer-events-none absolute end-1.5 top-1.5 rounded border border-surface-border-subtle px-1 text-body-xs leading-[15px] tabular-nums text-content-secondary">
                        {shortcut}
                      </kbd>
                    ) : null}
                    <span
                      className={cn(
                        'mt-0.5 grid size-[22px] shrink-0 place-items-center rounded-[7px]',
                        tone.icon,
                      )}
                      aria-hidden
                    >
                      <Icon className="size-3.5" strokeWidth={2.2} />
                    </span>
                    <span className={cn('min-w-0 flex-1', shortcut && 'pe-5')}>
                      <span className="block text-body-md font-medium text-content-primary">
                        {row.label}
                      </span>
                      {row.hint ? (
                        <span className={cn('mt-0.5 block text-body-xs font-medium', tone.hint)}>
                          {row.hint}
                        </span>
                      ) : null}
                    </span>
                  </button>
                )
              })}
            </div>
            {showPanelHere ? reasonPanel(panel) : null}
          </section>
        )
      })}
    </div>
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
      n += 1
      if (n > 9) return map
      map.set(String(n), outcome)
      void t
      void rules
    }
  }
  return map
}
