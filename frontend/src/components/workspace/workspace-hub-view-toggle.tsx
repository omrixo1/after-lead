import { AlignJustify, LayoutGrid, List } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  WORKSPACE_HUB_VIEW_LABELS,
  WORKSPACE_HUB_VIEW_MODES,
  type WorkspaceHubViewMode,
} from '@/lib/workspace-hub-view'
import { cn } from '@/lib/utils'

type WorkspaceHubViewToggleProps = {
  value: WorkspaceHubViewMode
  onChange: (mode: WorkspaceHubViewMode) => void
  className?: string
}

const ICONS = {
  grid: LayoutGrid,
  list: List,
  compact: AlignJustify,
} as const

export function WorkspaceHubViewToggle({ value, onChange, className }: WorkspaceHubViewToggleProps) {
  return (
    <div
      role="group"
      aria-label="Mode d’affichage"
      className={cn(
        'inline-flex shrink-0 items-center rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]/90 p-0.5',
        'dark:border-border dark:bg-muted/30',
        className,
      )}
    >
      {WORKSPACE_HUB_VIEW_MODES.map((mode) => {
        const Icon = ICONS[mode]
        const active = value === mode
        return (
          <Button
            key={mode}
            type="button"
            variant="ghost"
            size="icon-sm"
            className={cn(
              'size-8 rounded-md',
              active
                ? 'bg-white text-[#1F2937] shadow-sm dark:bg-card dark:text-foreground'
                : 'text-[#6B7280] hover:text-foreground dark:text-muted-foreground',
            )}
            aria-label={WORKSPACE_HUB_VIEW_LABELS[mode]}
            aria-pressed={active}
            title={WORKSPACE_HUB_VIEW_LABELS[mode]}
            onClick={() => onChange(mode)}
          >
            <Icon className="size-4" strokeWidth={active ? 2 : 1.75} aria-hidden />
          </Button>
        )
      })}
    </div>
  )
}
