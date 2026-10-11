import { Dialog as DialogPrimitive } from 'radix-ui'
import { Minus, Plus, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

const GRID_COLS = 8
const GRID_ROWS = 6
const MIN_DIM = 1
const MAX_ROWS = 50
const MAX_COLS = 20

const PRESETS: { cols: number; rows: number; label: string }[] = [
  { cols: 3, rows: 3, label: '3×3' },
  { cols: 4, rows: 4, label: '4×4' },
  { cols: 5, rows: 4, label: '5×4' },
]

export type IdeaDumpInsertTableOptions = {
  rows: number
  cols: number
  withHeaderRow: boolean
}

type IdeaDumpInsertTableDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onInsert: (options: IdeaDumpInsertTableOptions) => void
}

function clampDim(value: number, max: number): number {
  if (!Number.isFinite(value)) return MIN_DIM
  return Math.min(max, Math.max(MIN_DIM, Math.floor(value)))
}

export function IdeaDumpInsertTableDialog({
  open,
  onOpenChange,
  onInsert,
}: IdeaDumpInsertTableDialogProps) {
  const [cols, setCols] = useState(3)
  const [rows, setRows] = useState(3)
  const [withHeaderRow, setWithHeaderRow] = useState(true)
  const [hoverCols, setHoverCols] = useState(0)
  const [hoverRows, setHoverRows] = useState(0)

  useEffect(() => {
    if (!open) return
    setCols(3)
    setRows(3)
    setWithHeaderRow(true)
    setHoverCols(0)
    setHoverRows(0)
  }, [open])

  const previewCols = hoverCols || cols
  const previewRows = hoverRows || rows

  function setSize(c: number, r: number) {
    setCols(clampDim(c, MAX_COLS))
    setRows(clampDim(r, MAX_ROWS))
    setHoverCols(0)
    setHoverRows(0)
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    onInsert({
      rows: clampDim(rows, MAX_ROWS),
      cols: clampDim(cols, MAX_COLS),
      withHeaderRow,
    })
    onOpenChange(false)
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-[min(360px,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2',
            'rounded-2xl border border-[#E8EAED]/80 bg-white p-0 shadow-2xl outline-none dark:border-border dark:bg-card',
          )}
        >
          <form onSubmit={handleSubmit} className="flex flex-col">
            <div className="flex items-center justify-between border-b border-[#F0F1F3] px-4 py-3 dark:border-border">
              <DialogPrimitive.Title className="text-sm font-semibold text-[#121212] dark:text-foreground">
                Insérer un tableau
              </DialogPrimitive.Title>
              <DialogPrimitive.Close asChild>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Fermer">
                  <X className="size-4" />
                </Button>
              </DialogPrimitive.Close>
            </div>

            <DialogPrimitive.Description className="sr-only">
              Choisissez la taille du tableau.
            </DialogPrimitive.Description>

            <div className="space-y-4 px-4 py-4">
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p) => {
                  const active = cols === p.cols && rows === p.rows
                  return (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setSize(p.cols, p.rows)}
                      className={cn(
                        'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                        active
                          ? 'border-[#1F2937] bg-[#1F2937] text-white dark:border-foreground dark:bg-foreground'
                          : 'border-[#E8EAED] bg-[#FAFBFC] text-[#374151] hover:bg-[#F3F4F6] dark:border-border dark:bg-muted/30 dark:text-foreground',
                      )}
                    >
                      {p.label}
                    </button>
                  )
                })}
              </div>

              <div className="flex flex-col items-center gap-3">
                <p className="text-lg font-semibold tabular-nums text-[#121212] dark:text-foreground">
                  {previewCols}
                  <span className="mx-1.5 font-normal text-[#9CA3AF]">×</span>
                  {previewRows}
                </p>

                <TableSizeGrid
                  previewCols={previewCols}
                  previewRows={previewRows}
                  onHover={(c, r) => {
                    setHoverCols(c)
                    setHoverRows(r)
                  }}
                  onHoverEnd={() => {
                    setHoverCols(0)
                    setHoverRows(0)
                  }}
                  onSelect={setSize}
                />
              </div>

              <div className="flex items-center justify-center gap-3 rounded-lg bg-[#FAFBFC] px-3 py-2.5 dark:bg-muted/25">
                <CompactStepper
                  label="Col."
                  value={cols}
                  max={MAX_COLS}
                  onChange={(n) => setCols(n)}
                />
                <span className="text-[#D1D5DB]" aria-hidden>
                  ×
                </span>
                <CompactStepper
                  label="Lig."
                  value={rows}
                  max={MAX_ROWS}
                  onChange={(n) => setRows(n)}
                />
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={withHeaderRow}
                onClick={() => setWithHeaderRow((v) => !v)}
                className={cn(
                  'flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition-colors',
                  withHeaderRow
                    ? 'border-[#1F2937]/15 bg-[#F5F6F8] dark:border-border dark:bg-muted/40'
                    : 'border-[#E8EAED] bg-white hover:bg-[#FAFBFC] dark:border-border dark:bg-card',
                )}
              >
                <span className="text-[#374151] dark:text-foreground">Ligne d&apos;en-tête</span>
                <span
                  className={cn(
                    'relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors',
                    withHeaderRow ? 'bg-[#1F2937] dark:bg-foreground' : 'bg-[#D1D5DB]',
                  )}
                >
                  <span
                    className={cn(
                      'absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform',
                      withHeaderRow ? 'left-[18px]' : 'left-0.5',
                    )}
                  />
                </span>
              </button>
            </div>

            <div className="flex justify-end gap-2 border-t border-[#F0F1F3] px-4 py-3 dark:border-border">
              <Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                Annuler
              </Button>
              <Button type="submit" size="sm" className={cn(academyPrimarySolidButtonClass)}>
                Insérer
              </Button>
            </div>
          </form>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function TableSizeGrid({
  previewCols,
  previewRows,
  onHover,
  onHoverEnd,
  onSelect,
}: {
  previewCols: number
  previewRows: number
  onHover: (cols: number, rows: number) => void
  onHoverEnd: () => void
  onSelect: (cols: number, rows: number) => void
}) {
  return (
    <div
      className="rounded-lg border border-[#E8EAED] bg-white p-2.5 dark:border-border dark:bg-card"
      onMouseLeave={onHoverEnd}
    >
      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${GRID_COLS}, 1.25rem)` }}
      >
        {Array.from({ length: GRID_ROWS }, (_, rowIdx) =>
          Array.from({ length: GRID_COLS }, (_, colIdx) => {
            const c = colIdx + 1
            const r = rowIdx + 1
            const active = c <= previewCols && r <= previewRows
            return (
              <button
                key={`${r}-${c}`}
                type="button"
                className={cn(
                  'size-5 rounded-sm border transition-colors',
                  active
                    ? 'border-[#1F2937]/40 bg-[#1F2937] dark:border-foreground/40 dark:bg-foreground'
                    : 'border-[#E5E7EB] bg-[#F9FAFB] hover:border-[#9CA3AF] hover:bg-[#F3F4F6] dark:border-border dark:bg-muted/40',
                )}
                aria-label={`${c} par ${r}`}
                onMouseEnter={() => onHover(c, r)}
                onClick={() => onSelect(c, r)}
              />
            )
          }),
        )}
      </div>
      <p className="mt-2 text-center text-[10px] text-[#9CA3AF]">
        Survolez ou cliquez pour choisir
      </p>
    </div>
  )
}

function CompactStepper({
  label,
  value,
  max,
  onChange,
}: {
  label: string
  value: number
  max: number
  onChange: (n: number) => void
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-7 text-[10px] font-medium uppercase tracking-wide text-[#9CA3AF]">
        {label}
      </span>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        className="size-7"
        disabled={value <= MIN_DIM}
        onClick={() => onChange(clampDim(value - 1, max))}
        aria-label={`Moins ${label}`}
      >
        <Minus className="size-3" />
      </Button>
      <Input
        type="number"
        min={MIN_DIM}
        max={max}
        value={value}
        onChange={(e) => onChange(clampDim(Number(e.target.value), max))}
        className="h-7 w-11 px-1 text-center text-sm tabular-nums"
        aria-label={label === 'Col.' ? 'Colonnes' : 'Lignes'}
      />
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        className="size-7"
        disabled={value >= max}
        onClick={() => onChange(clampDim(value + 1, max))}
        aria-label={`Plus ${label}`}
      >
        <Plus className="size-3" />
      </Button>
    </div>
  )
}
