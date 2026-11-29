import { useState, type FormEvent } from 'react'
import type { StructureBinFill, StructureRowFill } from '@afterlead/shared'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

import { FILL_BAR, FILL_LABEL, structureErrorMessage } from './structure-utils'

export function FillBar({
  fill,
  percent,
  className,
}: {
  fill: StructureRowFill
  percent: number
  className?: string
}) {
  const { t } = useI18n()
  return (
    <div
      className={cn('flex items-center gap-2', className)}
      title={`${t(FILL_LABEL[fill])} · ${percent}%`}
    >
      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/[0.08]">
        <div
          className={cn('h-full rounded-full transition-[width] duration-300 ease-out', FILL_BAR[fill])}
          style={{ width: `${fill === 'empty' ? 0 : Math.max(4, percent)}%` }}
        />
      </div>
      <span className="w-9 text-end text-[11px] tabular-nums text-neutral-500">{percent}%</span>
    </div>
  )
}

export function FillDot({ fill }: { fill: StructureBinFill }) {
  return <span className={cn('inline-block size-2 shrink-0 rounded-full', FILL_BAR[fill])} />
}

type PromptProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  label: string
  initialValue: string
  type?: 'text' | 'number'
  min?: number
  max?: number
  maxLength?: number
  submitLabel: string
  onSubmit: (value: string) => Promise<void>
  transform?: (value: string) => string
}

/** Small one-field dialog (rename, add bins, …). */
export function PromptDialog({ open, onOpenChange, ...rest }: PromptProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        {/* Remounts on every open, so the field starts from `initialValue`. */}
        {open ? <PromptForm onOpenChange={onOpenChange} {...rest} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function PromptForm({
  onOpenChange,
  title,
  description,
  label,
  initialValue,
  type = 'text',
  min,
  max,
  maxLength,
  submitLabel,
  onSubmit,
  transform,
}: Omit<PromptProps, 'open'>) {
  const { t } = useI18n()
  const [value, setValue] = useState(initialValue)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!value.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(value.trim())
      onOpenChange(false)
    } catch (err) {
      setError(structureErrorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4">
      <DialogHeader className="px-5 pt-5">
        <DialogTitle>{title}</DialogTitle>
        {description ? <DialogDescription>{description}</DialogDescription> : null}
      </DialogHeader>
      <div className="space-y-1.5 px-5">
        <Label htmlFor="structure-prompt">{label}</Label>
        <Input
          id="structure-prompt"
          autoFocus
          type={type}
          min={min}
          max={max}
          maxLength={maxLength}
          value={value}
          onChange={(e) => setValue(transform ? transform(e.target.value) : e.target.value)}
        />
        {error ? <p className="text-[12px] text-destructive">{error}</p> : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" loading={busy} disabled={!value.trim()}>
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  )
}
