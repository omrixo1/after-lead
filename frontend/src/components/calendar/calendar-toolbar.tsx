import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { dateInputValue } from '@/lib/calendar-event-form'
import {
  CALENDAR_COLOR_OPTIONS,
  EVENT_COLOR_CLASS,
  type EventColor,
} from '@/lib/calendar-types'
import {
  addDays,
  formatDayNumber,
  formatMonthRange,
  formatMonthShortUpper,
  formatMonthYear,
  isSameDay,
  startOfDay,
} from '@/lib/calendar-utils'
import {
  workspaceHubAddMenuPlusIconCompactClass,
  workspaceHubAddMenuTriggerCompactClass,
} from '@/lib/workspace-hub-add-menu-ui'
import { cn } from '@/lib/utils'

export type CalendarViewMode = 'week' | 'day'
export type CalendarEventTypeFilter = 'all' | 'timed' | 'allDay'

type CalendarToolbarProps = {
  viewDate: Date
  weekDays: Date[]
  viewMode: CalendarViewMode
  search: string
  colorFilters: Set<EventColor>
  typeFilter: CalendarEventTypeFilter
  activeFilterCount: number
  filteredCount: number
  totalCount: number
  tokenReady: boolean
  onViewDateChange: (date: Date) => void
  onViewModeChange: (mode: CalendarViewMode) => void
  onSearchChange: (value: string) => void
  onColorFiltersChange: (colors: Set<EventColor>) => void
  onTypeFilterChange: (filter: CalendarEventTypeFilter) => void
  onClearFilters: () => void
  onCreate: () => void
}

function MiniMonthPicker({
  anchor,
  onSelect,
}: {
  anchor: Date
  onSelect: (date: Date) => void
}) {
  const [month, setMonth] = useState(() => new Date(anchor.getFullYear(), anchor.getMonth(), 1))
  const today = startOfDay(new Date())

  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1)
    const startOffset = first.getDay() === 0 ? 6 : first.getDay() - 1
    const gridStart = addDays(first, -startOffset)
    return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i))
  }, [month])

  const monthLabel = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(month)

  return (
    <div className="w-[260px]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
          aria-label="Mois précédent"
        >
          <ChevronLeft className="size-4" />
        </Button>
        <p className="text-sm font-semibold capitalize">{monthLabel}</p>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
          aria-label="Mois suivant"
        >
          <ChevronRight className="size-4" />
        </Button>
      </div>
      <div className="mb-1 grid grid-cols-7 gap-0.5 text-center text-[10px] font-medium uppercase text-[#868C98]">
        {['lu', 'ma', 'me', 'je', 've', 'sa', 'di'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {cells.map((day) => {
          const inMonth = day.getMonth() === month.getMonth()
          const selected = isSameDay(day, anchor)
          const isToday = isSameDay(day, today)
          return (
            <button
              key={day.toISOString()}
              type="button"
              onClick={() => onSelect(startOfDay(day))}
              className={cn(
                'flex size-8 items-center justify-center rounded-full text-xs tabular-nums transition-colors',
                !inMonth && 'text-[#BDC1C6]',
                inMonth && 'text-[#3C4043] hover:bg-[#F1F3F4] dark:text-foreground dark:hover:bg-muted',
                selected && 'bg-[var(--brand-orange)] font-semibold text-white hover:bg-[var(--brand-orange)]',
                isToday && !selected && 'font-semibold text-[var(--brand-orange)] ring-1 ring-[var(--brand-orange)]/40',
              )}
            >
              {day.getDate()}
            </button>
          )
        })}
      </div>
    </div>
  )
}

type CalendarDatePopoverProps = {
  viewDate: Date
  open: boolean
  onOpenChange: (open: boolean) => void
  onViewDateChange: (date: Date) => void
  layout: 'desktop' | 'mobile'
}

function CalendarDatePopover({
  viewDate,
  open,
  onOpenChange,
  onViewDateChange,
  layout,
}: CalendarDatePopoverProps) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Choisir une date"
          aria-expanded={open}
          className={cn(
            buttonVariants({ variant: 'outline', size: 'sm' }),
            'gap-1.5 px-2.5',
          )}
        >
          <Calendar className="size-3.5 text-[#868C98]" aria-hidden />
          {layout === 'desktop' ? (
            <>
              <span className="hidden lg:inline">Choisir une date</span>
              <span className="lg:hidden">Date</span>
            </>
          ) : (
            'Date'
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="z-[100] w-auto p-3">
        <MiniMonthPicker
          anchor={viewDate}
          onSelect={(d) => {
            onViewDateChange(d)
            onOpenChange(false)
          }}
        />
        <div className="mt-3 border-t border-[#E8EAED] pt-3 dark:border-border">
          <label className="mb-1 block text-[10px] font-medium uppercase tracking-wide text-[#868C98]">
            Aller au
          </label>
          <input
            type="date"
            value={dateInputValue(viewDate)}
            onChange={(e) => {
              if (!e.target.value) return
              const [y, m, d] = e.target.value.split('-').map(Number)
              onViewDateChange(new Date(y, m - 1, d))
              onOpenChange(false)
            }}
            className="h-9 w-full rounded-lg border border-[#E8EAED] bg-white px-2 text-sm dark:border-border dark:bg-card"
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

function useIsMdUp() {
  const [isMdUp, setIsMdUp] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true,
  )

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)')
    const onChange = () => setIsMdUp(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return isMdUp
}

export function CalendarToolbar({
  viewDate,
  weekDays,
  viewMode,
  search,
  colorFilters,
  typeFilter,
  activeFilterCount,
  filteredCount,
  totalCount,
  tokenReady,
  onViewDateChange,
  onViewModeChange,
  onSearchChange,
  onColorFiltersChange,
  onTypeFilterChange,
  onClearFilters,
  onCreate,
}: CalendarToolbarProps) {
  const isMdUp = useIsMdUp()
  const [dateOpen, setDateOpen] = useState(false)

  useEffect(() => {
    setDateOpen(false)
  }, [isMdUp])
  const today = startOfDay(new Date())
  const displayDay = weekDays.find((d) => isSameDay(d, today)) ?? viewDate
  const isViewingToday = weekDays.some((d) => isSameDay(d, today))

  const shift = (delta: number) => {
    const step = viewMode === 'day' ? 1 : 7
    onViewDateChange(addDays(viewDate, delta * step))
  }

  const goToday = () => onViewDateChange(today)

  const toggleColor = (color: EventColor, checked: boolean) => {
    const next = new Set(colorFilters)
    if (checked) next.add(color)
    else next.delete(color)
    onColorFiltersChange(next)
  }

  return (
    <div className="border-b border-[#E8EAED] px-3 py-2.5 dark:border-border sm:px-4">
      {/* Desktop / tablet: single toolbar row */}
      {isMdUp ? (
      <div className="flex min-w-0 flex-nowrap items-center gap-2">
        {/* Date identity */}
        <div className="flex shrink-0 items-center gap-2.5 pr-2">
          <div className="flex size-11 shrink-0 flex-col items-center justify-center rounded-xl border border-[#E8EAED] bg-white shadow-sm dark:border-border dark:bg-card">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[#868C98]">
              {formatMonthShortUpper(displayDay)}
            </span>
            <span className="text-lg font-bold leading-none text-[#121212] dark:text-foreground">
              {formatDayNumber(displayDay)}
            </span>
          </div>
          <div className="min-w-0 max-w-[180px] lg:max-w-none">
            <p className="truncate text-sm font-semibold text-[#121212] dark:text-foreground">
              {formatMonthYear(weekDays[3])}
            </p>
            <p className="truncate text-xs text-[#6B7280] dark:text-muted-foreground">
              {formatMonthRange(weekDays)}
            </p>
          </div>
        </div>

        <div className="h-8 w-px shrink-0 bg-[#E8EAED] dark:bg-border" aria-hidden />

        {/* Navigation */}
        <div className="flex shrink-0 items-center gap-1">
          <Button type="button" variant="outline" size="icon-sm" onClick={() => shift(-1)} aria-label="Période précédente">
            <ChevronLeft className="size-4" />
          </Button>

          <CalendarDatePopover
            viewDate={viewDate}
            open={dateOpen}
            onOpenChange={setDateOpen}
            onViewDateChange={onViewDateChange}
            layout="desktop"
          />

          <Button type="button" variant="outline" size="icon-sm" onClick={() => shift(1)} aria-label="Période suivante">
            <ChevronRight className="size-4" />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={goToday}
            disabled={isViewingToday && isSameDay(viewDate, today)}
            className="ml-0.5"
          >
            Aujourd&apos;hui
          </Button>
        </div>

        <div className="min-w-2 flex-1" />

        {/* Search + filters + view + create — one line */}
        <div className="flex shrink-0 flex-nowrap items-center gap-1.5">
          <div className="relative w-[140px] lg:w-[180px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#868C98]" aria-hidden />
            <input
              type="search"
              placeholder="Rechercher"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className={cn(
                'h-8 w-full rounded-lg border border-[#E8EAED] bg-white pl-8 pr-2 text-xs outline-none',
                'placeholder:text-[#868C98] focus:border-[var(--brand-orange)]/40 focus:ring-2 focus:ring-[var(--brand-orange)]/10',
                'dark:border-border dark:bg-card',
              )}
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="gap-1.5 px-2.5">
                <Filter className="size-3.5" aria-hidden />
                Filtres
                {activeFilterCount > 0 ? (
                  <span className="flex size-4 items-center justify-center rounded-full bg-[var(--brand-orange)] text-[10px] font-bold text-white">
                    {activeFilterCount}
                  </span>
                ) : null}
                <ChevronDown className="size-3 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Type d&apos;événement</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={typeFilter}
                onValueChange={(v) => onTypeFilterChange(v as CalendarEventTypeFilter)}
              >
                <DropdownMenuRadioItem value="all">Tous</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="timed">Créneaux horaires</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="allDay">Journée entière</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Couleurs</DropdownMenuLabel>
              {CALENDAR_COLOR_OPTIONS.map((opt) => (
                <DropdownMenuCheckboxItem
                  key={opt.id}
                  checked={colorFilters.has(opt.id)}
                  onCheckedChange={(checked) => toggleColor(opt.id, checked === true)}
                >
                  <span className={cn('mr-2 inline-block size-2.5 rounded-full', EVENT_COLOR_CLASS[opt.id].dot)} />
                  {opt.label}
                </DropdownMenuCheckboxItem>
              ))}
              {activeFilterCount > 0 ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={onClearFilters}>Réinitialiser les filtres</DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="flex shrink-0 items-center rounded-lg border border-[#E8EAED] bg-[#FAFBFC] p-0.5 dark:border-border dark:bg-muted/30">
            <button
              type="button"
              onClick={() => onViewModeChange('week')}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                viewMode === 'week'
                  ? 'bg-white text-[#121212] shadow-sm dark:bg-card dark:text-foreground'
                  : 'text-[#525866] hover:text-[#121212] dark:text-muted-foreground',
              )}
            >
              Semaine
            </button>
            <button
              type="button"
              onClick={() => onViewModeChange('day')}
              className={cn(
                'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                viewMode === 'day'
                  ? 'bg-white text-[#121212] shadow-sm dark:bg-card dark:text-foreground'
                  : 'text-[#525866] hover:text-[#121212] dark:text-muted-foreground',
              )}
            >
              Jour
            </button>
          </div>

          <button
            type="button"
            className={workspaceHubAddMenuTriggerCompactClass()}
            onClick={onCreate}
            disabled={!tokenReady}
            aria-label="Ajouter un événement"
          >
            <Plus className={workspaceHubAddMenuPlusIconCompactClass} aria-hidden />
          </button>
        </div>
      </div>
      ) : (
      /* Mobile: compact 2-row */
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex size-10 shrink-0 flex-col items-center justify-center rounded-lg border border-[#E8EAED] bg-white dark:border-border dark:bg-card">
              <span className="text-[8px] font-bold uppercase text-[#868C98]">{formatMonthShortUpper(viewDate)}</span>
              <span className="text-base font-bold leading-none">{formatDayNumber(viewDate)}</span>
            </div>
            <p className="truncate text-sm font-semibold">{formatMonthYear(viewDate)}</p>
          </div>
          <button
            type="button"
            className={workspaceHubAddMenuTriggerCompactClass()}
            onClick={onCreate}
            disabled={!tokenReady}
            aria-label="Ajouter un événement"
          >
            <Plus className={workspaceHubAddMenuPlusIconCompactClass} aria-hidden />
          </button>
        </div>
        <div className="flex flex-nowrap items-center gap-1 overflow-x-auto pb-0.5">
          <Button type="button" variant="outline" size="icon-sm" onClick={() => shift(-1)}>
            <ChevronLeft className="size-4" />
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={goToday}>
            Aujourd&apos;hui
          </Button>
          <Button type="button" variant="outline" size="icon-sm" onClick={() => shift(1)}>
            <ChevronRight className="size-4" />
          </Button>
          <CalendarDatePopover
            viewDate={viewDate}
            open={dateOpen}
            onOpenChange={setDateOpen}
            onViewDateChange={onViewDateChange}
            layout="mobile"
          />
          <div className="flex rounded-lg border border-[#E8EAED] p-0.5 dark:border-border">
            <button type="button" onClick={() => onViewModeChange('week')} className={cn('rounded px-2 py-1 text-xs font-medium', viewMode === 'week' ? 'bg-[#121212] text-white' : 'text-[#525866]')}>Sem.</button>
            <button type="button" onClick={() => onViewModeChange('day')} className={cn('rounded px-2 py-1 text-xs font-medium', viewMode === 'day' ? 'bg-[#121212] text-white' : 'text-[#525866]')}>Jour</button>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="sm" className="gap-1">
                <Filter className="size-3.5" />
                {activeFilterCount > 0 ? `(${activeFilterCount})` : null}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Type</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={typeFilter} onValueChange={(v) => onTypeFilterChange(v as CalendarEventTypeFilter)}>
                <DropdownMenuRadioItem value="all">Tous</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="timed">Horaires</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="allDay">Journée entière</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Couleurs</DropdownMenuLabel>
              {CALENDAR_COLOR_OPTIONS.map((opt) => (
                <DropdownMenuCheckboxItem key={opt.id} checked={colorFilters.has(opt.id)} onCheckedChange={(c) => toggleColor(opt.id, c === true)}>
                  <span className={cn('mr-2 inline-block size-2.5 rounded-full', EVENT_COLOR_CLASS[opt.id].dot)} />
                  {opt.label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[#868C98]" />
          <input
            type="search"
            placeholder="Rechercher un événement…"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="h-8 w-full rounded-lg border border-[#E8EAED] bg-white pl-8 pr-8 text-xs outline-none dark:border-border dark:bg-card"
          />
          {search ? (
            <button type="button" onClick={() => onSearchChange('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-[#868C98]" aria-label="Effacer">
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>
      )}

      {/* Active filters strip */}
      {(activeFilterCount > 0 || search.trim()) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[#E8EAED]/80 pt-2 dark:border-border">
          <span className="text-[10px] font-medium uppercase tracking-wide text-[#868C98]">
            {filteredCount}/{totalCount} événement{totalCount !== 1 ? 's' : ''}
          </span>
          {search.trim() ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#F1F3F4] px-2 py-0.5 text-[10px] font-medium dark:bg-muted">
              « {search.trim()} »
              <button type="button" onClick={() => onSearchChange('')} aria-label="Retirer recherche">
                <X className="size-3" />
              </button>
            </span>
          ) : null}
          {typeFilter !== 'all' ? (
            <span className="rounded-full bg-[#F1F3F4] px-2 py-0.5 text-[10px] font-medium dark:bg-muted">
              {typeFilter === 'timed' ? 'Créneaux horaires' : 'Journée entière'}
            </span>
          ) : null}
          {colorFilters.size > 0 ? (
            <span className="rounded-full bg-[#F1F3F4] px-2 py-0.5 text-[10px] font-medium dark:bg-muted">
              {colorFilters.size} couleur{colorFilters.size > 1 ? 's' : ''}
            </span>
          ) : null}
          {activeFilterCount > 0 || search.trim() ? (
            <button type="button" onClick={onClearFilters} className="text-[10px] font-medium text-[var(--brand-orange)] hover:underline">
              Tout effacer
            </button>
          ) : null}
        </div>
      )}
    </div>
  )
}

export function calendarFocusDayIndex(viewDate: Date, weekDays: Date[], viewMode: CalendarViewMode): number | null {
  if (viewMode !== 'day') return null
  const idx = weekDays.findIndex((d) => isSameDay(d, viewDate))
  return idx >= 0 ? idx : 0
}
