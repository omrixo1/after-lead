import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Copy, Plus, Stethoscope } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { usePageLocationDetail } from '@/components/layout/page-location-detail'
import { apiTextOr } from '@/lib/api-text'
import { useI18n, getAppLocale } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { OwnerPasswordField } from '@/components/OwnerPasswordField'
import { PageHeader, SkeletonTable, SkeletonText } from '@afterlead/ui'
import { MerchantAiQuotaTab } from '@/pages/platform/MerchantAiQuotaTab'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import {
  diagnoseShopifyWebhooks,
  fetchAppReceipts,
  fetchConnectionWebhooks,
  reauthorizeShopifyConnection,
  registerShopifyApp,
  reregisterConnectionWebhooks,
  type ShopifyWebhooksCheck,
  type ShopifyWebhooksReregister,
  type WebhookDiagnoseCheck,
  type WebhookReceiptRow,
} from '@/lib/apps-api'
import { generateOwnerPassword, ownerPasswordOk } from '@/lib/owner-password'
import {
  createPlatformTenant,
  disablePlatformTenantMember,
  enablePlatformTenantMember,
  fetchPlatformTenant,
  fetchPlatformTenantActivity,
  fetchPlatformTenantConnections,
  fetchPlatformTenantInvitations,
  fetchPlatformTenantMembers,
  fetchPlatformTenants,
  resendPlatformTenantInvitation,
  resetPlatformOwnerPassword,
  revokePlatformTenantInvitation,
  type PlatformTenantConnection,
  type PlatformTenantCredentials,
  type PlatformTenantDetail,
  type PlatformTenantInvitation,
  type PlatformTenantListItem,
  type PlatformTenantMember,
} from '@/lib/platform-tenants-api'
import { cn } from '@/lib/utils'
import { formatDateTime, shopifyUserFacingError } from '@afterlead/shared'

type OwnerAccessMode = 'password' | 'invite'

export function MerchantsPage() {
  const { token } = useAuth()
  const { t } = useI18n()
  const navigate = useNavigate()
  const [rows, setRows] = useState<PlatformTenantListItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState('')
  const [ownerFullName, setOwnerFullName] = useState('')
  const [ownerEmail, setOwnerEmail] = useState('')
  const [ownerPhone, setOwnerPhone] = useState('')
  const [warehouseGovernorate, setWarehouseGovernorate] = useState('')
  const [warehouseCity, setWarehouseCity] = useState('')
  const [warehouseAddress, setWarehouseAddress] = useState('')
  const [accessMode, setAccessMode] = useState<OwnerAccessMode>('password')
  const [ownerPassword, setOwnerPassword] = useState('')
  const [inviteLink, setInviteLink] = useState<string | null>(null)
  const [whatsappLink, setWhatsappLink] = useState<string | null>(null)
  const [credentials, setCredentials] = useState<PlatformTenantCredentials | null>(null)
  const [busy, setBusy] = useState(false)

  function resetCreateForm() {
    setName('')
    setOwnerFullName('')
    setOwnerEmail('')
    setOwnerPhone('')
    setWarehouseGovernorate('')
    setWarehouseCity('')
    setWarehouseAddress('')
    setAccessMode('password')
    setOwnerPassword('')
    setInviteLink(null)
    setWhatsappLink(null)
    setCredentials(null)
  }

  function closeCreateModal() {
    setCreateOpen(false)
    // Clear password from memory when closing.
    setOwnerPassword('')
    setCredentials(null)
  }

  function statusLabel(status: string) {
    if (status === 'invited' || status === 'pending_owner') return 'Invitée'
    if (status === 'active') return 'Active'
    if (status === 'expired') return 'Expirée'
    return status
  }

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
      <PageHeader
        title="Marchands"
        subtitle="Espaces tenants de la plateforme"
        className="mb-0"
        actions={
          <Button
            onClick={() => {
              resetCreateForm()
              setCreateOpen(true)
            }}
          >
            <Plus className="size-4" />
            Créer un marchand
          </Button>
        }
      />
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {loading && rows.length === 0 ? (
        <SkeletonTable
          rows={6}
          columnWidths={['1.4fr', '1.4fr', '0.7fr', '0.7fr', '0.8fr', '0.8fr', '120px']}
          cellKinds={['long', 'medium', 'short', 'short', 'short', 'badge', 'icon']}
        />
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
                <th className="px-4 py-2 text-end">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr
                  key={t.id}
                  role="link"
                  tabIndex={0}
                  aria-label={`Ouvrir le marchand ${t.name}`}
                  className="cursor-pointer border-b border-neutral-50 last:border-0 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-white/[0.04]"
                  onClick={() => navigate(`/merchants/${t.id}`)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      navigate(`/merchants/${t.id}`)
                    }
                  }}
                >
                  <td className="px-4 py-3">
                    <div className="font-medium">{t.name}</div>
                    <div className="text-[12px] text-neutral-500">{t.slug}</div>
                  </td>
                  <td className="px-4 py-3 text-neutral-600">{t.owner?.email ?? '—'}</td>
                  <td className="px-4 py-3">{t.membersCount}</td>
                  <td className="px-4 py-3">{t.connectionsCount}</td>
                  <td className="px-4 py-3">{t.ordersCount}</td>
                  <td className="px-4 py-3">{statusLabel(t.status)}</td>
                  <td className="px-4 py-3 text-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation()
                        navigate(`/merchants/${t.id}`)
                      }}
                    >
                      Ouvrir
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={createOpen}
        onOpenChange={(open) => {
          if (!open) closeCreateModal()
          else setCreateOpen(true)
        }}
      >
        <ModalContent size="md">
          <ModalHeader
            title="Créer un marchand"
            description={t('merchants.create.description')}
            onClose={closeCreateModal}
          />
          <ModalBody>
            {credentials ? (
              <CredentialsHandoffCard
                credentials={credentials}
                whatsappLink={whatsappLink}
                onClearPassword={() =>
                  setCredentials((c) => (c ? { ...c, temporaryPassword: '' } : null))
                }
              />
            ) : inviteLink ? (
              <div className="space-y-3">
                <code className="block break-all rounded-md bg-neutral-100 p-2 text-xs dark:bg-neutral-800">
                  {inviteLink}
                </code>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void navigator.clipboard.writeText(inviteLink)}
                  >
                    Copier le lien
                  </Button>
                  {whatsappLink ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => window.open(whatsappLink, '_blank', 'noopener,noreferrer')}
                    >
                      {t('merchants.credentials.whatsapp')}
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <ModalFieldLabel>Nom de l’entreprise</ModalFieldLabel>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-9 w-full rounded-md border px-3"
                  />
                </div>
                <div>
                  <ModalFieldLabel>Nom complet du propriétaire</ModalFieldLabel>
                  <input
                    value={ownerFullName}
                    onChange={(e) => setOwnerFullName(e.target.value)}
                    className="h-9 w-full rounded-md border px-3"
                  />
                </div>
                <div>
                  <ModalFieldLabel>E-mail du propriétaire</ModalFieldLabel>
                  <input
                    type="email"
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    className="h-9 w-full rounded-md border px-3"
                  />
                </div>
                <div>
                  <ModalFieldLabel>Téléphone (optionnel)</ModalFieldLabel>
                  <input
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    className="h-9 w-full rounded-md border px-3"
                    placeholder="+216 …"
                  />
                </div>
                <div>
                  <ModalFieldLabel>{t('merchants.create.gov')}</ModalFieldLabel>
                  <input
                    value={warehouseGovernorate}
                    onChange={(e) => setWarehouseGovernorate(e.target.value)}
                    className="h-9 w-full rounded-md border px-3"
                  />
                </div>
                <div>
                  <ModalFieldLabel>{t('merchants.create.city')}</ModalFieldLabel>
                  <input
                    value={warehouseCity}
                    onChange={(e) => setWarehouseCity(e.target.value)}
                    className="h-9 w-full rounded-md border px-3"
                  />
                </div>
                <div>
                  <ModalFieldLabel>{t('merchants.create.address')}</ModalFieldLabel>
                  <input
                    value={warehouseAddress}
                    onChange={(e) => setWarehouseAddress(e.target.value)}
                    className="h-9 w-full rounded-md border px-3"
                  />
                </div>

                <fieldset className="space-y-2">
                  <legend className="text-[13px] font-medium text-neutral-800 dark:text-neutral-100">
                    {t('merchants.ownerAccess')}
                  </legend>
                  <div className="grid gap-2">
                    <AccessModeCard
                      selected={accessMode === 'password'}
                      title={t('merchants.access.password')}
                      description={t('merchants.access.passwordHint')}
                      onSelect={() => setAccessMode('password')}
                    />
                    <AccessModeCard
                      selected={accessMode === 'invite'}
                      title={t('merchants.access.invite')}
                      description={t('merchants.access.inviteHint')}
                      onSelect={() => setAccessMode('invite')}
                    />
                  </div>
                </fieldset>

                {accessMode === 'password' ? (
                  <OwnerPasswordField value={ownerPassword} onChange={setOwnerPassword} />
                ) : null}
              </div>
            )}
          </ModalBody>
          <ModalFooter>
            <Button type="button" variant="ghost" onClick={closeCreateModal}>
              {t('merchants.close')}
            </Button>
            {!credentials && !inviteLink ? (
              <Button
                type="button"
                variant="primary"
                loading={busy}
                disabled={
                  busy ||
                  !name.trim() ||
                  !ownerEmail.trim() ||
                  !ownerFullName.trim() ||
                  !warehouseGovernorate.trim() ||
                  !warehouseCity.trim() ||
                  !warehouseAddress.trim() ||
                  (accessMode === 'password' && !ownerPasswordOk(ownerPassword))
                }
                onClick={() => {
                  if (!token) return
                  setBusy(true)
                  setError(null)
                  createPlatformTenant(token, {
                    name: name.trim(),
                    ownerEmail: ownerEmail.trim(),
                    ownerFullName: ownerFullName.trim(),
                    ...(ownerPhone.trim() ? { ownerPhone: ownerPhone.trim() } : {}),
                    warehouseGovernorate: warehouseGovernorate.trim(),
                    warehouseCity: warehouseCity.trim(),
                    warehouseAddress: warehouseAddress.trim(),
                    ...(accessMode === 'password' ? { ownerPassword } : {}),
                  })
                    .then((res) => {
                      if (res.credentials) {
                        setCredentials(res.credentials)
                        setWhatsappLink(res.whatsappLink)
                        setOwnerPassword('')
                      } else if (res.invitation) {
                        setInviteLink(res.invitation.inviteLink)
                        setWhatsappLink(res.invitation.whatsappLink ?? res.whatsappLink)
                      }
                      void reload()
                    })
                    .catch((err: Error) => setError(err.message))
                    .finally(() => setBusy(false))
                }}
              >
                Créer
              </Button>
            ) : null}
          </ModalFooter>
        </ModalContent>
      </Modal>
    </div>
  )
}

function AccessModeCard({
  selected,
  title,
  description,
  onSelect,
}: {
  selected: boolean
  title: string
  description: string
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'rounded-xl border px-3 py-2.5 text-start transition-colors',
        selected
          ? 'border-teal-600 bg-teal-50/80 dark:border-teal-500 dark:bg-teal-950/40'
          : 'border-neutral-200 hover:border-neutral-300 dark:border-neutral-700 dark:hover:border-neutral-600',
      )}
    >
      <div className="flex items-start gap-2">
        <span
          className={cn(
            'mt-0.5 size-4 shrink-0 rounded-full border-2',
            selected ? 'border-teal-600 bg-teal-600' : 'border-neutral-300 dark:border-neutral-600',
          )}
          aria-hidden
        />
        <span>
          <span className="block text-[13px] font-medium text-neutral-900 dark:text-neutral-50">
            {title}
          </span>
          <span className="mt-0.5 block text-[12px] text-neutral-500 dark:text-neutral-400">
            {description}
          </span>
        </span>
      </div>
    </button>
  )
}

function CredentialsHandoffCard({
  credentials,
  whatsappLink,
  onClearPassword,
}: {
  credentials: PlatformTenantCredentials
  whatsappLink: string | null
  onClearPassword?: () => void
}) {
  const { t } = useI18n()
  const [copiedAll, setCopiedAll] = useState(false)
  const passwordVisible = Boolean(credentials.temporaryPassword)
  const blob = [
    `${t('merchants.credentials.loginUrl')} : ${credentials.loginUrl}`,
    `${t('merchants.credentials.email')} : ${credentials.email}`,
    passwordVisible
      ? `${t('merchants.credentials.password')} : ${credentials.temporaryPassword}`
      : null,
  ]
    .filter(Boolean)
    .join('\n')

  return (
    <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/40 p-3 dark:border-teal-900 dark:bg-teal-950/30">
      <p className="text-[13px] font-semibold text-teal-900 dark:text-teal-100">
        {t('merchants.credentials.title')}
      </p>
      <dl className="space-y-2 text-[13px]">
        <div>
          <dt className="text-neutral-500">{t('merchants.credentials.loginUrl')}</dt>
          <dd className="break-all font-mono text-[12px]">{credentials.loginUrl}</dd>
        </div>
        <div>
          <dt className="text-neutral-500">{t('merchants.credentials.email')}</dt>
          <dd>{credentials.email}</dd>
        </div>
        <div>
          <dt className="text-neutral-500">{t('merchants.credentials.password')}</dt>
          <dd className="font-mono text-[12px]">
            {passwordVisible ? credentials.temporaryPassword : t('merchants.credentials.cleared')}
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!passwordVisible}
          onClick={() => {
            void navigator.clipboard.writeText(credentials.temporaryPassword)
          }}
        >
          <Copy className="size-3.5" />
          {t('merchants.credentials.copyPassword')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!passwordVisible}
          onClick={() => {
            void navigator.clipboard.writeText(blob).then(() => {
              setCopiedAll(true)
              onClearPassword?.()
              window.setTimeout(() => setCopiedAll(false), 1500)
            })
          }}
        >
          {copiedAll ? t('merchants.credentials.copied') : t('merchants.credentials.copyAll')}
        </Button>
        {whatsappLink ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => window.open(whatsappLink, '_blank', 'noopener,noreferrer')}
          >
            {t('merchants.credentials.whatsapp')}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

const TABS = ['infos', 'users', 'integrations', 'activity', 'ai'] as const
type Tab = (typeof TABS)[number]

export function MerchantDetailPage() {
  const { tenantId = '' } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const { token } = useAuth()
  const { locale, t } = useI18n()
  const tabParam = searchParams.get('tab')
  const initialTab: Tab =
    tabParam && (TABS as readonly string[]).includes(tabParam)
      ? (tabParam as Tab)
      : 'infos'
  const [tab, setTab] = useState<Tab>(initialTab)

  useEffect(() => {
    if (tabParam && (TABS as readonly string[]).includes(tabParam)) {
      setTab(tabParam as Tab)
    }
  }, [tabParam])

  function selectTab(next: Tab) {
    setTab(next)
    setSearchParams(next === 'infos' ? {} : { tab: next }, { replace: true })
  }
  const [tenant, setTenant] = useState<PlatformTenantDetail | null>(null)
  usePageLocationDetail(tenant?.name ?? null)
  const [members, setMembers] = useState<PlatformTenantMember[]>([])
  const [invitations, setInvitations] = useState<PlatformTenantInvitation[]>([])
  const [lastInviteLink, setLastInviteLink] = useState<string | null>(null)
  const [lastWhatsappLink, setLastWhatsappLink] = useState<string | null>(null)
  const [connections, setConnections] = useState<PlatformTenantConnection[]>([])
  const [activity, setActivity] = useState<
    Array<{ id: string; action: string; description: string; createdAt: string }>
  >([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [resetPassword, setResetPassword] = useState('')
  const [resetResult, setResetResult] = useState<{
    loginUrl: string
    email: string
    temporaryPassword: string
    whatsappLink: string | null
  } | null>(null)
  const [shop, setShop] = useState('')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [webhookBusy, setWebhookBusy] = useState(false)
  const [webhookRow, setWebhookRow] = useState<{
    id: string
    name: string
    externalAccountId: string
  } | null>(null)
  const [webhookCheck, setWebhookCheck] = useState<ShopifyWebhooksCheck | null>(null)
  const [webhookReregister, setWebhookReregister] = useState<ShopifyWebhooksReregister | null>(null)
  const [selectedConnId, setSelectedConnId] = useState<string | null>(null)
  const [receipts, setReceipts] = useState<WebhookReceiptRow[]>([])
  const [diagnoseBusy, setDiagnoseBusy] = useState(false)
  const [diagnoseChecks, setDiagnoseChecks] = useState<WebhookDiagnoseCheck[] | null>(null)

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
      fetchPlatformTenantInvitations(token, tenantId)
        .then(setInvitations)
        .catch((err: Error) => setError(err.message))
    }
    if (tab === 'integrations') {
      fetchPlatformTenantConnections(token, tenantId)
        .then((rows) => {
          setConnections(rows)
          if (!selectedConnId && rows[0]) setSelectedConnId(rows[0].id)
        })
        .catch((err: Error) => setError(err.message))
    }
    if (tab === 'activity') {
      fetchPlatformTenantActivity(token, tenantId)
        .then((res) => setActivity(res.rows))
        .catch((err: Error) => setError(err.message))
    }
  }, [token, tenantId, tab])

  useEffect(() => {
    if (!token || !tenantId || !selectedConnId || tab !== 'integrations') {
      setReceipts([])
      return
    }
    fetchAppReceipts(token, selectedConnId, tenantId)
      .then(setReceipts)
      .catch(() => setReceipts([]))
  }, [token, tenantId, selectedConnId, tab])

  const selectedConn = connections.find((c) => c.id === selectedConnId) ?? null

  return (
    <div className="space-y-4">
      <div>
        <Link to="/merchants" className="text-[12px] text-neutral-500 hover:underline">
          ← Marchands
        </Link>
        <PageHeader
          title={tenant?.name ?? 'Détail marchand'}
          subtitle={tenant?.slug}
          className="mb-0 mt-1"
        />
      </div>
      <div className="flex gap-2 border-b border-neutral-200 text-[13px] dark:border-neutral-800">
        {(
          [
            ['infos', 'Infos'],
            ['users', 'Utilisateurs'],
            ['integrations', 'Intégrations'],
            ['activity', 'Activité'],
            ['ai', 'IA'],
          ] as const
        ).map(([id, label]) => (
          <Button
            key={id}
            variant="ghost"
            onClick={() => selectTab(id)}
            className={cn(
              'h-auto rounded-none border-b-2 px-3 py-2 active:scale-100',
              tab === id
                ? 'border-teal-600 font-medium text-teal-800 dark:text-teal-200'
                : 'border-transparent text-neutral-500',
            )}
          >
            {label}
          </Button>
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
            <dd>{formatDateTime(tenant.createdAt, getAppLocale())}</dd>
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
        <div className="space-y-4">
          {invitations.length > 0 ? (
            <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
              <div className="border-b px-3 py-2 text-[12px] font-medium text-neutral-600">
                Invitations
              </div>
              {lastInviteLink ? (
                <div className="space-y-2 border-b bg-neutral-50 px-3 py-2 text-[12px] dark:bg-white/[0.03]">
                  <code className="block break-all">{lastInviteLink}</code>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void navigator.clipboard.writeText(lastInviteLink)}
                    >
                      Copier le lien
                    </Button>
                    {lastWhatsappLink ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          window.open(lastWhatsappLink, '_blank', 'noopener,noreferrer')
                        }
                      >
                        Envoyer par WhatsApp
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b text-left text-[11px] uppercase text-neutral-500">
                    <th className="px-3 py-2">E-mail</th>
                    <th className="px-3 py-2">Rôle</th>
                    <th className="px-3 py-2">Statut</th>
                    <th className="px-3 py-2 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {invitations.map((inv) => (
                    <tr key={inv.id} className="border-b last:border-0">
                      <td className="px-3 py-2">{inv.email}</td>
                      <td className="px-3 py-2">{inv.role}</td>
                      <td className="px-3 py-2">
                        {inv.status === 'invited'
                          ? 'Invitée'
                          : inv.status === 'active'
                            ? 'Active'
                            : 'Expirée'}
                      </td>
                      <td className="px-3 py-2 text-end">
                        <div className="flex flex-wrap justify-end gap-1">
                          {inv.status !== 'active' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => {
                                if (!token) return
                                setBusy(true)
                                resendPlatformTenantInvitation(token, tenantId, inv.id)
                                  .then((res) => {
                                    setLastInviteLink(res.inviteLink)
                                    setLastWhatsappLink(res.whatsappLink)
                                    return fetchPlatformTenantInvitations(token, tenantId).then(
                                      setInvitations,
                                    )
                                  })
                                  .catch((err: Error) => setError(err.message))
                                  .finally(() => setBusy(false))
                              }}
                            >
                              Renvoyer l’invitation
                            </Button>
                          ) : null}
                          {inv.status === 'invited' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => {
                                if (!token) return
                                setBusy(true)
                                revokePlatformTenantInvitation(token, tenantId, inv.id)
                                  .then(() =>
                                    fetchPlatformTenantInvitations(token, tenantId).then(
                                      setInvitations,
                                    ),
                                  )
                                  .catch((err: Error) => setError(err.message))
                                  .finally(() => setBusy(false))
                              }}
                            >
                              Révoquer
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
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
                      <div className="flex flex-wrap justify-end gap-1">
                        {m.role === 'OWNER' && !m.disabledAt ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => {
                              setResetPassword(generateOwnerPassword())
                              setResetResult(null)
                              setResetOpen(true)
                            }}
                          >
                            {t('merchants.reset.password')}
                          </Button>
                        ) : null}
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
                            op.then(() =>
                              fetchPlatformTenantMembers(token, tenantId).then(setMembers),
                            )
                              .catch((err: Error) => setError(err.message))
                              .finally(() => setBusy(false))
                          }}
                        >
                          {m.disabledAt ? 'Activer' : 'Désactiver'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === 'integrations' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-teal-200 bg-teal-50/50 px-3 py-2 text-[13px] dark:border-teal-900 dark:bg-teal-950/30">
            <Link to="/requests" className="font-medium text-teal-800 hover:underline dark:text-teal-200">
              Voir les demandes de connexion Shopify →
            </Link>
            <span className="mx-2 text-neutral-400">·</span>
            <Link to="/monitoring" className="font-medium text-teal-800 hover:underline dark:text-teal-200">
              Monitoring
            </Link>
            <span className="mx-2 text-neutral-400">·</span>
            <Link to="/integrations/shopify" className="font-medium text-teal-800 hover:underline dark:text-teal-200">
              Intégrations Shopify
            </Link>
          </div>
          <ul className="divide-y rounded-xl border border-neutral-200 dark:border-neutral-800">
            {connections.map((c) => {
              const missedByWebhook = c.missedByWebhook ?? 0
              const silent = c.status === 'CONNECTED' && (missedByWebhook > 0 || c.webhookDeliveryFailed === true)
              const selected = selectedConnId === c.id
              return (
                <li
                  key={c.id}
                  className={cn(
                    'cursor-pointer px-3 py-3 text-[13px] transition-colors',
                    selected ? 'bg-neutral-50 dark:bg-white/[0.04]' : 'hover:bg-neutral-50/70 dark:hover:bg-white/[0.02]',
                  )}
                  onClick={() => {
                    setSelectedConnId(c.id)
                    setDiagnoseChecks(null)
                  }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium">
                        {c.provider} · {c.name}
                      </div>
                      <div className="text-[12px] text-neutral-500">
                        {c.status} · {c.externalAccountId}
                      </div>
                      <div className="mt-1 space-y-0.5 text-[12px] text-neutral-600 dark:text-neutral-400">
                        <p>
                          Dernier webhook :{' '}
                          {c.lastWebhookAt ? formatDateTime(c.lastWebhookAt, getAppLocale()) : 'jamais'}
                        </p>
                        <p>
                          Dernière sync :{' '}
                          {c.lastSyncAt || c.lastReconciledAt
                            ? formatDateTime(c.lastReconciledAt ?? c.lastSyncAt!, getAppLocale())
                            : 'jamais'}
                        </p>
                        <p>{t('apps.shopify.missedByWebhook', { count: missedByWebhook })}</p>
                        {(c.authFailureCount ?? 0) > 0 ? (
                          <p className="font-medium text-red-600">
                            Auth failures : {c.authFailureCount}
                            {c.lastError
                              ? ` — ${shopifyUserFacingError(c.lastError, t('apps.shopify.pcdWebhookFix'))}`
                              : ''}
                          </p>
                        ) : null}
                        {silent ? (
                          <p className="font-medium text-amber-800 dark:text-amber-200">
                            {c.webhookDeliveryFailed
                              ? t('apps.shopify.webhookDeliveryFailed')
                              : t('apps.shopify.missedByWebhook', { count: missedByWebhook })}
                          </p>
                        ) : null}
                        {c.scopesNeedUpdate ? (
                          <p className="text-amber-800 dark:text-amber-200">
                            Scopes manquants : {(c.missingScopes ?? []).join(', ') || 'oui'}
                          </p>
                        ) : null}
                        {c.grantedScopes?.length ? (
                          <p className="truncate text-[11px] text-neutral-500" title={c.grantedScopes.join(', ')}>
                            Granted : {c.grantedScopes.join(', ')}
                          </p>
                        ) : null}
                        {c.shopifyOfflineToken === 'legacy' ? (
                          <p className="font-medium text-amber-800 dark:text-amber-200">
                            {t('apps.shopify.legacyToken')}
                          </p>
                        ) : null}
                        {c.shopifyReconnectRequired ? (
                          <p className="font-medium text-red-600">{t('apps.shopify.reconnectRequired')}</p>
                        ) : null}
                      </div>
                    </div>
                    {c.provider === 'shopify' ? (
                      <div className="flex flex-wrap gap-2" onClick={(e) => e.stopPropagation()}>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!token || diagnoseBusy}
                          onClick={() => {
                            if (!token) return
                            setSelectedConnId(c.id)
                            setDiagnoseBusy(true)
                            setDiagnoseChecks(null)
                            diagnoseShopifyWebhooks(token, c.id, tenantId)
                              .then((res) => setDiagnoseChecks(res.checks))
                              .catch((err: Error) => setError(err.message))
                              .finally(() => setDiagnoseBusy(false))
                          }}
                          loading={diagnoseBusy && selectedConnId === c.id}
                        >
                          <Stethoscope className="size-3.5" />
                          Diagnostiquer
                        </Button>
                        {(c.status === 'CONNECTED' || c.status === 'ERROR') ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!token || busy}
                            onClick={() => {
                              if (!token) return
                              setBusy(true)
                              reauthorizeShopifyConnection(token, c.id, tenantId)
                                .then((res) => window.open(res.authorizeUrl, '_blank', 'noopener,noreferrer'))
                                .catch((err: Error) => setError(err.message))
                                .finally(() => setBusy(false))
                            }}
                          >
                            {c.shopifyReconnectRequired
                              ? t('apps.shopify.reconnect')
                              : t('apps.shopify.reauthorize')}
                          </Button>
                        ) : null}
                        {c.status === 'CONNECTED' ? (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={!token || webhookBusy}
                              onClick={() => {
                                if (!token) return
                                setWebhookRow({ id: c.id, name: c.name, externalAccountId: c.externalAccountId })
                                setWebhookCheck(null)
                                setWebhookReregister(null)
                                setWebhookBusy(true)
                                fetchConnectionWebhooks(token, c.id, tenantId)
                                  .then(setWebhookCheck)
                                  .catch((err: Error) => setError(err.message))
                                  .finally(() => setWebhookBusy(false))
                              }}
                            >
                              Vérifier les webhooks
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={!token || webhookBusy}
                              onClick={() => {
                                if (!token) return
                                setWebhookRow({ id: c.id, name: c.name, externalAccountId: c.externalAccountId })
                                setWebhookBusy(true)
                                reregisterConnectionWebhooks(token, c.id, tenantId)
                                  .then((res) => {
                                    setWebhookReregister(res)
                                    setWebhookCheck({
                                      expectedCallbackUrl: res.expectedCallbackUrl,
                                      subscriptions: res.subscriptions,
                                      matchExpected: res.subscriptions.every(
                                        (s) => !s.callbackUrl || s.callbackUrl === res.expectedCallbackUrl,
                                      ),
                                    })
                                  })
                                  .catch((err: Error) => setError(err.message))
                                  .finally(() => setWebhookBusy(false))
                              }}
                            >
                              Ré-enregistrer
                            </Button>
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                  {selected && diagnoseChecks?.length ? (
                    <ul className="mt-3 space-y-1.5 rounded-lg border border-neutral-200 p-2 dark:border-neutral-700">
                      {diagnoseChecks.map((check) => (
                        <li key={check.name} className="text-[12px]">
                          <span className={check.ok ? 'font-semibold text-emerald-700' : 'font-semibold text-red-600'}>
                            {check.ok ? 'OK' : 'FAIL'}
                          </span>{' '}
                          <span className="font-medium">{apiTextOr(check.nameText, check.name, locale)}</span>
                          <div className="text-neutral-600 dark:text-neutral-400">
                            {apiTextOr(check.detailText, check.detail, locale)}
                          </div>
                          {!check.ok && check.fix ? (
                            <div className="text-amber-800 dark:text-amber-200">
                              → {apiTextOr(check.fixText, check.fix, locale)}
                            </div>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              )
            })}
            {!connections.length ? (
              <li className="px-3 py-6 text-center text-sm text-neutral-500">Aucune connexion</li>
            ) : null}
          </ul>

          {selectedConn ? (
            <div className="overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-800">
              <div className="border-b border-neutral-100 px-3 py-2 text-[13px] font-medium dark:border-neutral-800">
                Webhooks récents — {selectedConn.externalAccountId}
              </div>
              <div className="max-h-80 overflow-auto">
                <table className="w-full text-[12px]">
                  <thead>
                    <tr className="border-b text-left text-[11px] uppercase text-neutral-500">
                      <th className="px-3 py-2">Topic</th>
                      <th className="px-3 py-2">Statut</th>
                      <th className="px-3 py-2">Heure</th>
                      <th className="px-3 py-2">Erreur</th>
                      <th className="px-3 py-2">Payload</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receipts.map((r) => (
                      <tr key={r.id} className="border-b last:border-0">
                        <td className="px-3 py-2 font-medium">{r.topic}</td>
                        <td className="px-3 py-2">{r.status}</td>
                        <td className="px-3 py-2 tabular-nums">{formatDateTime(r.createdAt, getAppLocale())}</td>
                        <td className="max-w-[160px] truncate px-3 py-2 text-red-600">{r.lastError ?? '—'}</td>
                        <td className="max-w-[200px] truncate px-3 py-2 font-mono text-[10px] text-neutral-500">
                          {r.payload != null ? JSON.stringify(r.payload).slice(0, 80) : '—'}
                        </td>
                      </tr>
                    ))}
                    {!receipts.length ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-neutral-500">
                          Aucun receipt
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              {selectedConn.lastError || selectedConn.lastSyncAt ? (
                <div className="border-t border-neutral-100 px-3 py-2 text-[12px] text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                  Sync log : {shopifyUserFacingError(selectedConn.lastError, t('apps.shopify.pcdWebhookFix')) ?? 'OK'}
                  {selectedConn.lastSyncAt
                    ? ` · lastSyncAt ${formatDateTime(selectedConn.lastSyncAt, getAppLocale())}`
                    : ''}
                </div>
              ) : null}
            </div>
          ) : null}

          <Modal
            open={webhookRow != null}
            onOpenChange={(open) => {
              if (!open) {
                setWebhookRow(null)
                setWebhookCheck(null)
                setWebhookReregister(null)
              }
            }}
          >
            <ModalContent size="lg">
              <ModalHeader
                title="Webhooks Shopify"
                description={
                  webhookRow
                    ? `${webhookRow.name} · ${webhookRow.externalAccountId}`
                    : 'État des abonnements webhook'
                }
                onClose={() => {
                  setWebhookRow(null)
                  setWebhookCheck(null)
                  setWebhookReregister(null)
                }}
              />
              <ModalBody>
              {webhookBusy && !webhookCheck ? (
                <SkeletonText lines={3} className="py-6" />
              ) : webhookCheck ? (
                <div className="space-y-3 text-[13px]">
                  <div>
                    <p className="text-[12px] font-medium text-neutral-600">Callback attendu</p>
                    <code className="mt-1 block break-all rounded-md bg-neutral-100 px-2 py-1.5 text-[11px] dark:bg-neutral-800">
                      {webhookCheck.expectedCallbackUrl}
                    </code>
                    <p
                      className={cn(
                        'mt-1.5 text-[12px]',
                        webhookCheck.subscriptions.length === 0
                          ? 'text-neutral-500'
                          : webhookCheck.matchExpected
                            ? 'text-green-700 dark:text-green-300'
                            : 'font-medium text-red-600 dark:text-red-400',
                      )}
                    >
                      {webhookCheck.subscriptions.length === 0
                        ? 'Aucun webhook enregistré chez Shopify.'
                        : webhookCheck.matchExpected
                          ? 'Tous les callbacks correspondent.'
                          : 'Attention : au moins une URL ne correspond pas à PUBLIC_API_URL.'}
                    </p>
                  </div>
                  {webhookCheck.subscriptions.length > 0 ? (
                    <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-700">
                      {webhookCheck.subscriptions.map((sub) => {
                        const mismatch =
                          !!sub.callbackUrl && sub.callbackUrl !== webhookCheck.expectedCallbackUrl
                        return (
                          <li key={sub.id || sub.topic} className="px-3 py-2 text-[12px]">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <span className="font-medium">{sub.topic}</span>
                              {mismatch ? (
                                <span className="font-medium text-red-600 dark:text-red-400">URL ≠ PUBLIC_API_URL</span>
                              ) : null}
                            </div>
                            <code
                              className={cn(
                                'mt-0.5 block break-all text-[11px]',
                                mismatch ? 'text-red-600 dark:text-red-400' : 'text-neutral-600',
                              )}
                            >
                              {sub.callbackUrl ?? '—'}
                            </code>
                          </li>
                        )
                      })}
                    </ul>
                  ) : null}
                  {webhookReregister ? (
                    <ul className="space-y-1 rounded-lg border border-neutral-200 p-2 text-[12px] dark:border-neutral-700">
                      {webhookReregister.results.map((r) => (
                        <li key={r.topic} className={r.ok ? 'text-green-700' : 'text-red-600'}>
                          <span className="font-medium">{r.topic}</span>
                          {r.errors.length
                            ? ` — ${r.errors.map((e) => shopifyUserFacingError(e, t('apps.shopify.pcdWebhookFix'))).join('; ')}`
                            : r.ok
                              ? ' ✓'
                              : ''}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
              </ModalBody>
              <ModalFooter
                cancelLabel="Fermer"
                onCancel={() => {
                  setWebhookRow(null)
                  setWebhookCheck(null)
                  setWebhookReregister(null)
                }}
                confirmLabel="Ré-enregistrer"
                confirmDisabled={!webhookRow || !token || webhookBusy}
                confirmLoading={webhookBusy}
                onConfirm={() => {
                  if (!webhookRow || !token) return
                  setWebhookBusy(true)
                  reregisterConnectionWebhooks(token, webhookRow.id, tenantId)
                    .then((res) => {
                      setWebhookReregister(res)
                      setWebhookCheck({
                        expectedCallbackUrl: res.expectedCallbackUrl,
                        subscriptions: res.subscriptions,
                        matchExpected: res.subscriptions.every(
                          (s) => !s.callbackUrl || s.callbackUrl === res.expectedCallbackUrl,
                        ),
                      })
                    })
                    .catch((err: Error) => setError(err.message))
                    .finally(() => setWebhookBusy(false))
                }}
              />
            </ModalContent>
          </Modal>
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
                {row.description} · {formatDateTime(row.createdAt, getAppLocale())}
              </div>
            </li>
          ))}
          {!activity.length ? (
            <li className="px-3 py-6 text-center text-neutral-500">Aucune activité</li>
          ) : null}
        </ul>
      ) : null}

      {tab === 'ai' && tenantId ? <MerchantAiQuotaTab tenantId={tenantId} /> : null}

      <Modal
        open={resetOpen}
        onOpenChange={(open) => {
          if (!open) {
            setResetOpen(false)
            setResetPassword('')
            setResetResult(null)
          } else setResetOpen(true)
        }}
      >
        <ModalContent size="md">
          <ModalHeader
            title={t('merchants.reset.title')}
            description={t('merchants.reset.description')}
            onClose={() => {
              setResetOpen(false)
              setResetPassword('')
              setResetResult(null)
            }}
          />
          <ModalBody>
            {resetResult ? (
              <CredentialsHandoffCard
                credentials={{
                  loginUrl: resetResult.loginUrl,
                  email: resetResult.email,
                  temporaryPassword: resetResult.temporaryPassword,
                  ownerFullName: null,
                }}
                whatsappLink={resetResult.whatsappLink}
                onClearPassword={() =>
                  setResetResult((r) => (r ? { ...r, temporaryPassword: '' } : null))
                }
              />
            ) : (
              <OwnerPasswordField value={resetPassword} onChange={setResetPassword} />
            )}
          </ModalBody>
          <ModalFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setResetOpen(false)
                setResetPassword('')
                setResetResult(null)
              }}
            >
              {t('merchants.close')}
            </Button>
            {!resetResult ? (
              <Button
                type="button"
                variant="primary"
                loading={busy}
                disabled={busy || !ownerPasswordOk(resetPassword) || !token}
                onClick={() => {
                  if (!token) return
                  setBusy(true)
                  setError(null)
                  resetPlatformOwnerPassword(token, tenantId, resetPassword)
                    .then((res) => {
                      setResetResult(res)
                      setResetPassword('')
                    })
                    .catch((err: Error) => setError(err.message))
                    .finally(() => setBusy(false))
                }}
              >
                {t('merchants.reset.submit')}
              </Button>
            ) : null}
          </ModalFooter>
        </ModalContent>
      </Modal>
    </div>
  )
}

