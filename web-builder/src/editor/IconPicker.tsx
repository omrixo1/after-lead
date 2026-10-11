import type { LucideIcon } from 'lucide-react'

import { cn } from '@/lib/utils'

type IconPickerOption<T extends string> = {
  value: T
  label: string
  Icon: LucideIcon
}

type IconPickerProps<T extends string> = {
  value: T
  options: IconPickerOption<T>[]
  onChange: (value: T) => void
  columns?: 3 | 4 | 5
}

export function IconPicker<T extends string>({
  value,
  options,
  onChange,
  columns = 4,
}: IconPickerProps<T>) {
  const gridClass =
    columns === 3
      ? 'grid-cols-3'
      : columns === 5
        ? 'grid-cols-5'
        : 'grid-cols-4'

  return (
    <div className={cn('grid gap-1.5', gridClass)}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          title={opt.label}
          className={cn(
            'flex items-center justify-center rounded-lg border p-2.5 transition-colors',
            value === opt.value
              ? 'border-primary bg-primary/10 text-foreground'
              : 'border-transparent bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground',
          )}
          onClick={() => onChange(opt.value)}
        >
          <opt.Icon className="size-5" strokeWidth={1.75} />
        </button>
      ))}
    </div>
  )
}
