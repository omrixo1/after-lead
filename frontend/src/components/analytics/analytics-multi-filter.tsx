import { ChevronDown } from 'lucide-react'
import { useMemo } from 'react'

import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export type AnalyticsMultiFilterOption = {
  value: string
  label: string
  hint?: string
}

type AnalyticsMultiFilterProps = {
  label: string
  options: AnalyticsMultiFilterOption[]
  selected: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
  disabledTooltip?: string
  emptyLabel?: string
  loading?: boolean
  className?: string
  /** Masque le libellé visible — conservé pour l’accessibilité. */
  compact?: boolean
}

export function AnalyticsMultiFilter({
  label,
  options,
  selected,
  onChange,
  disabled = false,
  disabledTooltip,
  emptyLabel = 'Tous',
  loading = false,
  className,
  compact = false,
}: AnalyticsMultiFilterProps) {
  const summary = useMemo(() => {
    if (selected.length === 0) return emptyLabel
    if (selected.length === 1) {
      const opt = options.find((o) => o.value === selected[0])
      return opt?.label ?? selected[0]
    }
    return `${selected.length} sélectionnés`
  }, [selected, options, emptyLabel])

  const trigger = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={disabled || loading}
      className={cn(
        'h-7 max-w-[10rem] justify-between gap-1 rounded-md px-2 text-xs font-normal',
        compact && 'max-w-[8.5rem]',
        className,
      )}
    >
      <span className="truncate">
        {compact ? (
          <span className="font-medium text-foreground">{loading ? '…' : summary}</span>
        ) : (
          <>
            <span className="text-muted-foreground">{label}</span>{' '}
            <span className="font-medium text-foreground">{loading ? '…' : summary}</span>
          </>
        )}
      </span>
      <ChevronDown className="size-3 shrink-0 opacity-60" aria-hidden />
    </Button>
  )

  return (
    <Popover>
      {disabled && disabledTooltip ? (
        <Tooltip delayDuration={0}>
          <TooltipTrigger asChild>
            <span className="inline-flex" aria-label={label}>
              {trigger}
            </span>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="max-w-xs text-xs">
            {disabledTooltip}
          </TooltipContent>
        </Tooltip>
      ) : (
        <PopoverTrigger asChild aria-label={compact ? label : undefined}>
          {trigger}
        </PopoverTrigger>
      )}
      <PopoverContent align="start" className="w-72 p-2">
        <div className="max-h-[min(320px,50vh)] space-y-0.5 overflow-y-auto">
          {options.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">Aucune option sur cette période.</p>
          ) : (
            options.map((opt) => {
              const checked = selected.includes(opt.value)
              return (
                <label
                  key={opt.value}
                  className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-muted/60"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => {
                      if (e.target.checked) onChange([...selected, opt.value])
                      else onChange(selected.filter((s) => s !== opt.value))
                    }}
                    className="mt-0.5 size-3.5 shrink-0 rounded border border-input accent-[var(--brand-orange)]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">{opt.label}</span>
                    {opt.hint ? (
                      <span className="block truncate text-[10px] text-muted-foreground">{opt.hint}</span>
                    ) : null}
                  </span>
                </label>
              )
            })
          )}
        </div>
        {selected.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-2 h-7 w-full text-xs"
            onClick={() => onChange([])}
          >
            Réinitialiser
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
