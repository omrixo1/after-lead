import { useCallback, useState } from 'react'
import { ScanLine } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { useScanWedge } from '@/components/scan/useScanWedge'
import { apiMessageText } from '@/lib/api-text'
import { useI18n } from '@/lib/i18n'
import { addManifestItem, resolveScan, type ScanContext } from '@/lib/scan-api'
import { scanBeep } from '@/lib/scan-sounds'
import { cn } from '@/lib/utils'

type Props = {
  context: ScanContext
  manifestId?: string
  enabled?: boolean
  title?: string
  hint?: string
  onOrderResolved?: (orderId: string, message: string) => void
  className?: string
}

/**
 * Barre scan réutilisable (Manifeste / Retours) — même moteur wedge + debounce.
 */
export function ContextScanBar({
  context,
  manifestId,
  enabled = true,
  title,
  hint,
  onOrderResolved,
  className,
}: Props) {
  const { token } = useAuth()
  const { locale, t } = useI18n()
  const [flash, setFlash] = useState<'ok' | 'warn' | 'err' | null>(null)
  const [message, setMessage] = useState(() => hint ?? t('scanUi.bar.hint'))
  const [busy, setBusy] = useState(false)

  const processRaw = useCallback(
    async (raw: string) => {
      if (!token || busy) return
      setBusy(true)
      try {
        const res = await resolveScan(token, { raw, context, manifestId })
        if (res.kind === 'revoked') {
          scanBeep('err')
          setFlash('err')
          setMessage(apiMessageText(res, locale, t, t('scanUi.bar.oldLabel')))
        } else if (res.kind === 'cancelled') {
          scanBeep('err')
          setFlash('err')
          setMessage(apiMessageText(res, locale, t, t('scanUi.verify.cancelled')))
        } else if (res.kind === 'not_found' || res.kind === 'forbidden') {
          scanBeep('err')
          setFlash('err')
          setMessage(apiMessageText(res, locale, t, t('scanUi.verify.unknown')))
        } else if (res.kind === 'order' && res.orderId) {
          if (context === 'manifest' && manifestId) {
            try {
              await addManifestItem(token, manifestId, res.orderId)
              scanBeep('ok')
              setFlash('ok')
              const label = res.externalNumber || res.customerName || res.orderId
              setMessage(t('scanUi.bar.added', { label }))
              onOrderResolved?.(res.orderId, label)
            } catch (e) {
              scanBeep('warn')
              setFlash('warn')
              setMessage(e instanceof Error ? e.message : t('scanUi.bar.alreadyOnManifest'))
            }
          } else {
            scanBeep('ok')
            setFlash('ok')
            const label = res.externalNumber || res.customerName || res.orderId
            setMessage(label)
            onOrderResolved?.(res.orderId, label)
          }
        } else if (res.kind === 'manifest') {
          scanBeep('ok')
          setFlash('ok')
          setMessage(apiMessageText(res, locale, t, t('scanUi.lookup.manifest')))
        } else {
          scanBeep('err')
          setFlash('err')
          setMessage(t('scanUi.verify.unknown'))
        }
      } catch (e) {
        scanBeep('err')
        setFlash('err')
        setMessage(e instanceof Error ? e.message : t('common.error'))
      } finally {
        setBusy(false)
        window.setTimeout(() => setFlash(null), 900)
      }
    },
    [busy, context, manifestId, onOrderResolved, token, t],
  )

  useScanWedge({ enabled, onScan: processRaw })

  return (
    <div
      className={cn(
        'rounded-xl border px-3 py-2.5 transition-colors',
        flash === 'ok' && 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30',
        flash === 'warn' && 'border-amber-400 bg-amber-50 dark:bg-amber-950/30',
        flash === 'err' && 'border-red-400 bg-red-50 dark:bg-red-950/30',
        !flash && 'border-neutral-200 bg-white dark:border-white/10 dark:bg-[#242424]',
        className,
      )}
    >
      <div className="flex items-center gap-2 text-[13px] font-semibold">
        <ScanLine className="size-4" />
        {title ?? t('scanUi.bar.title')}
        {busy ? <span className="text-[11px] font-normal text-neutral-400">…</span> : null}
      </div>
      <p className="mt-1 text-[13px] text-neutral-700 dark:text-neutral-200">{message}</p>
    </div>
  )
}
