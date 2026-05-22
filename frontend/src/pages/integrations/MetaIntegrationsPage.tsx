import { BarChart3, Loader2, Megaphone, RefreshCw, ShieldCheck } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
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
  type MetaAdAccount,
  type MetaIntegrationStatusDto,
} from '@/lib/meta-api'
import {
  IntegrationAppPageSkeleton,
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
  return Math.max(0, Math.ceil((t - Date.now()) / (24 * 60 * 60 * 1000)))
}

export function MetaIntegrationsPage() {
  const { token, user } = useAuth()
  const tenantId = user?.tenantId ?? undefined
  const [searchParams, setSearchParams] = useSearchParams()
  const [status, setStatus] = useState<MetaIntegrationStatusDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [connecting, setConnecting] = useState(false)
  const [accounts, setAccounts] = useState<MetaAdAccount[]>([])
  const [accountsLoading, setAccountsLoading] = useState(false)
  const [selectedAccountId, setSelectedAccountId] = useState('')
  const [savingAccount, setSavingAccount] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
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
      if (!selectedAccountId && rows[0]) setSelectedAccountId(rows[0].id)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Comptes publicitaires indisponibles.')
    } finally {
      setAccountsLoading(false)
    }
  }, [token, tenantId, selectedAccountId])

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

  useEffect(() => {
    if (needsAccountPick && token) void loadAccounts()
  }, [needsAccountPick, token, loadAccounts])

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
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Sélection impossible.')
    } finally {
      setSavingAccount(false)
    }
  }

  const handleDisconnect = async () => {
    if (!token) return
    setDisconnecting(true)
    try {
      const updated = await disconnectMeta(token, tenantId)
      setStatus(updated)
      setAccounts([])
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Déconnexion impossible.')
    } finally {
      setDisconnecting(false)
    }
  }

  const tokenDays = daysUntil(status?.tokenExpiresAt)
  const fullyConnected = isMetaFullyConnected(status)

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
                  tokenExpired && 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40',
                  needsAccountPick &&
                    !fullyConnected &&
                    'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40',
                  !status?.metaUserName &&
                    !tokenExpired &&
                    'border-[#E5E7EB] bg-[#F9FAFB] text-[#6B7280] dark:border-border dark:bg-muted/30',
                )}
              >
                {fullyConnected
                  ? 'Actif'
                  : tokenExpired
                    ? 'Token expiré'
                    : needsAccountPick
                      ? 'Compte connecté'
                      : 'Non connecté'}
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
            <IntegrationAppPageSkeleton showConnectForm />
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
                Reconnecter Meta Ads →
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
                <ul className="space-y-2">
                  {accounts.map((acc) => (
                    <li key={acc.id}>
                      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-[#E5E7EB] px-3 py-2.5 dark:border-border">
                        <input
                          type="radio"
                          name="meta-ad-account"
                          checked={selectedAccountId === acc.id}
                          onChange={() => setSelectedAccountId(acc.id)}
                          className="size-4"
                        />
                        <span className="text-sm">
                          <span className="font-medium">{acc.id}</span>
                          <span className="text-muted-foreground"> — {acc.name} ({acc.currency})</span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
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
            <div className="space-y-4">
              <dl className="grid gap-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Compte Meta</dt>
                  <dd className="font-medium">{status?.metaUserName ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Compte publicitaire</dt>
                  <dd className="font-medium text-right">{status?.adAccountName ?? status?.adAccountId}</dd>
                </div>
                {tokenDays != null ? (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">Token expire</dt>
                    <dd className="font-medium">dans {tokenDays} jour{tokenDays === 1 ? '' : 's'}</dd>
                  </div>
                ) : null}
              </dl>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-lg"
                  onClick={() => {
                    void loadAccounts()
                  }}
                >
                  Changer de compte
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-lg"
                  disabled={disconnecting}
                  onClick={() => void handleDisconnect()}
                >
                  {disconnecting ? 'Déconnexion…' : 'Déconnecter'}
                </Button>
                <Button asChild className={cn(academyPrimarySolidButtonClass, 'h-10 rounded-lg px-4')}>
                  <Link to="/meta-ads">Voir Meta Ads</Link>
                </Button>
              </div>
              {accounts.length > 0 ? (
                <div className="rounded-lg border border-[#E5E7EB] p-3 dark:border-border">
                  <p className="mb-2 text-xs font-medium text-muted-foreground">Sélectionner un autre compte</p>
                  <ul className="space-y-2">
                    {accounts.map((acc) => (
                      <li key={acc.id}>
                        <label className="flex cursor-pointer items-center gap-2 text-sm">
                          <input
                            type="radio"
                            name="meta-ad-account-switch"
                            checked={selectedAccountId === acc.id}
                            onChange={() => setSelectedAccountId(acc.id)}
                          />
                          {acc.name} ({acc.currency})
                        </label>
                      </li>
                    ))}
                  </ul>
                  <Button
                    type="button"
                    size="sm"
                    className="mt-3"
                    disabled={savingAccount}
                    onClick={() => void handleConfirmAccount()}
                  >
                    Appliquer
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </article>
    </>
  )
}
