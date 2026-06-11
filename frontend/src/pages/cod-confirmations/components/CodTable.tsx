import type { ReactNode } from 'react'

import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  COD_COLUMN_META,
  type CodColumnId,
} from '@/lib/cod-table-column-layout'
import { codColumnTextAlign, isCodColumnId } from '@/pages/cod-confirmations/lib/cod-labels'
import { cn } from '@/lib/utils'

export type CodTableProps = {
  visibleColumnOrder: CodColumnId[]
  widthOf: (colId: CodColumnId) => number
  allDisplayedSelected: boolean
  onSelectAllDisplayed: (selected: boolean) => void
  draggingColumnId: CodColumnId | null
  onDraggingColumnIdChange: (colId: CodColumnId | null) => void
  dragOverColumnId: CodColumnId | null
  onDragOverColumnIdChange: (colId: CodColumnId | null) => void
  onMoveColumn: (from: CodColumnId, to: CodColumnId) => void
  onBeginResize: (colId: CodColumnId, clientX: number) => void
  onClearColumnWidth: (colId: CodColumnId) => void
  children: ReactNode
}

export function CodTable({
  visibleColumnOrder,
  widthOf,
  allDisplayedSelected,
  onSelectAllDisplayed,
  draggingColumnId,
  onDraggingColumnIdChange,
  dragOverColumnId,
  onDragOverColumnIdChange,
  onMoveColumn,
  onBeginResize,
  onClearColumnWidth,
  children,
}: CodTableProps) {
  return (
    <div className="overflow-x-auto rounded-lg ring-1 ring-slate-900/[0.06] dark:ring-border">
      <Table className="w-full table-fixed text-xs">
        <TableHeader>
          <TableRow className="group/cod-head border-b border-slate-200/90 bg-slate-50/90 hover:bg-slate-50/90 dark:border-border dark:bg-muted/35 dark:hover:bg-muted/35">
            <TableHead className="w-10 px-2 text-center">
              <input
                type="checkbox"
                aria-label="Selectionner toutes les commandes"
                className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                checked={allDisplayedSelected}
                onChange={(e) => {
                  onSelectAllDisplayed(e.currentTarget.checked)
                }}
              />
            </TableHead>
            {visibleColumnOrder.map((colId) => {
              const meta = COD_COLUMN_META[colId]
              const colAlign = codColumnTextAlign(colId)
              const w = widthOf(colId)
              const isDragging = draggingColumnId === colId
              const isDropTarget =
                dragOverColumnId === colId &&
                draggingColumnId !== null &&
                draggingColumnId !== colId
              return (
                <TableHead
                  key={colId}
                  scope="col"
                  style={{
                    width: w,
                    minWidth: meta.minWidth,
                    maxWidth: meta.maxWidth,
                  }}
                  className={cn(
                    'relative min-h-9 h-auto min-w-0 px-1.5 py-1.5 align-middle text-xs font-semibold leading-none text-slate-600 transition-[opacity,box-shadow,background-color] duration-150 dark:text-muted-foreground [&:has([role=checkbox])]:pr-0',
                    isDragging && 'opacity-45',
                    isDropTarget &&
                      'bg-primary/[0.06] ring-2 ring-inset ring-primary/35 dark:bg-primary/10',
                  )}
                  onDragOver={(e) => {
                    e.preventDefault()
                    e.dataTransfer.dropEffect = 'move'
                    onDragOverColumnIdChange(colId)
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    onDragOverColumnIdChange(null)
                    onDraggingColumnIdChange(null)
                    const raw =
                      e.dataTransfer.getData('application/x-cod-column') ||
                      e.dataTransfer.getData('text/plain')
                    if (!isCodColumnId(raw)) return
                    onMoveColumn(raw, colId)
                  }}
                >
                  <div className="flex min-h-9 w-full min-w-0 items-stretch gap-0">
                    <div
                      className={cn(
                        'flex min-h-0 min-w-0 flex-1 items-center',
                        colAlign === 'right' && 'justify-end text-right tabular-nums',
                        colAlign === 'center' && 'justify-center text-center',
                        colAlign === 'left' && 'justify-start text-left',
                      )}
                    >
                      <Tooltip>
                        <TooltipTrigger asChild>
                          {colId === 'orderTotal' ? (
                            <span
                              draggable
                              onDragStart={(e) => {
                                onDraggingColumnIdChange(colId)
                                e.dataTransfer.setData('application/x-cod-column', colId)
                                e.dataTransfer.setData('text/plain', colId)
                                e.dataTransfer.effectAllowed = 'move'
                              }}
                              onDragEnd={() => {
                                onDraggingColumnIdChange(null)
                                onDragOverColumnIdChange(null)
                              }}
                              className={cn(
                                'inline-flex max-w-full cursor-grab touch-none flex-row flex-nowrap items-baseline justify-end gap-1 rounded px-0.5 -mx-0.5 select-none active:cursor-grabbing',
                                'hover:bg-slate-200/70 dark:hover:bg-muted/70',
                              )}
                              aria-label="Glisser le titre pour réorganiser la colonne « Montant (TND) »"
                            >
                              <span className="truncate text-[13px] font-semibold tracking-tight text-slate-800 dark:text-foreground">
                                {meta.label}
                              </span>
                              <span className="text-[10px] font-medium leading-none text-muted-foreground">
                                (TND)
                              </span>
                            </span>
                          ) : (
                            <span
                              draggable
                              onDragStart={(e) => {
                                onDraggingColumnIdChange(colId)
                                e.dataTransfer.setData('application/x-cod-column', colId)
                                e.dataTransfer.setData('text/plain', colId)
                                e.dataTransfer.effectAllowed = 'move'
                              }}
                              onDragEnd={() => {
                                onDraggingColumnIdChange(null)
                                onDragOverColumnIdChange(null)
                              }}
                              className={cn(
                                'block max-w-full truncate text-[13px] font-semibold tracking-tight text-slate-800 dark:text-foreground',
                                'cursor-grab touch-none select-none rounded px-0.5 -mx-0.5 active:cursor-grabbing',
                                'hover:bg-slate-200/70 dark:hover:bg-muted/70',
                              )}
                              aria-label={`Glisser le titre pour réorganiser la colonne « ${meta.label} »`}
                            >
                              {meta.label}
                            </span>
                          )}
                        </TooltipTrigger>
                        <TooltipContent side="bottom" className="max-w-[216px]">
                          Glisser le titre pour déplacer la colonne. Bord droit : redimensionner.
                        </TooltipContent>
                      </Tooltip>
                    </div>
                    <div className="flex min-h-9 w-3 shrink-0 items-stretch justify-end self-stretch">
                      <div
                        title="Glisser pour redimensionner · double-clic : largeur par défaut"
                        className="z-10 min-h-9 w-3 shrink-0 cursor-col-resize touch-none select-none rounded-sm hover:bg-[#1F2937]/12 dark:hover:bg-primary/20"
                        onMouseDown={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          if (e.detail > 1) return
                          onBeginResize(colId, e.clientX)
                        }}
                        onDoubleClick={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          onClearColumnWidth(colId)
                        }}
                        aria-hidden
                      />
                    </div>
                  </div>
                </TableHead>
              )
            })}
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </div>
  )
}
