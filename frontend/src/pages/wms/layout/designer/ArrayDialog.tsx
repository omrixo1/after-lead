import { useState } from 'react'

import { Button } from '@afterlead/ui'

export function ArrayDialog({
  onConfirm,
  onClose,
  defaultSpacing = 1.2,
}: {
  onConfirm: (opts: { count: number; spacingM: number }) => void
  onClose: () => void
  defaultSpacing?: number
}) {
  const [count, setCount] = useState(3)
  const [spacing, setSpacing] = useState(defaultSpacing)
  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-[var(--settings-border)] bg-[var(--card-bg)] p-5 shadow-xl">
        <p className="text-[15px] font-semibold text-[var(--settings-title)]">Array racks</p>
        <p className="mt-1 text-[12px] text-[var(--settings-body)]">
          Creates copies with aisle spacing and auto-increments the aisle letter.
        </p>
        <label className="mt-4 block text-[12px] text-[var(--settings-body)]">
          Copies (N)
          <input
            type="number"
            min={1}
            max={40}
            value={count}
            onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
            className="mt-1 h-9 w-full rounded-md border border-[var(--settings-border)] px-2 text-[13px]"
          />
        </label>
        <label className="mt-3 block text-[12px] text-[var(--settings-body)]">
          Spacing (m)
          <input
            type="number"
            min={0.5}
            step={0.1}
            value={spacing}
            onChange={(e) => setSpacing(Math.max(0.5, Number(e.target.value) || 0.5))}
            className="mt-1 h-9 w-full rounded-md border border-[var(--settings-border)] px-2 text-[13px]"
          />
        </label>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" onClick={() => onConfirm({ count, spacingM: spacing })}>
            Create
          </Button>
        </div>
      </div>
    </div>
  )
}

export function nextAisleLetter(letter: string, offset: number): string {
  const base = (letter || 'A').toUpperCase()
  const code = base.charCodeAt(0)
  if (code >= 65 && code <= 90) {
    return String.fromCharCode(65 + ((code - 65 + offset) % 26))
  }
  return `${base}${offset + 1}`
}
