import { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, ScanLine, X } from 'lucide-react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import {
  addManifestItem,
  resolveScan,
  type ScanContext,
  type ScanResolveResult,
} from '@/lib/scan-api'
import { cn } from '@/lib/utils'

type ScanLog = {
  id: string
  raw: string
  ok: boolean
  message: string
  at: number
}

function beep(ok: boolean) {
  try {
    const ctx = new AudioContext()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.connect(g)
    g.connect(ctx.destination)
    o.frequency.value = ok ? 880 : 220
    g.gain.value = 0.08
    o.start()
    setTimeout(() => {
      o.stop()
      void ctx.close()
    }, ok ? 80 : 200)
  } catch {
    /* ignore */
  }
}

function contextFromPath(pathname: string, search: string): {
  context: ScanContext
  manifestId?: string
} {
  if (pathname.includes('/orders/manifests')) {
    const sp = new URLSearchParams(search)
    return { context: 'manifest', manifestId: sp.get('manifest') ?? undefined }
  }
  if (pathname.includes('/orders/returns') || search.includes('status=returns')) {
    return { context: 'returns' }
  }
  if (search.includes('status=ready') || search.includes('status=packing')) {
    return { context: 'pack' }
  }
  if (pathname.includes('/courier')) return { context: 'courier' }
  return { context: 'default' }
}

export function GlobalScanner() {
  const { token } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const [open, setOpen] = useState(false)
  const [continuous, setContinuous] = useState(true)
  const [camera, setCamera] = useState(false)
  const [value, setValue] = useState('')
  const [flash, setFlash] = useState<'ok' | 'err' | null>(null)
  const [busy, setBusy] = useState(false)
  const [log, setLog] = useState<ScanLog[]>([])
  const inputRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLDivElement>(null)
  const scannerRef = useRef<{ stop: () => Promise<void> } | null>(null)

  const pushLog = useCallback((raw: string, ok: boolean, message: string) => {
    setLog((prev) =>
      [{ id: `${Date.now()}`, raw, ok, message, at: Date.now() }, ...prev].slice(0, 40),
    )
  }, [])

  const routeResult = useCallback(
    async (res: ScanResolveResult, raw: string) => {
      const { context, manifestId } = contextFromPath(location.pathname, location.search)

      if (res.kind === 'cancelled') {
        beep(false)
        setFlash('err')
        pushLog(raw, false, res.message || 'ANNULÉE')
        return
      }
      if (res.kind === 'not_found' || res.kind === 'forbidden') {
        beep(false)
        setFlash('err')
        pushLog(raw, false, res.message || 'Introuvable')
        return
      }

      if (res.kind === 'manifest' && res.manifestId) {
        beep(true)
        setFlash('ok')
        pushLog(raw, true, res.message || 'Manifeste')
        navigate(`/app/orders/manifests?manifest=${res.manifestId}`)
        return
      }

      if (res.kind === 'order' && res.orderId) {
        if (context === 'manifest' && (manifestId || searchParams.get('manifest'))) {
          const mid = manifestId || searchParams.get('manifest')!
          if (!token) return
          try {
            await addManifestItem(token, mid, res.orderId)
            beep(true)
            setFlash('ok')
            pushLog(raw, true, `Ajouté · ${res.externalNumber || res.customerName || res.orderId}`)
          } catch (e) {
            beep(false)
            setFlash('err')
            pushLog(raw, false, e instanceof Error ? e.message : 'Doublon / erreur')
          }
          return
        }

        beep(true)
        setFlash('ok')
        const label = res.externalNumber || res.customerName || res.orderId
        pushLog(raw, true, label)

        if (context === 'returns' || res.suggestedAction === 'return_receive') {
          navigate(`/app/orders?status=returns&order=${res.orderId}`)
        } else if (context === 'pack' || res.suggestedAction === 'ship_print' || res.suggestedAction === 'pack') {
          navigate(`/app/orders?status=ready&order=${res.orderId}&scanAction=${res.suggestedAction || 'ship_print'}`)
        } else {
          navigate(`/app/orders?order=${res.orderId}`)
        }
      }
    },
    [location.pathname, location.search, navigate, pushLog, searchParams, token],
  )

  const submit = useCallback(
    async (rawIn?: string) => {
      const raw = (rawIn ?? value).trim()
      if (!raw || !token || busy) return
      setBusy(true)
      setValue('')
      try {
        const { context, manifestId } = contextFromPath(location.pathname, location.search)
        const res = await resolveScan(token, {
          raw,
          context,
          manifestId: manifestId || searchParams.get('manifest') || undefined,
        })
        await routeResult(res, raw)
      } catch (e) {
        beep(false)
        setFlash('err')
        pushLog(raw, false, e instanceof Error ? e.message : 'Erreur')
      } finally {
        setBusy(false)
        if (continuous) {
          setTimeout(() => inputRef.current?.focus(), 30)
        }
        setTimeout(() => setFlash(null), 600)
      }
    },
    [busy, continuous, location.pathname, location.search, pushLog, routeResult, searchParams, token, value],
  )

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (open && !camera) {
      setTimeout(() => inputRef.current?.focus(), 50)
    }
  }, [open, camera])

  useEffect(() => {
    if (!camera || !cameraRef.current) return
    let cancelled = false
    ;(async () => {
      const { Html5Qrcode } = await import('html5-qrcode')
      const id = 'al-global-qr-reader'
      if (cameraRef.current) cameraRef.current.id = id
      const scanner = new Html5Qrcode(id)
      scannerRef.current = scanner
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 8, qrbox: { width: 220, height: 220 } },
        (decoded) => {
          if (cancelled) return
          void submit(decoded)
        },
        () => undefined,
      )
    })().catch(() => {
      setCamera(false)
    })
    return () => {
      cancelled = true
      const s = scannerRef.current
      scannerRef.current = null
      if (s) void s.stop().catch(() => undefined)
    }
  }, [camera, submit])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-2.5 text-[12px] font-medium text-neutral-700 hover:bg-neutral-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-neutral-200"
        title="Scanner (⌘B)"
      >
        <ScanLine className="size-3.5" />
        Scanner
      </button>

      {open ? (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/40 p-3 sm:items-center">
          <div
            className={cn(
              'w-full max-w-md overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl dark:border-white/10 dark:bg-neutral-950',
              flash === 'ok' && 'ring-4 ring-emerald-400',
              flash === 'err' && 'ring-4 ring-red-500',
            )}
          >
            <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-3 dark:border-white/10">
              <div>
                <p className="text-[14px] font-semibold">Scanner</p>
                <p className="text-[11px] text-neutral-500">QR · Code128 · tracking · réf</p>
              </div>
              <button type="button" onClick={() => { setOpen(false); setCamera(false) }} className="rounded-md p-1 hover:bg-neutral-100 dark:hover:bg-white/10">
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-3 p-4">
              <input
                ref={inputRef}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void submit()
                  }
                }}
                placeholder="Scanner ou coller…"
                className="h-11 w-full rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-[15px] outline-none focus:border-neutral-400 dark:border-white/10 dark:bg-white/[0.04]"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1.5 text-[12px] text-neutral-600 dark:text-neutral-300">
                  <input
                    type="checkbox"
                    checked={continuous}
                    onChange={(e) => setContinuous(e.target.checked)}
                  />
                  Mode continu
                </label>
                <button
                  type="button"
                  onClick={() => setCamera((v) => !v)}
                  className="ms-auto inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-200 px-2.5 text-[12px] dark:border-white/10"
                >
                  <Camera className="size-3.5" />
                  {camera ? 'Fermer caméra' : 'Caméra'}
                </button>
                <button
                  type="button"
                  disabled={busy || !value.trim()}
                  onClick={() => void submit()}
                  className="inline-flex h-8 items-center rounded-lg bg-neutral-900 px-3 text-[12px] font-medium text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900"
                >
                  Valider
                </button>
              </div>

              {camera ? (
                <div ref={cameraRef} className="overflow-hidden rounded-xl bg-black" />
              ) : null}

              <div className="rounded-xl border border-neutral-100 dark:border-white/10">
                <div className="flex items-center justify-between border-b border-neutral-100 px-3 py-1.5 text-[11px] text-neutral-500 dark:border-white/10">
                  <span>Historique</span>
                  <span className="tabular-nums">{log.length} scan{log.length > 1 ? 's' : ''}</span>
                </div>
                <ul className="max-h-40 overflow-auto text-[12px]">
                  {log.length === 0 ? (
                    <li className="px-3 py-3 text-neutral-400">Aucun scan</li>
                  ) : (
                    log.map((l) => (
                      <li
                        key={l.id}
                        className={cn(
                          'border-b border-neutral-50 px-3 py-1.5 last:border-0 dark:border-white/5',
                          l.ok ? 'text-emerald-800 dark:text-emerald-200' : 'text-red-700 dark:text-red-300',
                        )}
                      >
                        <span className="font-medium">{l.message}</span>
                        <span className="ms-2 text-neutral-400">{l.raw.slice(0, 24)}</span>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
