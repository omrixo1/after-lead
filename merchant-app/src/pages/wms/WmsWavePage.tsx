import { useCallback, useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Printer, ScanBarcode } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { SenderAddressDialog } from '@/components/sender/SenderAddressDialog'
import { useSenderAddressStatus } from '@/components/sender/use-sender-address'
import { WmsStationSkeleton } from '@/components/skeletons/page-skeletons'
import { Button } from '@/components/ui/button'
import { WmsStation } from '@/components/wms/WmsStation'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { printLabelsFromClick } from '@/lib/shipping-api'
import {
  claimWave,
  confirmWaveLine,
  fetchWaveDetail,
  fetchWaveLabelOrderIds,
  fetchWaveLines,
  waveLabelOnlyPack,
  waveMarkPacked,
  waveMonoNextScan,
  waveMultiTote,
  type WaveLine,
  type WaveRow,
} from '@/lib/wms-wave-api'

/**
 * Vague : picking agrégé (tablet) + pack scan-to-label (mono) / tote (multi) / label-only.
 * `?mode=pack` = emballage ; sinon picking.
 */
export function WmsWavePage({ mode: modeProp }: { mode?: 'sort' | 'pack' }) {
  const { token } = useAuth()
  const { t } = useI18n()
  const { waveId } = useParams<{ waveId: string }>()
  const [params] = useSearchParams()
  const mode =
    modeProp === 'pack' || params.get('mode') === 'pack'
      ? 'pack'
      : modeProp === 'sort'
        ? 'sort'
        : 'pick'
  const [senderOpen, setSenderOpen] = useState(false)
  const senderAddress = useSenderAddressStatus()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [wave, setWave] = useState<(WaveRow & { assignedName: string | null }) | null>(null)
  const [lines, setLines] = useState<WaveLine[]>([])
  const [scan, setScan] = useState('')
  const [labelScan, setLabelScan] = useState('')
  const [parcelScan, setParcelScan] = useState('')
  const [busy, setBusy] = useState(false)
  const [tote, setTote] = useState<{
    toteNumber: number
    orderId: string | null
    lines: Array<{ id: string; variantId: string; qtyExpected: number; qtyPicked: number }>
  } | null>(null)
  const [lastPacked, setLastPacked] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!token || !waveId) return
    setLoading(true)
    try {
      const [detail, lined] = await Promise.all([
        fetchWaveDetail(token, waveId),
        fetchWaveLines(token, waveId),
      ])
      setWave(detail)
      setLines(lined.lines)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wmsWave.error'))
    } finally {
      setLoading(false)
    }
  }, [token, waveId, t])

  useEffect(() => {
    void reload()
  }, [reload])

  async function onClaim() {
    if (!token || !waveId || busy) return
    setBusy(true)
    try {
      await claimWave(token, waveId)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wmsWave.error'))
    } finally {
      setBusy(false)
    }
  }

  async function onBatchLabels() {
    if (!token || !waveId || busy) return
    if (senderAddress.missing) {
      setSenderOpen(true)
      return
    }
    setBusy(true)
    try {
      const { orderIds } = await fetchWaveLabelOrderIds(token, waveId)
      if (!orderIds.length) {
        setError(t('wmsWave.batchLabelsEmpty'))
        return
      }
      await printLabelsFromClick(token, orderIds)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wmsWave.error'))
    } finally {
      setBusy(false)
    }
  }

  async function onConfirmLine(line: WaveLine) {
    if (!token || !waveId || busy) return
    const left = line.qtyExpected - line.qtyPicked
    if (left <= 0) return
    setBusy(true)
    try {
      await confirmWaveLine(token, waveId, line.id, left)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wmsWave.error'))
    } finally {
      setBusy(false)
    }
  }

  async function onMonoScan() {
    if (!token || !waveId || !scan.trim() || busy) return
    setBusy(true)
    try {
      const res = await waveMonoNextScan(token, waveId, scan.trim())
      setScan('')
      setLastPacked(res.orderId)
      if (res.printLabel) {
        if (senderAddress.missing) {
          setSenderOpen(true)
        } else {
          try {
            await printLabelsFromClick(token, [res.orderId])
          } catch {
            /* print best-effort */
          }
        }
      }
      await waveMarkPacked(token, waveId, res.orderId)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wmsWave.error'))
    } finally {
      setBusy(false)
    }
  }

  async function onToteScan() {
    if (!token || !waveId || !scan.trim() || busy) return
    const n = Number(scan.trim())
    if (!Number.isFinite(n)) {
      setError(t('wmsWave.packToteHint'))
      return
    }
    setBusy(true)
    try {
      const res = await waveMultiTote(token, waveId, n)
      setTote({
        toteNumber: res.toteNumber,
        orderId: res.order?.id ?? null,
        lines: res.lines,
      })
      setScan('')
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wmsWave.error'))
    } finally {
      setBusy(false)
    }
  }

  async function onPackToteDone() {
    if (!token || !waveId || !tote?.orderId || busy) return
    setBusy(true)
    try {
      if (senderAddress.missing) {
        setSenderOpen(true)
      } else {
        try {
          await printLabelsFromClick(token, [tote.orderId])
        } catch {
          /* print best-effort */
        }
      }
      await waveMarkPacked(token, waveId, tote.orderId)
      setLastPacked(tote.orderId)
      setTote(null)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wmsWave.error'))
    } finally {
      setBusy(false)
    }
  }

  async function onLabelOnlyPack() {
    if (!token || !waveId || !labelScan.trim() || !parcelScan.trim() || busy) return
    setBusy(true)
    try {
      const res = await waveLabelOnlyPack(token, waveId, {
        labelBarcode: labelScan.trim(),
        parcelBarcode: parcelScan.trim(),
      })
      if (!res.ok) {
        setError(res.scan?.message || t('wmsWave.error'))
        return
      }
      setLastPacked(res.orderId)
      setLabelScan('')
      setParcelScan('')
      setError(null)
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : t('wmsWave.error'))
    } finally {
      setBusy(false)
    }
  }

  if (loading && !wave) return <WmsStationSkeleton />

  const isLabelOnly = wave?.kind === 'LABEL_ONLY'
  const effectiveMode = isLabelOnly && mode === 'pick' ? 'pack' : mode

  const title =
    effectiveMode === 'pack'
      ? wave?.kind === 'MULTI'
        ? t('wmsWave.packToteTitle')
        : wave?.kind === 'LABEL_ONLY'
          ? t('wmsWave.packLabelOnlyTitle')
          : t('wmsWave.packMonoTitle')
      : t('wmsWave.pickTitle', { code: wave?.code ?? '' })

  return (
    <WmsStation
      title={title}
      meta={
        wave ? (
          <span className="font-mono text-body-sm">
            {wave.code} · {t(`wmsWave.kind.${wave.kind}` as MessageKey)} ·{' '}
            {t(`wmsWave.status.${wave.status}` as MessageKey)}
          </span>
        ) : null
      }
    >
      {token ? (
        <SenderAddressDialog token={token} open={senderOpen} lockClose onOpenChange={setSenderOpen} />
      ) : null}
      <div className="mb-4 flex flex-wrap gap-2">
        {wave && !wave.assignedUserId ? (
          <Button type="button" size="sm" onClick={() => void onClaim()} disabled={busy}>
            {t('wmsWave.claim')}
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void onBatchLabels()}>
          <Printer className="size-3.5" />
          {t('wmsWave.batchLabels')}
        </Button>
        {!isLabelOnly && effectiveMode !== 'pack' ? (
          <Button type="button" size="sm" variant="secondary" asChild>
            <Link to={`/app/wms/pick/wave/${waveId}?mode=pack`}>{t('wmsWave.openPack')}</Link>
          </Button>
        ) : null}
        {!isLabelOnly && effectiveMode === 'pack' ? (
          <Button type="button" size="sm" variant="secondary" asChild>
            <Link to={`/app/wms/pick/wave/${waveId}`}>{t('wmsWave.openPick')}</Link>
          </Button>
        ) : null}
      </div>
      {error ? (
        <p className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {lastPacked ? (
        <p className="mb-3 text-body-md text-emerald-700 dark:text-emerald-300">
          OK · {lastPacked.slice(-8)}
        </p>
      ) : null}

      {effectiveMode === 'pack' && wave?.kind === 'MONO' ? (
        <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
          <p className="text-body-md text-neutral-600 dark:text-neutral-300">{t('wmsWave.packMonoHint')}</p>
          <label className="flex h-14 items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-4 dark:border-neutral-700 dark:bg-neutral-900">
            <ScanBarcode className="size-6 text-neutral-400" />
            <input
              value={scan}
              onChange={(e) => setScan(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void onMonoScan()}
              className="w-full bg-transparent text-heading-lg outline-none"
              autoFocus
            />
          </label>
          <Button
            type="button"
            size="lg"
            className="h-14 text-heading-lg"
            disabled={busy || !scan.trim()}
            onClick={() => void onMonoScan()}
          >
            {t('wmsWave.confirmLine')}
          </Button>
        </div>
      ) : null}

      {effectiveMode === 'pack' && wave?.kind === 'MULTI' ? (
        <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
          <p className="text-body-md text-neutral-600 dark:text-neutral-300">{t('wmsWave.packToteHint')}</p>
          <label className="flex h-14 items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-4 dark:border-neutral-700 dark:bg-neutral-900">
            <ScanBarcode className="size-6 text-neutral-400" />
            <input
              value={scan}
              onChange={(e) => setScan(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void onToteScan()}
              className="w-full bg-transparent text-heading-lg outline-none"
              autoFocus
              placeholder="1"
            />
          </label>
          <Button
            type="button"
            size="lg"
            className="h-14 text-heading-lg"
            disabled={busy || !scan.trim()}
            onClick={() => void onToteScan()}
          >
            {t('wmsWave.tote', { n: scan || '…' })}
          </Button>
          {tote ? (
            <div className="rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800">
              <p className="font-medium">{t('wmsWave.tote', { n: tote.toteNumber })}</p>
              <p className="mt-1 font-mono text-body-sm text-neutral-500">{tote.orderId?.slice(-10)}</p>
              <ul className="mt-3 grid gap-1 text-body-md">
                {tote.lines.map((l) => (
                  <li key={l.id}>
                    {l.variantId.slice(-6)} · {l.qtyPicked}/{l.qtyExpected}
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                className="mt-4 w-full"
                size="lg"
                disabled={busy}
                onClick={() => void onPackToteDone()}
              >
                {t('wmsWave.openPack')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {effectiveMode === 'pack' && wave?.kind === 'LABEL_ONLY' ? (
        <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
          <p className="text-body-md text-neutral-600 dark:text-neutral-300">{t('wmsWave.packLabelOnlyHint')}</p>
          <label className="grid gap-1 text-[12.5px]">
            <span className="text-neutral-500">{t('wmsWave.field.labelScan')}</span>
            <span className="flex h-14 items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-4 dark:border-neutral-700 dark:bg-neutral-900">
              <ScanBarcode className="size-6 text-neutral-400" />
              <input
                value={labelScan}
                onChange={(e) => setLabelScan(e.target.value)}
                className="w-full bg-transparent text-heading-lg outline-none"
                autoFocus
              />
            </span>
          </label>
          <label className="grid gap-1 text-[12.5px]">
            <span className="text-neutral-500">{t('wmsWave.field.parcelScan')}</span>
            <span className="flex h-14 items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-4 dark:border-neutral-700 dark:bg-neutral-900">
              <ScanBarcode className="size-6 text-neutral-400" />
              <input
                value={parcelScan}
                onChange={(e) => setParcelScan(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void onLabelOnlyPack()}
                className="w-full bg-transparent text-heading-lg outline-none"
              />
            </span>
          </label>
          <Button
            type="button"
            size="lg"
            className="h-14 text-heading-lg"
            disabled={busy || !labelScan.trim() || !parcelScan.trim()}
            onClick={() => void onLabelOnlyPack()}
          >
            {t('wmsWave.confirmLine')}
          </Button>
        </div>
      ) : null}

      {effectiveMode === 'pick' || effectiveMode === 'sort' ? (
        <div className="grid gap-3">
          {lines.length === 0 ? (
            <p className="text-body-md text-neutral-500">{t('wmsWave.empty')}</p>
          ) : (
            lines.map((line) => {
              const left = line.qtyExpected - line.qtyPicked
              const done = left <= 0
              return (
                <div
                  key={line.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
                >
                  <div className="min-w-0">
                    <p className="text-heading-lg text-neutral-900 dark:text-neutral-100">
                      {t('wmsWave.pickLine', {
                        qty: line.qtyExpected,
                        product: line.variantTitle || line.variantSku || line.variantId.slice(-6),
                        location: line.locationCode || line.locationId.slice(-6),
                      })}
                    </p>
                    <p className="mt-1 text-body-sm text-neutral-500">
                      {line.qtyPicked}/{line.qtyExpected}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="lg"
                    className="h-12 min-w-[140px]"
                    disabled={busy || done}
                    onClick={() => void onConfirmLine(line)}
                  >
                    {done ? t('wmsWave.lineDone') : t('wmsWave.confirmLine')}
                  </Button>
                </div>
              )
            })
          )}
        </div>
      ) : null}
    </WmsStation>
  )
}
