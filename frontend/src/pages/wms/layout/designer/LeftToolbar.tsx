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

import { useI18n } from '@/lib/i18n'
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
  const { t } = useI18n()
  const groups = ['nav', 'draw', 'storage', 'structure', 'measure'] as const
  return (
    <aside className="wms-floating wms-floating--tools" aria-label={t('wms.layout.shortcuts')}>
      {groups.map((g, gi) => {
        const items = DESIGNER_TOOLS.filter((x) => x.group === g)
        if (!items.length) return null
        return (
          <div
            key={g}
            className={cn(
              'flex flex-col items-center gap-0.5',
              gi > 0 && 'mt-1 border-t border-[var(--wms-panel-border)] pt-1',
            )}
          >
            {items.map((tdef) => {
              const label = t(tdef.labelKey)
              return (
                <button
                  key={tdef.id}
                  type="button"
                  disabled={disabled}
                  title={`${label}${tdef.shortcut ? ` (${tdef.shortcut})` : ''}`}
                  onClick={() => onTool(tdef.id)}
                  className={cn('wms-tool-btn disabled:opacity-40', tool === tdef.id && 'is-active')}
                >
                  {ICONS[tdef.id]}
                </button>
              )
            })}
          </div>
        )
      })}
    </aside>
  )
}
