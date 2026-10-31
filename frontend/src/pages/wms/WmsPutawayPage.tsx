import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Check, ChevronLeft, Loader2, ScanBarcode } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { WmsOfflineBanner } from '@/components/wms/WmsOfflineBanner'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import {
  confirmWmsPutawayLine,
  fetchWmsPutawayTask,
  fetchWmsPutawayTasks,
  type WmsPutawayTask,
} from '@/lib/inventory-api'
import { cn } from '@/lib/utils'

type TaskDetail = WmsPutawayTask & {
  lines: Array<
    WmsPutawayTask['lines'][number] & {
      variant?: { id: string; title: string; sku: string | null; barcode: string | null } | null
      suggestedLocation?: { id: string; code: string } | null
      fromLocation?: { id: string; code: string } | null
    }
  >
}

/**
 * Rangement (putaway) mobile : liste → scan emplacement → scan produit → qty.
 */
export function WmsPutawayPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const { taskId } = useParams<{ taskId?: string }>()
  const [tasks, setTasks] = useState<WmsPutawayTask[]>([])
  const [task, setTask] = useState<TaskDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [locScan, setLocScan] = useState('')
  const [prodScan, setProdScan] = useState('')
  const [locOk, setLocOk] = useState(false)
  const [qty, setQty] = useState(1)

  const reloadList = useCallback(async () => {
    if (!token) return
    setLoading(true)
    try {
      setTasks(await fetchWmsPutawayTasks(token))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setLoading(false)
    }
  }, [token])

  const reloadTask = useCallback(async () => {
    if (!token || !taskId) return
    setLoading(true)
    try {
      const t = (await fetchWmsPutawayTask(token, taskId)) as TaskDetail
      setTask(t)
      setLocOk(false)
      setLocScan('')
      setProdScan('')
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setLoading(false)
    }
  }, [token, taskId])

  useEffect(() => {
    if (taskId) void reloadTask()
    else void reloadList()
  }, [taskId, reloadTask, reloadList])

  const nextLine = task?.lines.find((l) => l.qtyPutaway < l.qtyExpected)
  const suggestedCode = nextLine?.suggestedLocation?.code

  const confirm = async () => {
    if (!token || !task || !nextLine) return
    setBusy(true)
    try {
      await confirmWmsPutawayLine(token, task.id, nextLine.id, qty, nextLine.suggestedLocationId ?? undefined)
      await reloadTask()
      setLocOk(false)
      setProdScan('')
      setQty(1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Échec')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-lg flex-col bg-background px-4 pb-8 pt-4">
      <header className="mb-4 flex items-center gap-2">
        {taskId ? (
          <Button variant="ghost" size="sm" asChild>
            <Link to="/app/wms/putaway">
              <ChevronLeft className="size-5" />
            </Link>
          </Button>
        ) : null}
        <div>
          <h1 className="text-lg font-semibold tracking-tight">{t('wms.putaway.title')}</h1>
          <p className="text-xs text-muted-foreground">{t('wms.putaway.subtitle')}</p>
        </div>
      </header>

      <WmsOfflineBanner />

      {error ? (
        <p className="mb-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : !taskId ? (
        <ul className="flex flex-col gap-2">
          {tasks.length === 0 ? (
            <li className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              Aucune tâche de rangement ouverte.
            </li>
          ) : (
            tasks.map((t) => (
              <li key={t.id}>
                <Link
                  to={`/app/wms/putaway/${t.id}`}
                  className="flex items-center justify-between rounded-lg border bg-card px-4 py-3 text-sm shadow-sm"
                >
                  <span>
                    {t.sourceType ?? 'Rangement'}
                    <span className="ml-2 text-muted-foreground">{t.status}</span>
                  </span>
                  <span className="text-muted-foreground">
                    {t.lines.filter((l) => l.qtyPutaway >= l.qtyExpected).length}/{t.lines.length}
                  </span>
                </Link>
              </li>
            ))
          )}
        </ul>
      ) : task && nextLine ? (
        <div className="flex flex-1 flex-col gap-4">
          <div className="rounded-xl border bg-card p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Suggestion
            </p>
            <p className="mt-1 font-mono text-2xl font-semibold">{suggestedCode ?? '—'}</p>
            <p className="mt-3 text-sm font-medium">{nextLine.variant?.title ?? nextLine.variantId}</p>
            <p className="text-xs text-muted-foreground">
              Depuis {nextLine.fromLocation?.code ?? 'RECV-IN'} · reste{' '}
              {nextLine.qtyExpected - nextLine.qtyPutaway}
            </p>

            {!locOk ? (
              <div className="relative mt-4">
                <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  className="h-11 w-full rounded-md border bg-background pl-9 pr-3 text-base"
                  placeholder="Scanner emplacement…"
                  value={locScan}
                  autoFocus
                  onChange={(e) => setLocScan(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    const q = locScan.trim().toUpperCase()
                    if (suggestedCode && q === suggestedCode.toUpperCase()) {
                      setLocOk(true)
                      setError(null)
                    } else setError('Emplacement incorrect — scannez la suggestion')
                  }}
                />
              </div>
            ) : (
              <>
                <div className="relative mt-4">
                  <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    className="h-11 w-full rounded-md border bg-background pl-9 pr-3 text-base"
                    placeholder="Scanner produit…"
                    value={prodScan}
                    autoFocus
                    onChange={(e) => setProdScan(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter') return
                      const q = prodScan.trim().toUpperCase()
                      const ok =
                        nextLine.variant?.barcode?.toUpperCase() === q ||
                        nextLine.variant?.sku?.toUpperCase() === q ||
                        nextLine.variantId.toUpperCase() === q
                      if (!ok) {
                        setError('Produit incorrect')
                        return
                      }
                      setError(null)
                      void confirm()
                    }}
                  />
                </div>
                <label className="mt-3 flex items-center gap-2 text-sm">
                  Qté
                  <input
                    type="number"
                    min={1}
                    max={nextLine.qtyExpected - nextLine.qtyPutaway}
                    className="h-10 w-20 rounded-md border px-2"
                    value={qty}
                    onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                  />
                </label>
                <Button className="mt-3 w-full" disabled={busy} onClick={() => void confirm()}>
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                  Confirmer le rangement
                </Button>
              </>
            )}
          </div>

          <ul className="space-y-1">
            {task.lines.map((l) => {
              const done = l.qtyPutaway >= l.qtyExpected
              return (
                <li
                  key={l.id}
                  className={cn(
                    'flex justify-between rounded-md px-3 py-2 text-sm',
                    done ? 'text-muted-foreground line-through' : 'bg-muted/40',
                  )}
                >
                  <span className="truncate">{l.variant?.title ?? l.variantId}</span>
                  <span>
                    {l.qtyPutaway}/{l.qtyExpected}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      ) : task ? (
        <div className="rounded-xl border border-dashed px-4 py-10 text-center">
          <Check className="mx-auto size-8 text-emerald-600" />
          <p className="mt-2 font-medium">Rangement terminé</p>
          <Button asChild className="mt-4" variant="secondary">
            <Link to="/app/wms/putaway">Retour liste</Link>
          </Button>
        </div>
      ) : null}
    </div>
  )
}
