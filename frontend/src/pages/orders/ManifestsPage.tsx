import { useCallback, useEffect, useState } from 'react'
import { FileText, Lock, Plus, RefreshCw } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { useI18n } from '@/lib/i18n'
import { issueCourierLink } from '@/lib/scan-api'
import {
  createManifest,
  downloadManifestPdf,
  fetchManifests,
  openPdfBlob,
  validateManifest,
  type ShippingManifestListItem,
} from '@/lib/shipping-api'
import { cn } from '@/lib/utils'

export function ManifestsPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const [items, setItems] = useState<ShippingManifestListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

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

  async function onPdf(id: string) {
    if (!token) return
    setBusyId(id)
    try {
      const blob = await downloadManifestPdf(token, id)
      openPdfBlob(blob)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur PDF')
    } finally {
      setBusyId(null)
    }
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

  async function onCourierLink(id: string) {
    if (!token) return
    setBusyId(id)
    try {
      const res = await issueCourierLink(token, id)
      await navigator.clipboard.writeText(res.url)
      setNotice(`Lien livreur copié : ${res.url}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur lien livreur')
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
            onClick={() => void load()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-[13px] font-medium dark:border-white/10 dark:bg-white/[0.04]"
          >
            <RefreshCw className="size-3.5" />
            Actualiser
          </button>
          <button
            type="button"
            onClick={() => void onCreate()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-neutral-900 px-3 text-[13px] font-medium text-white dark:bg-white dark:text-neutral-900"
          >
            <Plus className="size-3.5" />
            Nouveau manifeste
          </button>
        </div>
      </div>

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
                <th className="px-3 py-2 font-medium">Transporteur</th>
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
                  className="border-b border-neutral-100 last:border-0 dark:border-white/5"
                >
                  <td className="px-3 py-2.5 font-medium tabular-nums">{m.code}</td>
                  <td className="px-3 py-2.5">{m.carrierAccount?.name ?? '—'}</td>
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
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void onPdf(m.id)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border border-neutral-200 px-2 text-[12px] dark:border-white/10"
                      >
                        <FileText className="size-3" />
                        PDF
                      </button>
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => void onCourierLink(m.id)}
                        className="inline-flex h-7 items-center rounded-md border border-neutral-200 px-2 text-[12px] dark:border-white/10"
                      >
                        Lien livreur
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
    </div>
  )
}
