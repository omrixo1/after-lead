"use client"

import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

const WEEK_LABELS = ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'] as const

function formatLocalYmd(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function todayLocalYmd(): string {
  return formatLocalYmd(new Date())
}

function ymdDaysAgo(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return formatLocalYmd(d)
}

function parseLocalDate(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map((x) => Number.parseInt(x, 10))
  return new Date(y, m - 1, d)
}

function compareYmd(a: string, b: string): number {
  return a.localeCompare(b)
}

/** Monday-first column index 0..6 for first day of month */
function mondayWeekIndex(d: Date): number {
  const js = d.getDay()
  return js === 0 ? 6 : js - 1
}

function buildMonthGrid(viewYear: number, viewMonth: number): Date[] {
  const first = new Date(viewYear, viewMonth, 1)
  const lead = mondayWeekIndex(first)
  const startDay = 1 - lead
  const cells: Date[] = []
  for (let i = 0; i < 42; i++) {
    cells.push(new Date(viewYear, viewMonth, startDay + i))
  }
  return cells
}

function formatDayMonthShort(ymd: string): string {
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(parseLocalDate(ymd))
}

function formatMonthYearTitle(viewYear: number, viewMonth: number): string {
  const raw = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(
    new Date(viewYear, viewMonth, 1),
  )
  return raw.charAt(0).toUpperCase() + raw.slice(1)
}

function summarizeRange(from: string, to: string): string {
  if (!from.trim() && !to.trim()) return 'Toutes les dates'
  const f = from.trim()
  const t = to.trim()
  if (f && !t) return `${formatDayMonthShort(f)} → …`
  if (!f && t) return `… → ${formatDayMonthShort(t)}`
  if (f === t) return formatDayMonthShort(f)
  return `${formatDayMonthShort(f)} – ${formatDayMonthShort(t)}`
}

export type CodPeriodRangePickerProps = {
  periodFrom: string
  periodTo: string
  onApply: (from: string, to: string) => void
  /** Préfixe du libellé d’accessibilité du bouton (défaut : plage liée à la création). */
  ariaSummaryPrefix?: string
  /** Taille du déclencheur (défaut : default). */
  size?: 'default' | 'sm'
}

export function CodPeriodRangePicker({
  periodFrom,
  periodTo,
  onApply,
  ariaSummaryPrefix = 'Plage de dates de création',
  size = 'default',
}: CodPeriodRangePickerProps) {
  const [open, setOpen] = useState(false)
  const [draftFrom, setDraftFrom] = useState(periodFrom)
  const [draftTo, setDraftTo] = useState(periodTo)
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear())
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth())

  useEffect(() => {
    if (!open) return
    setDraftFrom(periodFrom)
    setDraftTo(periodTo)
    const seed = periodFrom.trim() || periodTo.trim() || todayLocalYmd()
    const [y, m] = seed.split('-').map((x) => Number.parseInt(x, 10))
    if (Number.isFinite(y) && Number.isFinite(m)) {
      setViewYear(y)
      setViewMonth(m - 1)
    }
  }, [open, periodFrom, periodTo])

  const grid = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth])

  const todayYmd = todayLocalYmd()

  function handleDayClick(ymd: string) {
    if (!draftFrom || (draftFrom && draftTo)) {
      setDraftFrom(ymd)
      setDraftTo('')
      return
    }
    if (compareYmd(ymd, draftFrom) < 0) {
      setDraftTo(draftFrom)
      setDraftFrom(ymd)
    } else {
      setDraftTo(ymd)
    }
  }

  function commitAndClose(from: string, to: string) {
    onApply(from.trim(), to.trim())
    setOpen(false)
  }

  function handleApply() {
    const f = draftFrom.trim()
    let t = draftTo.trim()
    if (f && !t) t = f
    if (!f && t) commitAndClose(t, t)
    else commitAndClose(f, t)
  }

  function presetLastDays(days: number) {
    commitAndClose(ymdDaysAgo(days), todayLocalYmd())
  }

  function shiftMonth(delta: number) {
    const d = new Date(viewYear, viewMonth + delta, 1)
    setViewYear(d.getFullYear())
    setViewMonth(d.getMonth())
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${ariaSummaryPrefix} : ${summarizeRange(periodFrom, periodTo)}`}
          className={cn(
            'group inline-flex min-w-0 shrink-0 items-center gap-1.5 rounded-md border border-input bg-background text-left leading-none shadow-sm transition-colors',
            'hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
            size === 'sm'
              ? 'h-7 max-w-[11rem] px-2 text-xs'
              : 'h-8 max-w-[min(100%,252px)] basis-[min(100%,180px)] flex-1 rounded-lg border-[#E5E7EB] bg-gradient-to-b from-white to-slate-50/90 px-2 ring-1 ring-black/[0.04] hover:border-[#1F2937]/28 hover:shadow-md hover:ring-[#1F2937]/10 dark:from-card dark:to-muted/30 dark:ring-white/10',
          )}
        >
          <span
            className={cn(
              'flex shrink-0 items-center justify-center rounded-md text-muted-foreground',
              size === 'sm' ? 'size-4' : 'size-5 bg-[#1F2937]/10 text-[#1F2937] group-hover:bg-[#1F2937]/14 dark:bg-primary/15 dark:text-primary',
            )}
          >
            <CalendarRange className={size === 'sm' ? 'size-3' : 'size-3.5'} aria-hidden />
          </span>
          <span className="min-w-0 flex-1 truncate font-medium tabular-nums text-foreground">
            {summarizeRange(periodFrom, periodTo)}
          </span>
          <ChevronDown
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground opacity-60 transition-transform duration-200',
              open && 'rotate-180',
            )}
            aria-hidden
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={8}
        className={cn(
          'w-[min(calc(100vw-1.5rem),308px)] rounded-2xl border-[#E6E8EC] bg-[#F5F6F8] p-0 shadow-xl ring-1 ring-black/[0.06]',
          'dark:border-border dark:bg-card dark:ring-white/10',
        )}
      >
        <div className="border-b border-slate-200/90 px-4 pb-3 pt-4 dark:border-border">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            Du — Au
          </p>
          <p className="mt-1 text-lg font-semibold leading-tight tracking-tight text-foreground">
            {summarizeRange(draftFrom, draftTo)}
          </p>
        </div>

        <div className="px-3 pb-2 pt-3">
          <div className="mb-3 flex items-center justify-between px-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-8 text-muted-foreground hover:bg-white hover:text-[#1F2937] dark:hover:bg-muted"
              onClick={() => shiftMonth(-1)}
              aria-label="Mois précédent"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <span className="text-sm font-semibold capitalize text-foreground">
              {formatMonthYearTitle(viewYear, viewMonth)}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-8 text-muted-foreground hover:bg-white hover:text-[#1F2937] dark:hover:bg-muted"
              onClick={() => shiftMonth(1)}
              aria-label="Mois suivant"
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-y-1 px-0.5">
            {WEEK_LABELS.map((w) => (
              <div
                key={w}
                className="flex h-7 items-center justify-center text-[11px] font-medium text-muted-foreground"
              >
                {w}
              </div>
            ))}
            {grid.map((day) => {
              const ymd = formatLocalYmd(day)
              const inMonth = day.getMonth() === viewMonth
              const isToday = ymd === todayYmd
              const hasRange = !!(draftFrom && draftTo)
              const start = hasRange ? draftFrom : draftFrom && !draftTo ? draftFrom : ''
              const end = hasRange ? draftTo : ''
              const isStart = !!start && ymd === start
              const isEnd = !!end && ymd === end
              const inMiddle =
                start &&
                end &&
                compareYmd(ymd, start) > 0 &&
                compareYmd(ymd, end) < 0

              return (
                <div
                  key={ymd + String(day.getTime())}
                  className="relative flex aspect-square items-center justify-center p-0"
                >
                  <button
                    type="button"
                    disabled={!inMonth}
                    onClick={() => inMonth && handleDayClick(ymd)}
                    className={cn(
                      'relative flex size-full max-h-9 items-center justify-center rounded-none text-[13px] font-medium transition-colors',
                      !inMonth && 'pointer-events-none text-muted-foreground/35',
                      inMonth && 'text-foreground hover:z-10',
                      (inMiddle || isStart || isEnd) &&
                        inMonth &&
                        'bg-[#1F2937]/14 dark:bg-[#1F2937]/25',
                      isStart && inMonth && 'rounded-l-full',
                      isEnd && inMonth && 'rounded-r-full',
                      isStart && isEnd && inMonth && 'rounded-full',
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-8 items-center justify-center rounded-full transition-colors',
                        isToday &&
                          inMonth &&
                          !isStart &&
                          !isEnd &&
                          'ring-2 ring-[#1F2937]/50 ring-offset-2 ring-offset-[#F5F6F8] dark:ring-offset-card',
                        (isStart || isEnd) &&
                          inMonth &&
                          'bg-[#1F2937] text-primary-foreground shadow-sm dark:bg-primary',
                      )}
                    >
                      {day.getDate()}
                    </span>
                  </button>
                </div>
              )
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/90 px-3 py-3 dark:border-border">
          <div className="flex flex-wrap gap-1">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="h-7 rounded-lg px-2 text-[11px] font-semibold text-muted-foreground hover:bg-white hover:text-[#1F2937] dark:hover:bg-muted"
              onClick={() => presetLastDays(7)}
            >
              7 j.
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="h-7 rounded-lg px-2 text-[11px] font-semibold text-muted-foreground hover:bg-white hover:text-[#1F2937] dark:hover:bg-muted"
              onClick={() => presetLastDays(30)}
            >
              30 j.
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="h-7 rounded-lg px-2 text-[11px] font-semibold text-muted-foreground hover:bg-white hover:text-[#1F2937] dark:hover:bg-muted"
              onClick={() => presetLastDays(90)}
            >
              90 j.
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="h-7 rounded-lg px-2 text-[11px] font-semibold text-muted-foreground hover:bg-white hover:text-foreground dark:hover:bg-muted"
              onClick={() => commitAndClose('', '')}
            >
              Toutes
            </Button>
          </div>
          <button
            type="button"
            onClick={handleApply}
            className="text-sm font-semibold text-[#1F2937] transition-opacity hover:opacity-80 dark:text-primary"
          >
            Appliquer
          </button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
