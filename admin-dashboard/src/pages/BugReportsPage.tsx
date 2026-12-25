import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Bug, ChevronLeft } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useAuth } from '@/auth/auth-context'
import { usePageLocationDetail } from '@/components/layout/page-location-detail'
import { getApiFetchBase } from '@/lib/api-base'
import {
  addBugReportNote,
  getBugReport,
  listBugReports,
  updateBugReport,
  type BugReportDetail,
  type BugReportListRow,
} from '@/lib/bug-reports-api'
import { cn } from '@/lib/utils'
import { FilterSelect, FilterSelectItem } from '@afterlead/ui'

const STATUS_LABEL: Record<string, string> = {
  NEW: 'Nouveau',
  IN_PROGRESS: 'En cours',
  RESOLVED: 'Résolu',
  IGNORED: 'Ignoré',
}

const PRIORITY_LABEL: Record<string, string> = {
  LOW: 'Basse',
  NORMAL: 'Normale',
  HIGH: 'Haute',
  URGENT: 'Urgente',
}

function fileUrl(path: string) {
  if (path.startsWith('http')) return path
  return `${getApiFetchBase()}${path.startsWith('/') ? path : `/${path}`}`
}

export function BugReportsPage() {
  const { token } = useAuth()
  const [rows, setRows] = useState<BugReportListRow[]>([])
  const [total, setTotal] = useState(0)
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()

  const load = () => {
    if (!token) return
    setLoading(true)
    listBugReports(token, { status: status || undefined, q: q || undefined })
      .then((r) => {
        setRows(r.rows)
        setTotal(r.total)
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, status])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold">
            <Bug className="size-5 text-teal-700" />
            Signalements
          </h1>
          <p className="text-[13px] text-neutral-500">{total} signalement{total === 1 ? '' : 's'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <FilterSelect
            className="h-9 rounded-md border border-neutral-300 bg-white px-2 text-[13px]"
            value={status}
            onValueChange={(next) => setStatus(next)}
          >
            <FilterSelectItem value="">Tous les statuts</FilterSelectItem>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <FilterSelectItem key={k} value={k}>
                {v}
              </FilterSelectItem>
            ))}
          </FilterSelect>
          <input
            type="search"
            name="app-search"
            autoComplete="off"
            className="h-9 rounded-md border border-neutral-300 px-2 text-[13px]"
            placeholder="Rechercher…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') load()
            }}
          />
          <Button type="button" variant="outline" onClick={load}>
            Filtrer
          </Button>
        </div>
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {loading ? <p className="text-sm text-neutral-500">Chargement…</p> : null}

      <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b bg-neutral-50 text-[11px] uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="px-3 py-2">Réf</th>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Marchand</th>
              <th className="px-3 py-2">Utilisateur</th>
              <th className="px-3 py-2">Page</th>
              <th className="px-3 py-2">Statut</th>
              <th className="px-3 py-2">Priorité</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className="cursor-pointer border-b border-neutral-100 hover:bg-teal-50/40"
                onClick={() => navigate(`/bug-reports/${r.ref}`)}
              >
                <td className="px-3 py-2 font-semibold text-teal-800">{r.ref}</td>
                <td className="px-3 py-2 text-neutral-600">
                  {new Date(r.createdAt).toLocaleString('fr-FR')}
                </td>
                <td className="px-3 py-2">{r.tenant?.name || '—'}</td>
                <td className="px-3 py-2">{r.user.fullName || r.user.email}</td>
                <td className="max-w-[180px] truncate px-3 py-2 text-neutral-600">
                  {r.pageTitle || r.pageUrl || '—'}
                </td>
                <td className="px-3 py-2">
                  <StatusPill status={r.status} />
                </td>
                <td className="px-3 py-2">{PRIORITY_LABEL[r.priority] || r.priority}</td>
              </tr>
            ))}
            {!loading && rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-neutral-500">
                  Aucun signalement
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium',
        status === 'NEW' && 'bg-amber-100 text-amber-900',
        status === 'IN_PROGRESS' && 'bg-sky-100 text-sky-900',
        status === 'RESOLVED' && 'bg-emerald-100 text-emerald-900',
        status === 'IGNORED' && 'bg-neutral-100 text-neutral-600',
      )}
    >
      {STATUS_LABEL[status] || status}
    </span>
  )
}

export function BugReportDetailPage() {
  const { token } = useAuth()
  const { idOrRef = '' } = useParams()
  const [report, setReport] = useState<BugReportDetail | null>(null)
  usePageLocationDetail(report?.ref ?? null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [reply, setReply] = useState('')
  const [saving, setSaving] = useState(false)

  const reload = () => {
    if (!token || !idOrRef) return
    getBugReport(token, idOrRef)
      .then((r) => {
        setReport(r)
        setReply(r.merchantReply || '')
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
  }

  useEffect(() => {
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, idOrRef])

  if (error) {
    return (
      <div className="space-y-3">
        <Link to="/bug-reports" className="inline-flex items-center gap-1 text-sm text-teal-800">
          <ChevronLeft className="size-4" /> Retour
        </Link>
        <p className="text-red-600">{error}</p>
      </div>
    )
  }

  if (!report) return <p className="text-sm text-neutral-500">Chargement…</p>

  const screenshot = report.attachments.find((a) => a.kind === 'SCREENSHOT')
  const audio = report.attachments.find((a) => a.kind === 'AUDIO')
  const extras = report.attachments.filter((a) => a.kind === 'EXTRA')

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/bug-reports" className="inline-flex items-center gap-1 text-[12px] text-teal-800">
            <ChevronLeft className="size-3.5" /> Signalements
          </Link>
          <h1 className="mt-1 text-lg font-semibold">{report.ref}</h1>
          <p className="text-[13px] text-neutral-500">
            {report.tenant?.name || 'Console admin'} · {report.user.fullName || report.user.email} ·{' '}
            {new Date(report.createdAt).toLocaleString('fr-FR')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            className="h-9 rounded-md border px-2 text-[13px]"
            value={report.status}
            disabled={saving}
            onChange={(e) => {
              if (!token) return
              setSaving(true)
              updateBugReport(token, report.ref, { status: e.target.value })
                .then(() => reload())
                .finally(() => setSaving(false))
            }}
          >
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            className="h-9 rounded-md border px-2 text-[13px]"
            value={report.priority}
            disabled={saving}
            onChange={(e) => {
              if (!token) return
              setSaving(true)
              updateBugReport(token, report.ref, { priority: e.target.value })
                .then(() => reload())
                .finally(() => setSaving(false))
            }}
          >
            {Object.entries(PRIORITY_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>

      <section className="rounded-xl border bg-white p-4">
        <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">
          Description
        </h2>
        <p className="whitespace-pre-wrap text-[14px] leading-relaxed">{report.description}</p>
        <p className="mt-2 text-[12px] text-neutral-500">
          Page : {report.pageTitle || '—'} · {report.pageUrl || '—'}
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border bg-white p-4">
          <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">
            Capture
          </h2>
          {screenshot ? (
            <a href={fileUrl(screenshot.url)} target="_blank" rel="noreferrer">
              <img
                src={fileUrl(screenshot.url)}
                alt=""
                className="max-h-72 w-full rounded-md border object-contain"
              />
            </a>
          ) : (
            <p className="text-sm text-neutral-500">Aucune</p>
          )}
          {audio ? (
            <audio controls className="mt-3 w-full" src={fileUrl(audio.url)} />
          ) : null}
          {extras.length ? (
            <ul className="mt-3 space-y-1 text-[12px]">
              {extras.map((a) => (
                <li key={a.id}>
                  <a className="text-teal-800 underline" href={fileUrl(a.url)} target="_blank" rel="noreferrer">
                    {a.fileName}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <section className="rounded-xl border bg-white p-4">
          <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">
            Contexte technique
          </h2>
          <pre className="max-h-72 overflow-auto rounded-md bg-neutral-50 p-2 text-[10px] leading-relaxed text-neutral-600">
            {JSON.stringify(report.contextJson, null, 2)}
          </pre>
          {report.linkedApiErrors.length ? (
            <div className="mt-3">
              <h3 className="mb-1 text-[12px] font-semibold text-neutral-600">
                Erreurs API liées (requestId)
              </h3>
              <ul className="space-y-1 text-[12px]">
                {report.linkedApiErrors.map((e) => (
                  <li key={e.id} className="rounded border px-2 py-1">
                    <span className="font-mono text-[11px]">{e.requestId}</span> · {e.code} — {e.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      </div>

      <section className="rounded-xl border bg-white p-4">
        <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">
          Notes internes
        </h2>
        <ul className="mb-3 space-y-2">
          {report.notes.map((n) => (
            <li key={n.id} className="rounded-md bg-neutral-50 px-3 py-2 text-[13px]">
              <p>{n.body}</p>
              <p className="mt-1 text-[11px] text-neutral-500">
                {n.author.fullName || n.author.email} · {new Date(n.createdAt).toLocaleString('fr-FR')}
              </p>
            </li>
          ))}
          {!report.notes.length ? <li className="text-sm text-neutral-500">Aucune note</li> : null}
        </ul>
        <div className="flex gap-2">
          <input
            className="h-9 flex-1 rounded-md border px-2 text-[13px]"
            placeholder="Ajouter une note…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Button
            type="button"
            disabled={!note.trim() || saving}
            onClick={() => {
              if (!token) return
              setSaving(true)
              addBugReportNote(token, report.ref, note)
                .then(() => {
                  setNote('')
                  reload()
                })
                .finally(() => setSaving(false))
            }}
          >
            Ajouter
          </Button>
        </div>
      </section>

      <section className="rounded-xl border bg-white p-4">
        <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-neutral-500">
          Réponse au marchand
        </h2>
        <textarea
          className="min-h-[90px] w-full rounded-md border px-3 py-2 text-[13px]"
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          placeholder="Message envoyé par e-mail + notification in-app…"
        />
        <div className="mt-2 flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => {
              if (!token) return
              setSaving(true)
              updateBugReport(token, report.ref, { merchantReply: reply, status: 'RESOLVED' })
                .then(() => reload())
                .finally(() => setSaving(false))
            }}
          >
            Envoyer et marquer résolu
          </Button>
          <Button
            type="button"
            disabled={saving}
            onClick={() => {
              if (!token) return
              setSaving(true)
              updateBugReport(token, report.ref, { merchantReply: reply })
                .then(() => reload())
                .finally(() => setSaving(false))
            }}
          >
            Envoyer la réponse
          </Button>
        </div>
      </section>
    </div>
  )
}
