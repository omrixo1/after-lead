import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, Eye, Lock, Plus, Printer, RefreshCw, ScanLine, X } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { ScanBatchModal, type ScanBatchRow } from '@/components/scan/ScanBatchModal'
import { useI18n } from '@/lib/i18n'
import {
  createManifest,
  downloadManifestPdf,
  fetchManifests,
  downloadPdfBlob,
  patchManifest,
  validateManifest,
  type ShippingManifestListItem,
} from '@/lib/shipping-api'
import { cn } from '@/lib/utils'

export function ManifestsPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [items, setItems] = useState<ShippingManifestListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [scanOpen, setScanOpen] = useState(false)
  const [scanRows, setScanRows] = useState<ScanBatchRow[]>([])
  const [preview, setPreview] = useState<{
    id: string
    code: string
    url: string
  } | null>(null)

  const activeManifestId = searchParams.get('manifest')

  useEffect(() => {
    return () => {
      if (preview?.url) URL.revokeObjectURL(preview.url)
    }
  }, [preview?.url])
  const scanTarget = useMemo(() => {
    if (activeManifestId) {
      const m = items.find((x) => x.id === activeManifestId && !x.locked)
      if (m) return m
    }
    return items.find((x) => !x.locked) ?? null
  }, [activeManifestId, items])

  const load = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetchManifests(token)
      setItems(res.items)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  async function onCreate() {
    if (!token) return
    try {
      await createManifest(token, {})
      setNotice('Manifeste créé — ajoutez des commandes synchronisées depuis Prêt à expédier.')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur création')
    }
  }

  async function onPreview(m: ShippingManifestListItem) {
    if (!token) return
    setBusyId(m.id)
    setError(null)
    try {
      const blob = await downloadManifestPdf(token, m.id)
      const url = URL.createObjectURL(blob)
      setPreview((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url)
        return { id: m.id, code: m.code, url }
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible d’ouvrir l’aperçu')
    } finally {
      setBusyId(null)
    }
  }

  function closePreview() {
    setPreview((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url)
      return null
    })
  }

  async function onValidate(id: string) {
    if (!token) return
    setBusyId(id)
    try {
      const res = await validateManifest(token, id)
      if (res.validated) {
        setNotice('Enlèvement validé — commandes passées en Expédié.')
      } else {
        const fails = res.results.filter((r) => !r.ok)
        setNotice(`Validation partielle : ${fails.length} échec(s).`)
      }
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur validation')
    } finally {
      setBusyId(null)
    }
  }

  async function onCourierLabel(id: string, current: string | null | undefined) {
    if (!token) return
    const next = window.prompt('Livreur / société', current ?? '')
    if (next === null) return
    setBusyId(id)
    try {
      await patchManifest(token, id, { courierLabel: next.trim() || null })
      setNotice('Livreur / société mis à jour')
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[18px] font-semibold text-neutral-900 dark:text-neutral-50">
            {t('nav.orders.manifests')}
          </h1>
          <p className="text-[13px] text-neutral-500">
            Manifestes d’enlèvement par transporteur — validation → Expédié.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!scanTarget}
            onClick={() => setScanOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-900 px-3 text-[13px] font-medium text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900"
          >
            <ScanLine className="size-3.5" />
            Scanner
            {scanRows.length > 0 ? (
              <span className="rounded-md bg-white/20 px-1.5 text-[11px] tabular-nums dark:bg-black/10">
                {scanRows.length}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-[13px] font-medium dark:border-white/10 dark:bg-white/[0.04]"
          >
            <RefreshCw className="size-3.5" />
            Actualiser
          </button>
          <button
            type="button"
            onClick={() => void onCreate()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-[13px] font-medium dark:border-white/10 dark:bg-white/[0.04]"
          >
            <Plus className="size-3.5" />
            Nouveau manifeste
          </button>
        </div>
      </div>

      {scanTarget ? (
        <p className="mb-2 text-[12px] text-neutral-500">
          Scan ciblé : manifeste <span className="font-medium text-neutral-800 dark:text-neutral-200">{scanTarget.code}</span>
          {' — '}cliquez une ligne pour changer de cible.
        </p>
      ) : null}

      {notice ? (
        <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-900 dark:border-emerald-900/40 dark:bg-emerald-950/30 dark:text-emerald-100">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">
          {error}
        </div>
      ) : null}

      {loading ? (
        <p className="text-[13px] text-neutral-500">Chargement…</p>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-300 p-10 text-center text-[13px] text-neutral-500 dark:border-white/15">
          Aucun manifeste. Créez-en un depuis les commandes synchronisées.
        </div>
      ) : (
        <div className="overflow-auto rounded-xl border border-neutral-200 dark:border-white/10">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] uppercase tracking-wide text-neutral-500 dark:border-white/10 dark:bg-white/[0.03]">
              <tr>
                <th className="px-3 py-2 font-medium">Code</th>
                <th className="px-3 py-2 font-medium">Livreur / société</th>
                <th className="px-3 py-2 font-medium">Entrepôt</th>
                <th className="px-3 py-2 font-medium">Colis</th>
                <th className="px-3 py-2 font-medium">Statut</th>
                <th className="px-3 py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((m) => (
                <tr
                  key={m.id}
                  className={cn(
                    'border-b border-neutral-100 last:border-0 dark:border-white/5',
                    scanTarget?.id === m.id && 'bg-sky-50/60 dark:bg-sky-950/20',
                  )}
                  onClick={() => {
                    if (m.locked) return
                    const next = new URLSearchParams(searchParams)
                    next.set('manifest', m.id)
                    setSearchParams(next)
                  }}
                >
                  <td className="px-3 py-2.5 font-medium tabular-nums">{m.code}</td>
                  <td className="px-3 py-2.5">
                    {m.courierLabel?.trim() || m.carrierAccount?.name || '—'}
                  </td>
                  <td className="px-3 py-2.5">{m.warehouse?.name ?? '—'}</td>
                  <td className="px-3 py-2.5 tabular-nums">{m._count.items}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium',
                        m.locked
                          ? 'bg-neutral-200 text-neutral-800 dark:bg-white/10 dark:text-neutral-200'
                          : 'bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200',
                      )}
                    >
                      {m.locked ? <Lock className="size-3" /> : null}
                      {m.locked ? 'Validé' : m.status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex flex-wrap gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        disabled={busyId === m.id || m._count.items === 0}
                        onClick={() => void onPreview(m)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-neutral-200 px-2 text-[12px] disabled:opacity-40 dark:border-white/10"
                        title={m._count.items === 0 ? 'Ajoutez des colis pour prévisualiser' : undefined}
                      >
                        <Eye className="size-3" />
                        Aperçu
                      </button>
                      <button
                        type="button"
                        disabled={busyId === m.id || m.locked}
                        onClick={() => void onCourierLabel(m.id, m.courierLabel)}
                        className="inline-flex h-7 items-center rounded-md border border-neutral-200 px-2 text-[12px] dark:border-white/10"
                      >
                        Livreur…
                      </button>
                      {!m.locked ? (
                        <button
                          type="button"
                          disabled={busyId === m.id || m._count.items === 0}
                          onClick={() => void onValidate(m.id)}
                          className="inline-flex h-7 items-center rounded-md bg-neutral-900 px-2 text-[12px] text-white disabled:opacity-40 dark:bg-white dark:text-neutral-900"
                        >
                          Valider l’enlèvement
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ScanBatchModal
        open={scanOpen}
        onOpenChange={setScanOpen}
        mode="manifest"
        manifestId={scanTarget?.id ?? null}
        rows={scanRows}
        onRowsChange={setScanRows}
        onApplied={() => {
          setNotice('Colis ajoutés au manifeste')
          void load()
        }}
      />

      {preview ? (
        <div className="fixed inset-0 z-[90] flex flex-col bg-black/50 p-0 sm:p-4 sm:items-center sm:justify-center">
          <div className="flex h-full w-full flex-col overflow-hidden bg-white shadow-2xl dark:bg-neutral-950 sm:h-[92vh] sm:max-w-5xl sm:rounded-2xl sm:border sm:border-neutral-200 dark:sm:border-white/10">
            <div className="flex shrink-0 items-center gap-2 border-b border-neutral-200 px-4 py-3 dark:border-white/10">
              <Eye className="size-4 text-neutral-500" />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-neutral-900 dark:text-neutral-50">
                  Aperçu — {preview.code}
                </p>
                <p className="text-[12px] text-neutral-500">
                  Manifeste d’enlèvement (PDF)
                </p>
              </div>
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 text-[12px] font-medium dark:border-white/10"
                onClick={() => {
                  void fetch(preview.url)
                    .then((r) => r.blob())
                    .then((blob) => downloadPdfBlob(blob, `manifeste-${preview.code}.pdf`))
                }}
              >
                <Download className="size-3.5" />
                Télécharger
              </button>
              <button
                type="button"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-200 px-2.5 text-[12px] font-medium dark:border-white/10"
                onClick={() => {
                  const frame = document.getElementById(
                    'manifest-preview-frame',
                  ) as HTMLIFrameElement | null
                  frame?.contentWindow?.print()
                }}
              >
                <Printer className="size-3.5" />
                Imprimer
              </button>
              <button
                type="button"
                aria-label="Fermer"
                className="inline-flex size-8 items-center justify-center rounded-lg border border-neutral-200 dark:border-white/10"
                onClick={closePreview}
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 bg-neutral-100 dark:bg-neutral-900">
              <iframe
                id="manifest-preview-frame"
                title={`Aperçu ${preview.code}`}
                src={preview.url}
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
