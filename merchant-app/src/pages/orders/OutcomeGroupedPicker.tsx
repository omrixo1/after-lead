/* i18n: all user-visible strings via t() */
import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'

import {
  OUTCOME_COLOR_GROUPS,
  OUTCOME_GROUP_TONE_CLASS,
  type OutcomeGroupTone,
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

function outcomeHint(
  rule: CallOutcomeRule | undefined,
  outcome: string,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
): string {
  if (outcome === 'confirmed') return t('confirmationQueue.hint.confirm')
  if (outcome === 'disqualified' || outcome === 'cancelled') {
    return t('confirmationQueue.hint.reasonRequired')
  }
  if (outcome === 'other') return t('confirmationQueue.hint.noteRequired')
  if (!rule) return ''
  if (rule.retryable) {
    return t('confirmationQueue.hint.retryIn', {
      delay: formatDelay(rule.delayMinutes, (k, v) => t(k as MessageKey, v)),
    })
  }
  if (rule.targetStatus === 'CANCELLED' || !rule.retryable) {
    return t('confirmationQueue.hint.cancels')
  }
  return t('confirmationQueue.hint.staysPending')
}

function displayLabel(
  outcome: string,
  t: (key: MessageKey) => string,
): string {
  if (outcome === 'recall') return t('confirmationQueue.outcome.recall.full')
  if (outcome === 'cancelled') return t('confirmationQueue.outcome.cancelled.motif')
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
  const [panel, setPanel] = useState<'none' | 'cancelled' | 'disqualified' | 'other'>('none')
  const [disqReason, setDisqReason] = useState<(typeof DISQUALIFIED_REASONS)[number] | null>(null)
  const [note, setNote] = useState('')
  const ruleByOutcome = useMemo(() => {
    const map = new Map<string, CallOutcomeRule>()
    for (const r of rules) map.set(r.outcome, r)
    return map
  }, [rules])

  const flat = useMemo(() => {
    const items: Array<{
      outcome: string
      groupId: string
      tone: OutcomeGroupTone
      label: string
      hint: string
    }> = []
    for (const group of OUTCOME_COLOR_GROUPS) {
      for (const outcome of group.outcomes) {
        if (PICKER_SKIP.has(outcome)) continue
        if (outcome === 'wrong_number') continue
        items.push({
          outcome,
          groupId: group.id,
          tone: group.tone,
          label: displayLabel(outcome, t),
          hint: outcomeHint(ruleByOutcome.get(outcome), outcome, t),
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

  function fire(outcome: string) {
    if (outcome === 'recall' && onRecallOpen) {
      onRecallOpen()
      return
    }
    if (outcome === 'cancelled') {
      setPanel('cancelled')
      return
    }
    if (outcome === 'disqualified') {
      setPanel('disqualified')
      setDisqReason(null)
      setNote('')
      return
    }
    if (outcome === 'other') {
      setPanel('other')
      setNote('')
      return
    }
    onPick(outcome as CallOutcome)
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {showSearch ? (
        <label className="relative block">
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

      {OUTCOME_COLOR_GROUPS.map((group) => {
        const rows = filtered.filter((it) => it.groupId === group.id)
        if (rows.length === 0) return null
        const tone = OUTCOME_GROUP_TONE_CLASS[group.tone]
        return (
          <div key={group.id} className="overflow-hidden rounded-xl border border-surface-border-subtle">
            <p className={cn('px-2.5 py-1.5 text-body-xs font-medium', tone.header)}>
              {t(`confirmationQueue.group.${group.id}` as MessageKey)}
            </p>
            <ul className="flex flex-col gap-0.5 p-1">
              {rows.map((row) => {
                const shortcutIdx = shortcutOutcomes.findIndex((s) => s.outcome === row.outcome)
                const shortcut = shortcutIdx >= 0 ? String(shortcutIdx + 1) : null
                return (
                  <li key={row.outcome}>
                    <button
                      type="button"
                      disabled={disabled}
                      data-outcome={row.outcome}
                      data-shortcut={shortcut ?? undefined}
                      onClick={() => fire(row.outcome)}
                      className={cn(
                        'flex w-full min-h-10 items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-body-md transition-colors disabled:opacity-50',
                        tone.item,
                      )}
                    >
                      {shortcut ? (
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-fill text-body-xs font-medium tabular-nums text-content-secondary">
                          {shortcut}
                        </span>
                      ) : (
                        <span className="size-5 shrink-0" aria-hidden />
                      )}
                      <span className="min-w-0 flex-1 truncate font-medium">{row.label}</span>
                      {row.hint ? (
                        <span className="max-w-[40%] shrink-0 truncate text-body-xs opacity-80">
                          {row.hint}
                        </span>
                      ) : null}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}

      {panel === 'cancelled' ? (
        <div className="rounded-xl border border-critical-soft bg-critical-soft/50 p-2">
          <p className="px-1 pb-1.5 text-body-sm text-critical-strong">
            {t('confirmationQueue.cancelReason')}
          </p>
          <div className="grid grid-cols-1 gap-1">
            {(
              [
                { reason: 'client_cancelled', label: 'confirmationQueue.cancel.clientCancelled' as MessageKey },
                { reason: 'other', label: 'confirmationQueue.cancel.other' as MessageKey },
              ] as const
            ).map((chip) => (
              <button
                key={chip.reason}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setPanel('none')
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
              onClick={() => setPanel('none')}
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      ) : null}

      {panel === 'disqualified' ? (
        <div className="rounded-xl border border-critical-soft bg-critical-soft/50 p-2">
          <p className="px-1 pb-1.5 text-body-sm text-critical-strong">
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
                  setPanel('none')
                  onPick('disqualified', { reason: code })
                }}
                className={cn(
                  'inline-flex h-10 items-center rounded-lg bg-card px-3 text-start text-body-md text-critical-strong hover:bg-critical-soft disabled:opacity-50',
                  disqReason === code && 'ring-1 ring-critical-strong/40',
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
                    setPanel('none')
                    onPick('disqualified', { reason: `other:${note.trim()}` })
                  }}
                  className="h-9 rounded-lg bg-critical-strong text-body-md text-on-inverse disabled:opacity-40"
                >
                  {t('common.save')}
                </button>
              </div>
            ) : null}
            <button
              type="button"
              className="h-8 text-body-sm text-content-secondary underline-offset-2 hover:underline"
              onClick={() => setPanel('none')}
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      ) : null}

      {panel === 'other' ? (
        <div className="rounded-xl border border-info-soft bg-info-soft/50 p-2">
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
                setPanel('none')
                onPick('other', { reason: note.trim() })
              }}
              className="h-9 flex-1 rounded-lg bg-info-strong text-body-md text-on-inverse disabled:opacity-40"
            >
              {t('common.save')}
            </button>
            <button
              type="button"
              className="h-9 px-2 text-body-sm text-content-secondary underline-offset-2 hover:underline"
              onClick={() => setPanel('none')}
            >
              {t('common.close')}
            </button>
          </div>
        </div>
      ) : null}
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
