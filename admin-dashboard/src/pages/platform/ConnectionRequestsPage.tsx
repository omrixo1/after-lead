import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { SkeletonTable, SkeletonCard, FilterSelect, FilterSelectItem, Checkbox, usePrompt } from '@afterlead/ui'
import { Check, ClipboardCopy } from 'lucide-react'
import { shopifyUserFacingError } from '@afterlead/shared'

import { useAuth } from '@/auth/auth-context'
import { usePageLocationDetail } from '@/components/layout/page-location-detail'
import { Button } from '@/components/ui/button'
import {
  fetchConnectionRequest,
  fetchConnectionRequests,
  markRequestInProgress,
  regenerateInstallLink,
  registerFromConnectionRequest,
  rejectConnectionRequest,
  type ConnectionRequestRow,
} from '@/lib/connection-requests-api'
import { reauthorizeShopifyConnection, reregisterConnectionWebhooks } from '@/lib/apps-api'
import { cn } from '@/lib/utils'
import { formatDateTime } from '@afterlead/shared'
import { getAppLocale, useI18n } from '@/lib/i18n'

const STATUS_LABEL: Record<string, string> = {
  REQUESTED: 'Nouvelle',
  IN_PROGRESS: 'En cours',
  READY_TO_INSTALL: 'Prêt',
  COMPLETED: 'Terminée',
  CANCELLED: 'Annulée',
  REJECTED: 'Refusée',
}

export function ConnectionRequestsPage() {
  const { token } = useAuth()
  const navigate = useNavigate()
  const [rows, setRows] = useState<ConnectionRequestRow[]>([])
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    if (!token) return
    setLoading(true)
    try {
      setRows(await fetchConnectionRequests(token, filter || undefined))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, filter])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Demandes de connexion</h1>
          <p className="text-[13px] text-neutral-500">Shopify custom apps à préparer pour les marchands</p>
        </div>
        <FilterSelect
          value={filter}
          onValueChange={(next) => setFilter(next)}
          className="h-9 rounded-md border px-2 text-[13px]"
        >
          <FilterSelectItem value="">Tous les statuts</FilterSelectItem>
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <FilterSelectItem key={k} value={k}>
              {v}
            </FilterSelectItem>
          ))}
        </FilterSelect>
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {loading ? (
        <SkeletonTable rows={6} columns={5} />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b text-left text-[11px] uppercase tracking-wide text-neutral-500">
                <th className="px-4 py-2">Marchand</th>
                <th className="px-4 py-2">Provider</th>
                <th className="px-4 py-2">Domaine</th>
                <th className="px-4 py-2">Demandé le</th>
                <th className="px-4 py-2">Statut</th>
                <th className="px-4 py-2 text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  role="link"
                  tabIndex={0}
                  aria-label={`Traiter la demande ${r.tenant?.name ?? r.tenantId}`}
                  className="cursor-pointer border-b border-neutral-50 last:border-0 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-white/[0.04]"
                  onClick={() => navigate(`/requests/${r.id}`)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      navigate(`/requests/${r.id}`)
                    }
                  }}
                >
                  <td className="px-4 py-3 font-medium">{r.tenant?.name ?? r.tenantId}</td>
                  <td className="px-4 py-3">{r.provider}</td>
                  <td className="px-4 py-3 font-mono text-[12px]">{r.externalAccountId}</td>
                  <td className="px-4 py-3 text-neutral-600">{formatDateTime(r.createdAt, getAppLocale())}</td>
                  <td className="px-4 py-3">
                    <StatusPill status={r.status} />
                  </td>
                  <td className="px-4 py-3 text-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation()
                        navigate(`/requests/${r.id}`)
                      }}
                    >
                      Traiter
                    </Button>
                  </td>
                </tr>
              ))}
              {!rows.length ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-neutral-500">
                    Aucune demande
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function ConnectionRequestDetailPage() {
  const { requestId = '' } = useParams()
  const { token } = useAuth()
  const { t } = useI18n()
  const prompt = usePrompt()
  const navigate = useNavigate()
  const [row, setRow] = useState<ConnectionRequestRow | null>(null)
  usePageLocationDetail(row?.tenant?.name ?? null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const [pcdConfirmed, setPcdConfirmed] = useState(false)

  async function reload() {
    if (!token || !requestId) return
    const data = await fetchConnectionRequest(token, requestId)
    setRow(data)
    setWhatsapp(data.whatsappMessage || '')
  }

  useEffect(() => {
    reload().catch((err: Error) => setError(err.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, requestId])

  useEffect(() => {
    setPcdConfirmed(false)
  }, [requestId])

  function copy(text: string, key: string) {
    void navigator.clipboard.writeText(text)
    setCopied(key)
    setTimeout(() => setCopied(null), 1500)
  }

  if (!row) {
    return (
      <div className="space-y-3">
        <Link to="/requests" className="text-[12px] text-neutral-500 hover:underline">
          ← Demandes
        </Link>
        {error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : (
          <SkeletonCard lines={4} />
        )}
      </div>
    )
  }

  const setup = row.setup

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link to="/requests" className="text-[12px] text-neutral-500 hover:underline">
        ← Demandes
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">{row.tenant?.name}</h1>
          <p className="font-mono text-[13px] text-neutral-600">{row.externalAccountId}</p>
          <StatusPill status={row.status} />
        </div>
        <div className="flex flex-wrap gap-2">
          {row.status === 'REQUESTED' ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setBusy(true)
                markRequestInProgress(token!, row.id)
                  .then(() => reload())
                  .catch((err: Error) => setError(err.message))
                  .finally(() => setBusy(false))
              }}
            >
              Marquer en cours
            </Button>
          ) : null}
          {['REQUESTED', 'IN_PROGRESS', 'READY_TO_INSTALL'].includes(row.status) ? (
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => {
                void prompt({
                  title: t('dialog.rejectReason'),
                  label: t('dialog.rejectReason'),
                  placeholder: t('dialog.rejectReasonHint'),
                  required: false,
                  confirmLabel: t('common.confirm'),
                  cancelLabel: t('common.cancel'),
                }).then((reason) => {
                  if (reason == null) return
                  setBusy(true)
                  rejectConnectionRequest(token!, row.id, reason.trim() || undefined)
                    .then(() => navigate('/requests'))
                    .catch((err: Error) => setError(err.message))
                    .finally(() => setBusy(false))
                })
              }}
            >
              Refuser
            </Button>
          ) : null}
        </div>
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      {row.connection ? (
        <section className="space-y-2 rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800">
          <p className="text-[13px] text-neutral-600">
            {row.connection.status}
            {row.connection.lastError || row.connection.lastBootResyncError
              ? ` — ${t('apps.webhookRegisterError')}: ${
                  shopifyUserFacingError(
                    row.connection.lastBootResyncError || row.connection.lastError,
                    t('apps.shopify.pcdWebhookFix'),
                  ) ?? ''
                }`
              : ''}
          </p>
          {row.connection.shopifyOfflineToken === 'legacy' ? (
            <p className="text-[12px] font-medium text-amber-800 dark:text-amber-200">
              {t('apps.shopify.legacyToken')}
            </p>
          ) : null}
          {row.connection.shopifyReconnectRequired ? (
            <p className="text-[12px] font-medium text-red-600">{t('apps.shopify.reconnectRequired')}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {row.connection.shopifyReconnectRequired ? (
              <Button
                type="button"
                size="sm"
                disabled={busy || !token}
                onClick={() => {
                  if (!token || !row.connection) return
                  setBusy(true)
                  reauthorizeShopifyConnection(token, row.connection.id, row.tenantId)
                    .then((res) => window.open(res.authorizeUrl, '_blank', 'noopener,noreferrer'))
                    .catch((err: Error) => setError(err.message))
                    .finally(() => setBusy(false))
                }}
              >
                {t('apps.shopify.reconnect')}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || !token}
              onClick={() => {
                if (!token || !row.connection) return
                setBusy(true)
                reregisterConnectionWebhooks(token, row.connection.id, row.tenantId)
                  .then(() => reload())
                  .catch((err: Error) => setError(err.message))
                  .finally(() => setBusy(false))
              }}
            >
              {t('apps.retryWebhooks')}
            </Button>
          </div>
        </section>
      ) : null}

      {setup ? (
        <section className="space-y-3 rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800">
          <h2 className="text-sm font-semibold">Checklist Dev Dashboard</h2>
          <ol className="list-decimal space-y-1 pl-5 text-[13px] text-neutral-600">
            {setup.checklist.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ol>
          <CopyRow label="App URL" value={setup.appUrl} copied={copied} onCopy={copy} />
          <CopyRow label="Redirect URL" value={setup.redirectUrl} copied={copied} onCopy={copy} />
          <CopyRow label="Webhook URL" value={setup.webhookUrl} copied={copied} onCopy={copy} />
          <CopyRow label="Scopes" value={setup.scopes} copied={copied} onCopy={copy} />
          {setup.complianceWebhookUrls ? (
            <>
              <CopyRow
                label="GDPR data request"
                value={setup.complianceWebhookUrls.customersDataRequest}
                copied={copied}
                onCopy={copy}
              />
              <CopyRow
                label="GDPR customers redact"
                value={setup.complianceWebhookUrls.customersRedact}
                copied={copied}
                onCopy={copy}
              />
              <CopyRow
                label="GDPR shop redact"
                value={setup.complianceWebhookUrls.shopRedact}
                copied={copied}
                onCopy={copy}
              />
            </>
          ) : null}
          {setup.webhookTopics?.length ? (
            <p className="text-[12px] text-neutral-500">Topics: {setup.webhookTopics.join(', ')}</p>
          ) : null}
        </section>
      ) : null}

      {row.conflicts && row.conflicts.length > 0 ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-[13px] dark:border-amber-900 dark:bg-amber-950/30">
          <h2 className="font-semibold text-amber-900 dark:text-amber-100">Conflits autres tenants</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-amber-800 dark:text-amber-200">
            {row.conflicts.map((c) => (
              <li key={c.id}>
                {c.tenant?.name ?? c.tenantId} — {c.status}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {row.status !== 'COMPLETED' && row.status !== 'CANCELLED' && row.status !== 'REJECTED' ? (
        <section className="space-y-3 rounded-2xl border border-neutral-200 p-4 dark:border-neutral-800">
          <h2 className="text-sm font-semibold">Enregistrer l’app & marquer prêt</h2>
          <p className="text-[12px] text-neutral-500">
            Tenant et domaine préremplis. Collez Client ID / secret, puis générez le lien d’install.
          </p>
          <label className="block text-[13px]">
            Client ID
            <input value={clientId} onChange={(e) => setClientId(e.target.value)} className="mt-1 h-9 w-full rounded-md border px-2" />
          </label>
          <label className="block text-[13px]">
            Client secret
            <input
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              className="mt-1 h-9 w-full rounded-md border px-2"
            />
          </label>
          <label className="flex items-start gap-2 text-[13px] text-neutral-700 dark:text-neutral-200">
            <Checkbox
              checked={pcdConfirmed}
              onCheckedChange={(next) => setPcdConfirmed(next === true)}
              className="mt-0.5"
            />
            <span>{t('apps.requests.pcdConfirm')}</span>
          </label>
          <Button
            type="button"
            variant="primary"
            disabled={busy || !clientId || !clientSecret || !pcdConfirmed}
            onClick={() => {
              setBusy(true)
              registerFromConnectionRequest(token!, row.id, {
                clientId,
                clientSecret,
                protectedCustomerDataRequested: true,
              })
                .then((res) => {
                  setWhatsapp(res.whatsappMessage || '')
                  return reload()
                })
                .catch((err: Error) => setError(err.message))
                .finally(() => setBusy(false))
            }}
          >
            Marquer prêt
          </Button>
          {row.status === 'READY_TO_INSTALL' || row.installUrl ? (
            <div className="space-y-2">
              {row.installUrl ? (
                <CopyRow label="Lien stable" value={row.installUrl} copied={copied} onCopy={copy} />
              ) : (
                <p className="text-[12px] text-amber-700 dark:text-amber-300">
                  Pas encore de lien stable — cliquez « Régénérer le lien ».
                </p>
              )}
              <p className="text-[11px] text-neutral-500">
                Lien After Lead (valable 14 jours). Le state OAuth Shopify est régénéré à chaque clic.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || row.status !== 'READY_TO_INSTALL'}
                onClick={() => {
                  setBusy(true)
                  regenerateInstallLink(token!, row.id)
                    .then((res) => {
                      setWhatsapp(res.whatsappMessage || '')
                      return reload()
                    })
                    .catch((err: Error) => setError(err.message))
                    .finally(() => setBusy(false))
                }}
              >
                Régénérer le lien
              </Button>
            </div>
          ) : null}
          {whatsapp ? (
            <div className="space-y-2">
              <p className="text-[13px] font-medium">Message WhatsApp</p>
              <pre className="whitespace-pre-wrap rounded-lg bg-neutral-50 p-3 text-[12px] dark:bg-neutral-900">{whatsapp}</pre>
              <Button type="button" variant="outline" onClick={() => copy(whatsapp, 'wa')}>
                {copied === 'wa' ? <Check className="size-4" /> : <ClipboardCopy className="size-4" />}
                Copier le message
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  )
}

function CopyRow({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string
  value: string
  copied: string | null
  onCopy: (text: string, key: string) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-[12px]">
      <span className="w-28 shrink-0 font-medium text-neutral-600">{label}</span>
      <code className="min-w-0 flex-1 break-all rounded bg-neutral-100 px-2 py-1 dark:bg-neutral-800">{value}</code>
      <Button type="button" size="sm" variant="outline" onClick={() => onCopy(value, label)}>
        {copied === label ? <Check className="size-3.5" /> : <ClipboardCopy className="size-3.5" />}
      </Button>
    </div>
  )
}

function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={cn(
        'mt-1 inline-flex rounded-md px-2 py-0.5 text-[11px] font-medium',
        status === 'READY_TO_INSTALL' && 'bg-teal-50 text-teal-800',
        status === 'REQUESTED' && 'bg-amber-50 text-amber-800',
        status === 'IN_PROGRESS' && 'bg-blue-50 text-blue-800',
        status === 'COMPLETED' && 'bg-green-50 text-green-700',
        status === 'REJECTED' && 'bg-red-50 text-red-700',
        status === 'CANCELLED' && 'bg-neutral-100 text-neutral-600',
      )}
    >
      {STATUS_LABEL[status] ?? status}
    </span>
  )
}
