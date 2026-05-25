import { BarChart3, CheckCircle2, Loader2, Megaphone, RefreshCw, ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { ErpPageLoadingCard } from '@/components/shared/after-lead-loading'
import { IntegrationAppCardHeader } from '@/components/integrations/integration-app-card-header'
import { MetaBrandBadge } from '@/components/icons/MetaLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { META_OAUTH_POPUP_MESSAGE_TYPE } from '@/pages/MetaCallbackPage'
import {
  disconnectMeta,
  getMetaAdAccounts,
  getMetaAuthUrl,
  getMetaStatus,
  isMetaFullyConnected,
  selectMetaAdAccount,
  triggerMetaManualSync,
  type MetaAdAccount,
  type MetaIntegrationStatusDto,
} from '@/lib/meta-api'
import {
  IntegrationAppStatusSkeleton,
} from '@/pages/integrations/integration-app-page-skeleton'
import { AppToastBanner, useAppToast } from '@/hooks/use-app-toast'
import { ApiError } from '@/lib/api'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

const META_FEATURES = [
  {
    icon: Megaphone,
    title: 'Meta Ads',
    description: 'Import des dépenses publicitaires pour la marge et le P&L (module Finance).',
  },
  {
    icon: BarChart3,
    title: 'Business Manager',
    description: 'Comptes publicitaires et pages liés à votre espace de travail.',
  },
  {
    icon: ShieldCheck,
    title: 'Connexion sécurisée',
    description: 'OAuth Meta — aucun mot de passe stocké dans l’ERP.',
  },
] as const

function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return null
  return Math.ceil((t - Date.now()) / (1000 * 60 * 60 * 24))
}

function formatAdAccountLine(status: MetaIntegrationStatusDto | null): string {
  const name = status?.adAccountName?.trim()
  const id = status?.adAccountId?.trim()
  const currency = status?.adAccountCurrency?.trim()
  if (!name && !id) return '—'
  const label = name || id || '—'
  return currency ? `${label} (${currency})` : label
}

function TokenExpiryBlock({
  tokenExpiresAt,
  onRenew,
}: {
  tokenExpiresAt: string | null | undefined
  onRenew: () => void
}) {
  const daysLeft = daysUntil(tokenExpiresAt)
  if (daysLeft == null) return null

  if (daysLeft > 30) {
    return (
      <div className="flex justify-between gap-4">
        <dt className="text-muted-foreground">Token expire</dt>
        <dd className="font-medium text-[#166534] dark:text-[#86EFAC]">
          dans {daysLeft} jour{daysLeft === 1 ? '' : 's'}
        </dd>
      </div>
    )
  }

  if (daysLeft >= 7) {
    return (
      <div className="space-y-2">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Token expire</dt>
          <dd className="font-medium text-amber-700 dark:text-amber-400">
            dans {daysLeft} jour{daysLeft === 1 ? '' : 's'}
          </dd>
        </div>
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
          Votre token Meta expire bientôt — reconnectez-vous pour éviter une interruption de synchronisation.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div className="flex justify-between gap-4">
        <dt className="text-muted-foreground">Token expire</dt>
        <dd className="font-medium text-red-700 dark:text-red-400">Expire bientôt !</dd>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 dark:border-red-900 dark:bg-red-950/30">
        <p className="text-xs text-red-800 dark:text-red-200">
          Renouvelez la connexion Meta pour continuer à synchroniser les dépenses publicitaires.
        </p>
        <Button type="button" size="sm" variant="outline" onClick={onRenew}>
          Renouveler
        </Button>
      </div>
    </div>
  )
}

function AdAccountRadioList({
  accounts,
  selectedAccountId,
  onSelect,
  name,
}: {
  accounts: MetaAdAccount[]
  selectedAccountId: string
  onSelect: (id: string) => void
  name: string
}) {
  return (
    <ul className="space-y-2">
      {accounts.map((acc) => (
        <li key={acc.id}>
          <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-[#E5E7EB] px-3 py-2.5 transition-colors hover:bg-[#F9FAFB] dark:border-border dark:hover:bg-muted/20">
            <input
              type="radio"
              name={name}
              checked={selectedAccountId === acc.id}
              onChange={() => onSelect(acc.id)}
              className="size-4"
            />
            <span className="min-w-0 text-sm">
              <span className="font-medium">{acc.name}</span>
              <span className="text-muted-foreground">
                {' '}
                — {acc.id} ({acc.currency})
              </span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  )
}

export function MetaIntegrationsPage() {
  const { token, user } = useAuth()
  const tenantId = user?.tenantId ?? undefined
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [status, setStatus] = useState<MetaIntegrationStatusDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [connecting, setConnecting] = useState(false)
  const [accounts, setAccounts] = useState<MetaAdAccount[]>([])
  const [accountsLoading, setAccountsLoading] = useState(false)
  const [selectedAccountId, setSelectedAccountId] = useState('')
  const [savingAccount, setSavingAccount] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const [showAccountSwitcher, setShowAccountSwitcher] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { toast, showSuccess, showError, dismiss } = useAppToast()

  const loadStatus = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError(null)
    try {
      const row = await getMetaStatus(token, tenantId)
      setStatus(row)
      if (row?.adAccountId) setSelectedAccountId(row.adAccountId)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Chargement impossible.')
    } finally {
      setLoading(false)
    }
  }, [token, tenantId])

  const loadAccounts = useCallback(async () => {
    if (!token) return
    setAccountsLoading(true)
    try {
      const rows = await getMetaAdAccounts(token, tenantId)
      setAccounts(rows)
      setSelectedAccountId((prev) => {
        if (prev && rows.some((r) => r.id === prev)) return prev
        return rows[0]?.id ?? ''
      })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Comptes publicitaires indisponibles.')
    } finally {
      setAccountsLoading(false)
    }
  }, [token, tenantId])

  useEffect(() => {
    void loadStatus()
  }, [loadStatus])

  useEffect(() => {
    const meta = searchParams.get('meta')
    if (meta === 'connected') {
      if (window.opener) {
        window.opener.postMessage(
          { type: META_OAUTH_POPUP_MESSAGE_TYPE, status: 'connected' },
          window.location.origin,
        )
        window.close()
        return
      }
      void loadStatus()
      showSuccess('Compte Meta connecté.')
      searchParams.delete('meta')
      setSearchParams(searchParams, { replace: true })
    }
    if (meta === 'error') {
      const msg = 'Connexion Meta refusée ou expirée.'
      if (window.opener) {
        window.opener.postMessage(
          { type: META_OAUTH_POPUP_MESSAGE_TYPE, status: 'error', reason: msg },
          window.location.origin,
        )
        window.close()
        return
      }
      setError(msg)
      showError(msg)
      searchParams.delete('meta')
      searchParams.delete('reason')
      setSearchParams(searchParams, { replace: true })
    }
  }, [searchParams, setSearchParams, loadStatus, showSuccess, showError])

  const tokenExpired = status?.status === 'TOKEN_EXPIRED'

  const oauthConnected = useMemo(() => {
    if (!status) return false
    if (status.status === 'DISCONNECTED' || status.status === 'PENDING') return false
    return status.status === 'CONNECTED' || status.status === 'TOKEN_EXPIRED'
  }, [status])

  const needsAccountPick =
    status?.status === 'CONNECTED' && !status.adAccountId?.trim() && !tokenExpired

  const fullyConnected = isMetaFullyConnected(status)

  useEffect(() => {
    if (needsAccountPick && token) void loadAccounts()
  }, [needsAccountPick, token, loadAccounts])

  useEffect(() => {
    if (!fullyConnected) setShowAccountSwitcher(false)
  }, [fullyConnected])

  const handleConnect = async () => {
    if (!token) return
    setConnecting(true)
    setError(null)
    try {
      const { url } = await getMetaAuthUrl(token, tenantId)
      const popup = window.open(url, 'meta-oauth', 'width=600,height=700')
      if (!popup) {
        window.location.href = url
        return
      }
      const onMessage = (ev: MessageEvent) => {
        if (ev.origin !== window.location.origin) return
        const data = ev.data as { type?: string; status?: string; reason?: string }
        if (data?.type !== META_OAUTH_POPUP_MESSAGE_TYPE) return
        window.removeEventListener('message', onMessage)
        setConnecting(false)
        if (data.status === 'connected') {
          void loadStatus()
          showSuccess('Compte Meta connecté.')
        } else {
          const msg = data.reason ?? 'Connexion annulée.'
          setError(msg)
          showError(msg)
        }
      }
      window.addEventListener('message', onMessage)
    } catch (e) {
      setConnecting(false)
      setError(e instanceof ApiError ? e.message : 'Impossible de démarrer OAuth Meta.')
    }
  }

  const handleConfirmAccount = async () => {
    const acc = accounts.find((a) => a.id === selectedAccountId)
    if (!token || !acc) return
    setSavingAccount(true)
    setError(null)
    try {
      const updated = await selectMetaAdAccount(
        token,
        {
          adAccountId: acc.id,
          adAccountName: acc.name,
          adAccountCurrency: acc.currency,
          businessId: acc.businessId ?? undefined,
          businessName: acc.businessName ?? undefined,
        },
        tenantId,
      )
      setStatus(updated)
      setShowAccountSwitcher(false)

      void triggerMetaManualSync(token, tenantId).catch(() => {
        /* sync horaire en secours */
      })

      showSuccess('Compte connecté — sync en cours…')
      setTimeout(() => navigate('/meta-ads'), 1500)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Sélection impossible.')
    } finally {
      setSavingAccount(false)
    }
  }

  const handleToggleAccountSwitcher = async () => {
    if (showAccountSwitcher) {
      setShowAccountSwitcher(false)
      if (status?.adAccountId) setSelectedAccountId(status.adAccountId)
      return
    }
    setShowAccountSwitcher(true)
    if (status?.adAccountId) setSelectedAccountId(status.adAccountId)
    await loadAccounts()
  }

  const handleDisconnect = async () => {
    if (!token) return
    if (
      !window.confirm(
        'Déconnecter Meta Ads ? Les métriques publicitaires ne seront plus synchronisées.',
      )
    ) {
      return
    }
    setDisconnecting(true)
    try {
      const updated = await disconnectMeta(token, tenantId)
      setStatus(updated)
      setAccounts([])
      setSelectedAccountId('')
      setShowAccountSwitcher(false)
      showSuccess('Meta Ads déconnecté.')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Déconnexion impossible.')
    } finally {
      setDisconnecting(false)
    }
  }

  return (
    <>
      <AppToastBanner toast={toast} onDismiss={dismiss} />

      <article className={cn(academyCard)}>
        <IntegrationAppCardHeader
          icon={<MetaBrandBadge size="header" />}
          title="Meta Ads"
          description="Connectez votre compte publicitaire Meta pour afficher dépenses, campagnes et ROAS ERP."
          status={
            loading ? (
              <IntegrationAppStatusSkeleton />
            ) : (
              <Badge
                variant="outline"
                className={cn(
                  'rounded-md border px-2 py-0.5 text-xs font-medium',
                  fullyConnected &&
                    'border-[#86EFAC] bg-[#F0FDF4] text-[#166534] dark:border-[#166534] dark:bg-[#14532D]/30 dark:text-[#86EFAC]',
                  tokenExpired &&
                    'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40',
                  needsAccountPick &&
                    !fullyConnected &&
                    'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40',
                  !oauthConnected &&
                    !tokenExpired &&
                    'border-[#E5E7EB] bg-[#F9FAFB] text-[#6B7280] dark:border-border dark:bg-muted/30',
                )}
              >
                {fullyConnected ? (
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="size-3" aria-hidden />
                    Actif
                  </span>
                ) : tokenExpired ? (
                  'Token expiré'
                ) : needsAccountPick ? (
                  'Compte connecté'
                ) : (
                  'Non connecté'
                )}
              </Badge>
            )
          }
        />

        <div className="space-y-5 px-5 py-5">
          {error ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
              <p>{error}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 shrink-0 border-red-300 bg-white dark:border-red-800 dark:bg-transparent"
                onClick={() => void loadStatus()}
              >
                <RefreshCw className="mr-1 size-3.5" aria-hidden />
                Réessayer
              </Button>
            </div>
          ) : null}

          {loading ? (
            <ErpPageLoadingCard />
          ) : !oauthConnected && !tokenExpired ? (
            <>
              <ul className="grid gap-3">
                {META_FEATURES.map(({ icon: Icon, title, description }) => (
                  <li
                    key={title}
                    className="flex gap-3 rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]/80 px-4 py-3 dark:border-border dark:bg-muted/15"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-white text-[#0081FB] shadow-sm ring-1 ring-[#E5E7EB]/80 dark:bg-card dark:ring-border">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">{title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                        {description}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
              <Button
                type="button"
                className={cn(academyPrimarySolidButtonClass, 'h-10 px-5 font-medium')}
                disabled={connecting || !token}
                onClick={() => void handleConnect()}
              >
                {connecting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Ouverture Meta…
                  </>
                ) : (
                  'Connecter Meta Ads →'
                )}
              </Button>
            </>
          ) : tokenExpired ? (
            <div className="space-y-4">
              <p className="text-sm text-[#6B7280] dark:text-muted-foreground">
                Votre connexion Meta a expiré. Reconnectez pour continuer à synchroniser les métriques.
              </p>
              <Button
                type="button"
                className={cn(academyPrimarySolidButtonClass, 'h-10 px-5 font-medium')}
                disabled={connecting}
                onClick={() => void handleConnect()}
              >
                {connecting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Ouverture Meta…
                  </>
                ) : (
                  'Reconnecter Meta Ads →'
                )}
              </Button>
            </div>
          ) : needsAccountPick ? (
            <div className="space-y-4">
              <p className="text-sm text-[#1F2937] dark:text-foreground">
                Bonjour{status?.metaUserName ? `, ${status.metaUserName}` : ''}
              </p>
              <p className="text-sm text-[#6B7280] dark:text-muted-foreground">
                Choisissez votre compte publicitaire :
              </p>
              {accountsLoading ? (
                <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
              ) : accounts.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucun compte actif trouvé sur ce profil Meta.</p>
              ) : (
                <AdAccountRadioList
                  accounts={accounts}
                  selectedAccountId={selectedAccountId}
                  onSelect={setSelectedAccountId}
                  name="meta-ad-account"
                />
              )}
              <Button
                type="button"
                className={cn(academyPrimarySolidButtonClass, 'h-10 px-5 font-medium')}
                disabled={savingAccount || !selectedAccountId}
                onClick={() => void handleConfirmAccount()}
              >
                {savingAccount ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Enregistrement…
                  </>
                ) : (
                  'Confirmer la sélection'
                )}
              </Button>
            </div>
          ) : fullyConnected ? (
            <div className="space-y-5">
              <dl className="grid gap-3 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Compte Meta</dt>
                  <dd className="font-medium text-right">{status?.metaUserName ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Compte pub.</dt>
                  <dd className="font-medium text-right">{formatAdAccountLine(status)}</dd>
                </div>
                <TokenExpiryBlock tokenExpiresAt={status?.tokenExpiresAt} onRenew={() => void handleConnect()} />
              </dl>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] pt-4 dark:border-border">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    className={cn(academyPrimarySolidButtonClass, 'h-10 rounded-lg px-4')}
                    onClick={() => navigate('/meta-ads')}
                  >
                    Voir Meta Ads
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 rounded-lg"
                    onClick={() => void handleToggleAccountSwitcher()}
                  >
                    {showAccountSwitcher ? 'Annuler' : 'Changer de compte'}
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 rounded-lg text-red-700 hover:bg-red-50 hover:text-red-800 dark:text-red-400 dark:hover:bg-red-950/30"
                  disabled={disconnecting}
                  onClick={() => void handleDisconnect()}
                >
                  {disconnecting ? 'Déconnexion…' : 'Déconnecter'}
                </Button>
              </div>

              {showAccountSwitcher ? (
                <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA]/80 p-4 dark:border-border dark:bg-muted/15">
                  <p className="mb-3 text-sm font-medium text-[#1F2937] dark:text-foreground">
                    Sélectionner un autre compte publicitaire
                  </p>
                  {accountsLoading ? (
                    <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden />
                  ) : accounts.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Aucun compte publicitaire disponible.</p>
                  ) : (
                    <>
                      <AdAccountRadioList
                        accounts={accounts}
                        selectedAccountId={selectedAccountId}
                        onSelect={setSelectedAccountId}
                        name="meta-ad-account-switch"
                      />
                      <Button
                        type="button"
                        className={cn(academyPrimarySolidButtonClass, 'mt-4 h-9 px-4')}
                        disabled={savingAccount || !selectedAccountId}
                        onClick={() => void handleConfirmAccount()}
                      >
                        {savingAccount ? (
                          <>
                            <Loader2 className="size-4 animate-spin" aria-hidden />
                            Enregistrement…
                          </>
                        ) : (
                          'Appliquer'
                        )}
                      </Button>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </article>
    </>
  )
}
