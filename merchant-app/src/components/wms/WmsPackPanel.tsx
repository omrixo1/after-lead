import type { ReactNode } from 'react'
import { Check, Loader2, RotateCcw, ScanBarcode } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useI18n, type MessageKey } from '@/lib/i18n'
import type { WmsPackVerification } from '@/lib/inventory-api'
import { cn } from '@/lib/utils'
import type { WmsPackMissingReason } from '@/components/wms/useWmsPackSession'

const MISSING_LABEL_KEYS: Record<WmsPackMissingReason, MessageKey> = {
  RUPTURE: 'wms.pack.missing.rupture',
  DAMAGED: 'wms.pack.missing.damaged',
  NOT_FOUND: 'wms.pack.missing.notFound',
}

type Props = {
  variant: 'embedded' | 'station'
  pack: WmsPackVerification
  busy: boolean
  scan: string
  onScanChange: (v: string) => void
  onScanSubmit: () => void
  onMarkMissing: (lineId: string, reason: WmsPackMissingReason) => void
  onComplete: () => void
  onReset?: () => void
  /** Masquer Valider si auto-complete (embedded). */
  hideComplete?: boolean
  /** Modal batch : scan géré par le shell parent. */
  hideScanInput?: boolean
  lotSlot?: ReactNode
}

/** Checklist colisage partagée (scan En préparation + station /app/wms/pack). */
export function WmsPackPanel({
  variant,
  pack,
  busy,
  scan,
  onScanChange,
  onScanSubmit,
  onMarkMissing,
  onComplete,
  onReset,
  hideComplete = false,
  hideScanInput = false,
  lotSlot,
}: Props) {
  const { t } = useI18n()
  const compact = variant === 'embedded'

  return (
    <div className={cn('flex flex-col gap-3', compact ? 'gap-2' : 'gap-4')}>
      {lotSlot}
      {!hideScanInput ? (
        <div className="relative">
          <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            className={cn(
              'w-full rounded-md border bg-background pl-9 pr-3',
              compact ? 'h-10 text-sm' : 'h-12 text-base',
            )}
            placeholder={t('wms.st.pack.scanItem')}
            value={scan}
            onChange={(e) => onScanChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onScanSubmit()
            }}
            autoFocus={variant === 'station'}
            disabled={pack.status === 'PASSED' || busy}
            aria-label={t('wms.pack.title')}
          />
        </div>
      ) : null}

      <ul className="space-y-2">
        {pack.lines.map((l) => {
          const done = l.qtyScanned >= l.qtyExpected || Boolean(l.missingReason)
          return (
            <li
              key={l.id}
              className={cn(
                'rounded-lg border px-3 py-3 text-sm',
                done ? 'bg-emerald-500/10' : 'bg-card',
              )}
            >
              <div className="flex justify-between gap-2">
                <span className="font-medium">{l.variant?.title ?? l.variantId}</span>
                <span className="font-mono">
                  {l.qtyScanned}/{l.qtyExpected}
                </span>
              </div>
              {l.missingReason ? (
                <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">
                  {t('wms.st.pack.missing', {
                    reason:
                      l.missingReason in MISSING_LABEL_KEYS
                        ? t(MISSING_LABEL_KEYS[l.missingReason as WmsPackMissingReason])
                        : l.missingReason,
                  })}
                </p>
              ) : null}
              {!done ? (
                <div className="mt-2 flex flex-wrap gap-1">
                  {(Object.keys(MISSING_LABEL_KEYS) as WmsPackMissingReason[]).map((r) => (
                    <Button
                      key={r}
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => onMarkMissing(l.id, r)}
                    >
                      {t(MISSING_LABEL_KEYS[r])}
                    </Button>
                  ))}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>

      {!hideComplete || onReset ? (
        <div className="flex gap-2">
          {!hideComplete ? (
            <Button
              className="flex-1"
              disabled={busy || pack.status === 'PASSED' || !pack.allDone}
              onClick={onComplete}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              {t('wms.st.pack.validate')}
            </Button>
          ) : null}
          {onReset ? (
            <Button variant="outline" disabled={busy} onClick={onReset}>
              <RotateCcw className="size-4" />
            </Button>
          ) : null}
        </div>
      ) : null}

      {pack.status === 'PASSED' ? (
        <p className="text-center text-sm font-medium text-emerald-700 dark:text-emerald-300">
          {t('wms.st.pack.passed')}
        </p>
      ) : null}
    </div>
  )
}
