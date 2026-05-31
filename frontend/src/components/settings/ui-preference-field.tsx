import { ChevronDown } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS,
  TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS,
} from '@/lib/toolbar-dropdown-ui'
import { cn } from '@/lib/utils'

export type UiPreferenceOption<T extends string> = {
  value: T
  label: string
}

type UiPreferenceFieldProps<T extends string> = {
  label: string
  icon?: LucideIcon
  value: T
  options: readonly UiPreferenceOption<T>[]
  disabled?: boolean
  onValueChange: (value: T) => void
}

function settingsPreferenceTriggerClass(disabled: boolean) {
  return cn(
    'flex h-9 w-full items-center justify-between gap-2 rounded-lg border px-3 text-left text-sm font-medium shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-background dark:text-foreground dark:hover:border-primary/30',
    disabled && 'pointer-events-none opacity-50',
  )
}

export function UiPreferenceField<T extends string>({
  label,
  icon: Icon,
  value,
  options,
  disabled,
  onValueChange,
}: UiPreferenceFieldProps<T>) {
  const selectedLabel = options.find((o) => o.value === value)?.label ?? value

  return (
    <div className="space-y-1.5">
      <span className="flex items-center gap-1.5 text-xs font-medium text-[#1F2937] dark:text-foreground">
        {Icon ? <Icon className="size-3.5 text-[#6B7280]" aria-hidden /> : null}
        {label}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className={settingsPreferenceTriggerClass(Boolean(disabled))}
            aria-label={label}
          >
            <span className="min-w-0 truncate">{selectedLabel}</span>
            <ChevronDown className="size-4 shrink-0 opacity-70" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className={cn(
            'w-[var(--radix-dropdown-menu-trigger-width)] min-w-[12rem]',
            TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS,
          )}
        >
          <DropdownMenuRadioGroup value={value} onValueChange={(v) => onValueChange(v as T)}>
            {options.map((option) => (
              <DropdownMenuRadioItem
                key={option.value}
                value={option.value}
                className={TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS}
              >
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
