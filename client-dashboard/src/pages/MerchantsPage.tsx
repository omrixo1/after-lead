import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Loader2, Plus } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { registerShopifyApp } from '@/lib/apps-api'
import {
  createPlatformTenant,
  disablePlatformTenantMember,
  enablePlatformTenantMember,
  fetchPlatformTenant,
  fetchPlatformTenantActivity,
  fetchPlatformTenantConnections,
  fetchPlatformTenantMembers,
  fetchPlatformTenants,
  type PlatformTenantDetail,
  type PlatformTenantListItem,
  type PlatformTenantMember,
} from '@/lib/platform-tenants-api'
import { cn } from '@/lib/utils'

export function MerchantsPage() {
  const { token } = useAuth()
  const [rows, setRows] = useState<PlatformTenantListItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [ownerEmail, setOwnerEmail] = useState('')
  const [inviteLink, setInviteLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function reload() {
    if (!token) return
    setLoading(true)
    try {
      setRows(await fetchPlatformTenants(token))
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
  }, [token])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">Marchands</h1>
          <p className="text-[13px] text-neutral-500">Espaces tenants de la plateforme</p>
        </div>
        <Button type="button" onClick={() => { setCreateOpen(true); setInviteLink(null) }}>
          <Plus className="size-4" />
          Créer un marchand
        </Button>
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {loading ? (
        <div className="flex items-center gap-2 text-sm text-neutral-500">
          <Loader2 className="size-4 animate-spin" /> Chargement…
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-neutral-100 text-left text-[11px] uppercase tracking-wide text-neutral-500 dark:border-neutral-800">
                <th className="px-4 py-2">Nom</th>
                <th className="px-4 py-2">Owner</th>
                <th className="px-4 py-2">Membres</th>
                <th className="px-4 py-2">Apps</th>
                <th className="px-4 py-2">Commandes</th>
                <th className="px-4 py-2">Statut</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} className="border-b border-neutral-50 last:border-0 dark:border-neutral-800">
                  <td className="px-4 py-3">
                    <Link to={`/merchants/${t.id}`} className="font-medium hover:underline">
                      {t.name}
                    </Link>
                    <div className="text-[12px] text-neutral-500">{t.slug}</div>
                  </td>
                  <td className="px-4 py-3 text-neutral-600">{t.owner?.email ?? '—'}</td>
                  <td className="px-4 py-3">{t.membersCount}</td>
                  <td className="px-4 py-3">{t.connectionsCount}</td>
                  <td className="px-4 py-3">{t.ordersCount}</td>
                  <td className="px-4 py-3">{t.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Créer un marchand</DialogTitle>
            <DialogDescription>Crée le tenant et envoie une invitation OWNER.</DialogDescription>
          </DialogHeader>
          {inviteLink ? (
            <code className="block break-all rounded-md bg-neutral-100 p-2 text-xs dark:bg-neutral-800">
              {inviteLink}
            </code>
          ) : (
            <div className="space-y-3">
              <label className="block space-y-1 text-sm">
                <span>Nom</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9 w-full rounded-md border px-3"
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Email owner</span>
                <input
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  className="h-9 w-full rounded-md border px-3"
                />
              </label>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Fermer
            </Button>
            {!inviteLink ? (
              <Button
                type="button"
                disabled={busy || !name.trim() || !ownerEmail.trim()}
                onClick={() => {
                  if (!token) return
                  setBusy(true)
                  createPlatformTenant(token, { name: name.trim(), ownerEmail: ownerEmail.trim() })
                    .then((res) => {
                      setInviteLink(res.invitation.inviteLink)
                      void reload()
                    })
                    .catch((err: Error) => setError(err.message))
                    .finally(() => setBusy(false))
                }}
              >
                Créer
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

const TABS = ['infos', 'users', 'integrations', 'activity'] as const
type Tab = (typeof TABS)[number]

export function MerchantDetailPage() {
  const { tenantId = '' } = useParams()
  const { token } = useAuth()
  const [tab, setTab] = useState<Tab>('infos')
  const [tenant, setTenant] = useState<PlatformTenantDetail | null>(null)
  const [members, setMembers] = useState<PlatformTenantMember[]>([])
  const [connections, setConnections] = useState<
    Array<{ id: string; provider: string; name: string; status: string; externalAccountId: string }>
  >([])
  const [activity, setActivity] = useState<
    Array<{ id: string; action: string; description: string; createdAt: string }>
  >([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [shop, setShop] = useState('')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')

  useEffect(() => {
    if (!token || !tenantId) return
    fetchPlatformTenant(token, tenantId)
      .then(setTenant)
      .catch((err: Error) => setError(err.message))
  }, [token, tenantId])

  useEffect(() => {
    if (!token || !tenantId) return
    if (tab === 'users') {
      fetchPlatformTenantMembers(token, tenantId)
        .then(setMembers)
        .catch((err: Error) => setError(err.message))
    }
    if (tab === 'integrations') {
      fetchPlatformTenantConnections(token, tenantId)
        .then(setConnections)
        .catch((err: Error) => setError(err.message))
    }
    if (tab === 'activity') {
      fetchPlatformTenantActivity(token, tenantId)
        .then((res) => setActivity(res.rows))
        .catch((err: Error) => setError(err.message))
    }
  }, [token, tenantId, tab])

  return (
    <div className="space-y-4">
      <div>
        <Link to="/merchants" className="text-[12px] text-neutral-500 hover:underline">
          ← Marchands
        </Link>
        <h1 className="text-lg font-semibold">{tenant?.name ?? 'Détail marchand'}</h1>
        <p className="text-[13px] text-neutral-500">{tenant?.slug}</p>
      </div>
      <div className="flex gap-2 border-b border-neutral-200 text-[13px] dark:border-neutral-800">
        {(
          [
            ['infos', 'Infos'],
            ['users', 'Utilisateurs'],
            ['integrations', 'Intégrations'],
            ['activity', 'Activité'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              'border-b-2 px-3 py-2',
              tab === id
                ? 'border-teal-600 font-medium text-teal-800 dark:text-teal-200'
                : 'border-transparent text-neutral-500',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      {tab === 'infos' && tenant ? (
        <dl className="grid max-w-lg gap-3 rounded-xl border border-neutral-200 p-4 text-sm dark:border-neutral-800">
          <div>
            <dt className="text-neutral-500">ID</dt>
            <dd className="font-mono text-[12px]">{tenant.id}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">Créé</dt>
            <dd>{new Date(tenant.createdAt).toLocaleString()}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">Compteurs</dt>
            <dd>
              {tenant._count.memberships} membres · {tenant._count.appConnections} apps ·{' '}
              {tenant._count.orders} commandes
            </dd>
          </div>
        </dl>
      ) : null}

      {tab === 'users' ? (
        <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b text-left text-[11px] uppercase text-neutral-500">
                <th className="px-3 py-2">Email</th>
                <th className="px-3 py-2">Rôle</th>
                <th className="px-3 py-2">Statut</th>
                <th className="px-3 py-2 text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id} className="border-b last:border-0">
                  <td className="px-3 py-2">
                    <div className="font-medium">{m.user.fullName || m.user.email}</div>
                    <div className="text-[12px] text-neutral-500">{m.user.email}</div>
                  </td>
                  <td className="px-3 py-2">{m.role}</td>
                  <td className="px-3 py-2">{m.disabledAt ? 'Désactivé' : m.user.status}</td>
                  <td className="px-3 py-2 text-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        if (!token) return
                        setBusy(true)
                        const op = m.disabledAt
                          ? enablePlatformTenantMember(token, tenantId, m.id)
                          : disablePlatformTenantMember(token, tenantId, m.id)
                        op.then(() => fetchPlatformTenantMembers(token, tenantId).then(setMembers))
                          .catch((err: Error) => setError(err.message))
                          .finally(() => setBusy(false))
                      }}
                    >
                      {m.disabledAt ? 'Activer' : 'Désactiver'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'integrations' ? (
        <div className="space-y-4">
          <ul className="divide-y rounded-xl border border-neutral-200 dark:border-neutral-800">
            {connections.map((c) => (
              <li key={c.id} className="flex justify-between px-3 py-2 text-[13px]">
                <span>
                  {c.provider} · {c.name}
                </span>
                <span className="text-neutral-500">
                  {c.status} · {c.externalAccountId}
                </span>
              </li>
            ))}
            {!connections.length ? (
              <li className="px-3 py-6 text-center text-sm text-neutral-500">Aucune connexion</li>
            ) : null}
          </ul>
          <div className="max-w-md space-y-2 rounded-xl border border-neutral-200 p-4 dark:border-neutral-800">
            <h3 className="text-sm font-medium">Enregistrer Shopify (OAuth)</h3>
            <input
              placeholder="shop.myshopify.com"
              value={shop}
              onChange={(e) => setShop(e.target.value)}
              className="h-9 w-full rounded-md border px-3 text-sm"
            />
            <input
              placeholder="Client ID"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              className="h-9 w-full rounded-md border px-3 text-sm"
            />
            <input
              placeholder="Client secret"
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              className="h-9 w-full rounded-md border px-3 text-sm"
            />
            <Button
              type="button"
              disabled={busy || !shop || !clientId || !clientSecret || !token}
              onClick={() => {
                setBusy(true)
                registerShopifyApp(token!, {
                  tenantId,
                  shop,
                  clientId,
                  clientSecret,
                  frontendPath: `/merchants/${tenantId}`,
                })
                  .then(() => fetchPlatformTenantConnections(token!, tenantId).then(setConnections))
                  .catch((err: Error) => setError(err.message))
                  .finally(() => setBusy(false))
              }}
            >
              Enregistrer
            </Button>
          </div>
        </div>
      ) : null}

      {tab === 'activity' ? (
        <ul className="divide-y rounded-xl border border-neutral-200 text-[13px] dark:border-neutral-800">
          {activity.map((row) => (
            <li key={row.id} className="px-3 py-2">
              <div className="font-medium">{row.action}</div>
              <div className="text-neutral-500">
                {row.description} · {new Date(row.createdAt).toLocaleString()}
              </div>
            </li>
          ))}
          {!activity.length ? (
            <li className="px-3 py-6 text-center text-neutral-500">Aucune activité</li>
          ) : null}
        </ul>
      ) : null}
    </div>
  )
}
