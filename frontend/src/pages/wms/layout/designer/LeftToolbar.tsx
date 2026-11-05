import type { ReactNode } from 'react'
import {
  Box,
  Columns2,
  DoorOpen,
  Hand,
  Hexagon,
  MapPin,
  MousePointer2,
  Package,
  Pentagon,
  Ruler,
  Square,
  BrickWall,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { DESIGNER_TOOLS, type DesignerTool } from '@/pages/wms/layout/designer/tools'

const ICONS: Record<DesignerTool, ReactNode> = {
  select: <MousePointer2 className="size-4" />,
  pan: <Hand className="size-4" />,
  room: <Pentagon className="size-4" />,
  wall: <BrickWall className="size-4" />,
  area_rect: <Box className="size-4" />,
  area_poly: <Hexagon className="size-4" />,
  rack: <Columns2 className="size-4" />,
  pallet_rack: <Columns2 className="size-4" />,
  bulk: <Package className="size-4" />,
  bin_wall: <Square className="size-4" />,
  door: <DoorOpen className="size-4" />,
  column: <Square className="size-4" />,
  entrance: <MapPin className="size-4" />,
  measure: <Ruler className="size-4" />,
}

export function LeftToolbar({
  tool,
  onTool,
  disabled,
}: {
  tool: DesignerTool
  onTool: (t: DesignerTool) => void
  disabled?: boolean
}) {
  const groups = ['nav', 'draw', 'storage', 'structure', 'measure'] as const
  return (
    <aside className="flex w-11 shrink-0 flex-col items-center gap-1 border-e border-[var(--settings-border)] bg-[var(--card-bg)] py-2">
      {groups.map((g, gi) => {
        const items = DESIGNER_TOOLS.filter((t) => t.group === g)
        if (!items.length) return null
        return (
          <div key={g} className={cn('flex flex-col items-center gap-0.5', gi > 0 && 'mt-1 border-t border-[var(--settings-border)] pt-1')}>
            {items.map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={disabled}
                title={`${t.label}${t.shortcut ? ` (${t.shortcut})` : ''}`}
                onClick={() => onTool(t.id)}
                className={cn(
                  'flex size-8 items-center justify-center rounded-md text-[var(--settings-body)] transition hover:bg-[var(--settings-hover)] hover:text-[var(--settings-title)] disabled:opacity-40',
                  tool === t.id &&
                    'bg-[var(--settings-primary-soft)] text-[var(--settings-title)] ring-1 ring-[var(--brand-accent,#f05a28)]/40',
                )}
              >
                {ICONS[t.id]}
              </button>
            ))}
          </div>
        )
      })}
    </aside>
  )
}
