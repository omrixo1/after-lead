import { useEffect, useRef, useState } from 'react'
import { ScanBarcode } from 'lucide-react'
import { Button, ImageThumb, Input } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { searchVariants, type VariantSearchHit } from '@/lib/inventory-api'

import { hitTitle } from './handout-utils'

/**
 * Scan (Enter on an exact SKU / barcode) or type to search a product.
 * Stock contexts only (handouts, pack templates): quantity offers have no stock of their own, never listed.
 */
export function VariantPicker({
  warehouseId,
  onPick,
  autoFocus,
  /** Inline list (dialogs): avoids clipping by DialogContent overflow-hidden. */
  inlineResults,
}: {
  warehouseId?: string | null
  onPick: (hit: VariantSearchHit) => void
  autoFocus?: boolean
  inlineResults?: boolean
}) {
  const { token } = useAuth()
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<VariantSearchHit[]>([])
  const [open, setOpen] = useState(false)
  const timer = useRef<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current)
  }, [])

  function pick(h: VariantSearchHit) {
    onPick(h)
    setQ('')
    setHits([])
    setOpen(false)
    inputRef.current?.focus()
  }

  function onChange(v: string) {
    setQ(v)
    if (timer.current) window.clearTimeout(timer.current)
    if (!token || !v.trim()) {
      setHits([])
      setOpen(false)
      return
    }
    timer.current = window.setTimeout(() => {
      void searchVariants(token, v.trim(), warehouseId || undefined, { stockable: true })
        .then((rows) => {
          setHits(rows)
          setOpen(true)
        })
        .catch(() => setHits([]))
    }, 150)
  }

  async function onEnter() {
    const v = q.trim()
    if (!token || !v) return
    const rows = await searchVariants(token, v, warehouseId || undefined, { stockable: true }).catch(() => [])
    const lower = v.toLowerCase()
    const exact =
      rows.find((r) => r.exactMatch) ||
      rows.find((r) => r.sku?.toLowerCase() === lower || r.barcode?.toLowerCase() === lower)
    if (exact || rows.length === 1) pick(exact ?? rows[0])
    else {
      setHits(rows)
      setOpen(true)
    }
  }

  return (
    <div className="relative">
      <ScanBarcode className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        className="ps-9"
        value={q}
        autoFocus={autoFocus}
        placeholder={t('wmsHandout.open.search')}
        aria-label={t('wmsHandout.open.search')}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onFocus={() => hits.length && setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            void onEnter()
          }
          if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open ? (
        <ul
          className={
            inlineResults
              ? 'relative z-10 mt-1 max-h-72 overflow-y-auto rounded-lg border border-surface-border bg-popover p-1 shadow-lg'
              : 'absolute inset-x-0 top-full z-50 mt-1 max-h-64 overflow-y-auto rounded-lg border border-surface-border bg-popover p-1 shadow-lg'
          }
        >
          {hits.length === 0 ? (
            <li className="px-2 py-1.5 text-sm text-muted-foreground">{t('wmsHandout.open.noHit')}</li>
          ) : (
            hits.map((h) => (
              <li key={h.id}>
                <Button
                  variant="ghost"
                  className="h-auto w-full justify-start gap-2 px-2 py-1.5 text-start"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(h)}
                >
                  <ImageThumb src={h.imageUrl ?? h.product.imageUrl ?? undefined} name={hitTitle(h)} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{hitTitle(h)}</span>
                    {h.sku ? <span className="block truncate text-xs text-muted-foreground">{h.sku}</span> : null}
                  </span>
                </Button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  )
}
