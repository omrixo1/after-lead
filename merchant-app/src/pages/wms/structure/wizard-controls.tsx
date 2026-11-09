import { useRef, useState, type KeyboardEvent } from 'react'
import { Minus, Plus } from 'lucide-react'
import { normalizeAisle, WAREHOUSE_RACK_TYPES, type WarehouseRackType } from '@afterlead/shared'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import type { AisleUsage } from '@/lib/wms-structure-api'

import { ShelfIllustration } from './shelf-visual'
import { AISLE_LETTERS, AISLE_NUMBERS, QUICK_COUNTS, STORAGE_PRESETS, type AisleMode } from './storage-types'
import { RACK_TYPE_META } from './structure-utils'

/** Big −/+ counter with quick chips. Typing is allowed; no native number spinners. */
export function Counter({
  id,
  label,
  value,
  onChange,
  min,
  max,
  active,
  onActivate,
}: {
  id: string
  label: string
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  active?: boolean
  onActivate?: () => void
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<string | null>(null)
  const clamp = (v: number) => Math.min(max, Math.max(min, v))
  const chips = QUICK_COUNTS.filter((c) => c >= min && c <= max)
  return (
    <div
      onFocusCapture={onActivate}
      onPointerEnter={onActivate}
      className={cn(
        'flex flex-col gap-3 rounded-2xl border-2 p-4 transition-colors duration-200',
        active ? 'border-primary/60 bg-primary/[0.03]' : 'border-neutral-200 dark:border-white/10',
      )}
    >
      <label htmlFor={id} className="text-[13px] font-medium text-neutral-700 dark:text-neutral-200">
        {label}
      </label>
      <div className="flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="secondary"
          className="size-12 shrink-0 rounded-xl"
          aria-label={t('wms.shelves.wiz.decrease')}
          disabled={value <= min}
          onClick={() => onChange(clamp(value - 1))}
        >
          <Minus className="size-5" />
        </Button>
        <Input
          id={id}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          value={draft ?? String(value)}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 3)
            setDraft(digits)
            if (digits) onChange(clamp(Number.parseInt(digits, 10)))
          }}
          onBlur={() => setDraft(null)}
          className="h-14 min-w-0 flex-1 rounded-xl text-center text-[30px] font-semibold tabular-nums md:text-[30px]"
        />
        <Button
          type="button"
          variant="secondary"
          className="size-12 shrink-0 rounded-xl"
          aria-label={t('wms.shelves.wiz.increase')}
          disabled={value >= max}
          onClick={() => onChange(clamp(value + 1))}
        >
          <Plus className="size-5" />
        </Button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <Button
            key={c}
            type="button"
            variant={c === value ? 'primary' : 'subtle'}
            size="sm"
            aria-pressed={c === value}
            className="min-w-9 rounded-full tabular-nums"
            onClick={() => {
              setDraft(null)
              onChange(c)
            }}
          >
            {c}
          </Button>
        ))}
      </div>
    </div>
  )
}

/** Picture cards for the storage types. */
export function TypeGrid({
  value,
  onChange,
  onPickAndNext,
  label,
}: {
  value: WarehouseRackType
  onChange: (t: WarehouseRackType) => void
  onPickAndNext: (t: WarehouseRackType) => void
  label: string
}) {
  const { t } = useI18n()
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5" role="radiogroup" aria-label={label}>
      {WAREHOUSE_RACK_TYPES.map((rt) => {
        const active = rt === value
        const preset = STORAGE_PRESETS[rt]
        const Icon = RACK_TYPE_META[rt].icon
        return (
          <Button
            key={rt}
            type="button"
            variant="ghost"
            role="radio"
            data-storage-type={rt}
            aria-checked={active}
            autoFocus={active}
            onClick={() => onChange(rt)}
            onDoubleClick={() => onPickAndNext(rt)}
            className={cn(
              'h-auto flex-col items-stretch justify-start gap-1.5 whitespace-normal rounded-2xl border-2 p-2.5 text-start font-normal transition-all duration-200',
              active
                ? 'border-primary bg-primary/[0.04] shadow-sm hover:bg-primary/[0.06] dark:hover:bg-primary/10'
                : 'border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 dark:border-white/10 dark:hover:bg-white/[0.03]',
            )}
          >
            <ShelfIllustration
              type={rt}
              units={Math.min(preset.units, 2)}
              levels={Math.min(preset.levels, 4)}
              places={Math.min(preset.places, 5)}
              height={56}
              labels={false}
              demo
            />
            <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-4">
              <Icon className="size-3.5 shrink-0 text-neutral-500" />
              <span className="min-w-0">{t(RACK_TYPE_META[rt].label)}</span>
            </span>
            <span className="text-[11px] leading-4 text-neutral-500">{t(RACK_TYPE_META[rt].hint)}</span>
          </Button>
        )
      })}
    </div>
  )
}

const MODES: Array<{ id: AisleMode; label: MessageKey }> = [
  { id: 'letters', label: 'wms.shelves.wiz.aisle.mode.letters' },
  { id: 'numbers', label: 'wms.shelves.wiz.aisle.mode.numbers' },
  { id: 'custom', label: 'wms.shelves.wiz.aisle.mode.custom' },
]

/** Letters / numbers / custom aisle names; used aisles show a badge with their place count. */
export function AislePicker({
  mode,
  onModeChange,
  value,
  onChange,
  used,
  label,
}: {
  mode: AisleMode
  onModeChange: (m: AisleMode) => void
  value: string
  onChange: (aisle: string) => void
  used: Map<string, AisleUsage>
  label: string
}) {
  const { t } = useI18n()
  const tilesRef = useRef<HTMLDivElement>(null)
  const pool = mode === 'numbers' ? AISLE_NUMBERS : AISLE_LETTERS
  const perRow = mode === 'numbers' ? 15 : 13
  const customUsed = [...used.keys()].filter((a) => !AISLE_LETTERS.includes(a) && !AISLE_NUMBERS.includes(a))

  const onTilesKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const delta = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: perRow, ArrowUp: -perRow }[e.key]
    if (!delta) return
    e.preventDefault()
    const i = pool.indexOf(value)
    const next = pool[Math.min(pool.length - 1, Math.max(0, (i < 0 ? 0 : i) + delta))]!
    onChange(next)
    tilesRef.current?.querySelector<HTMLButtonElement>(`[data-aisle="${next}"]`)?.focus()
  }

  const badge = (aisle: string, active: boolean) => {
    const usage = used.get(aisle)
    if (!usage) return null
    return (
      <span
        className={cn(
          'absolute -end-1 -top-1 min-w-5 rounded-full px-1 text-[10px] font-semibold leading-4 tabular-nums',
          active ? 'bg-white text-primary' : 'bg-emerald-500 text-white',
        )}
      >
        {usage.places + usage.unorganized}
      </span>
    )
  }

  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-xl bg-neutral-100 p-1 dark:bg-white/[0.06]" role="radiogroup" aria-label={label}>
        {MODES.map((m) => (
          <Button
            key={m.id}
            type="button"
            size="sm"
            variant={mode === m.id ? 'secondary' : 'ghost'}
            role="radio"
            aria-checked={mode === m.id}
            onClick={() => onModeChange(m.id)}
            className={cn('rounded-lg px-3', mode !== m.id && 'text-neutral-500')}
          >
            {t(m.label)}
          </Button>
        ))}
      </div>

      {mode === 'custom' ? (
        <div className="space-y-2">
          <Input
            value={value}
            maxLength={3}
            autoFocus
            aria-label={label}
            placeholder={t('wms.shelves.wiz.aisle.custom.placeholder')}
            onChange={(e) => onChange(normalizeAisle(e.target.value))}
            className="h-12 w-40 rounded-xl text-center font-mono text-[22px] font-bold uppercase"
          />
          <p className="text-[12px] text-neutral-500">{t('wms.shelves.wiz.aisle.custom.help')}</p>
          {customUsed.length ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] text-neutral-500">{t('wms.shelves.wiz.aisle.existing')}</span>
              {customUsed.map((a) => (
                <Button
                  key={a}
                  type="button"
                  size="sm"
                  variant={a === value ? 'primary' : 'subtle'}
                  className="relative rounded-full font-mono"
                  onClick={() => onChange(a)}
                >
                  {a}
                  {badge(a, a === value)}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <div
          ref={tilesRef}
          role="radiogroup"
          aria-label={label}
          onKeyDown={onTilesKey}
          className={cn('grid gap-1.5', mode === 'numbers' ? 'grid-cols-8 sm:grid-cols-15' : 'grid-cols-7 sm:grid-cols-13')}
        >
          {pool.map((a) => {
            const active = a === value
            const usage = used.get(a)
            return (
              <Button
                key={a}
                type="button"
                variant="ghost"
                role="radio"
                data-aisle={a}
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                autoFocus={active}
                title={usage ? t('wms.shelves.wiz.aisle.usedCount', { n: usage.places + usage.unorganized }) : undefined}
                onClick={() => onChange(a)}
                className={cn(
                  'relative aspect-square h-auto rounded-xl border-2 p-0 font-bold tabular-nums transition-all duration-150',
                  mode === 'numbers' ? 'text-[15px]' : 'text-[18px]',
                  active
                    ? 'border-primary scale-105 bg-primary text-white shadow-md hover:bg-primary hover:text-white dark:hover:bg-primary'
                    : usage
                      ? 'border-neutral-200 bg-neutral-100 text-neutral-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-neutral-300'
                      : 'border-neutral-200 hover:border-primary/50 dark:border-white/10',
                )}
              >
                {a}
                {badge(a, active)}
              </Button>
            )
          })}
        </div>
      )}
    </div>
  )
}
