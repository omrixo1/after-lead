import {
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Megaphone,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { IntegrationAppCardHeader } from '@/components/integrations/integration-app-card-header'
import { MetaBrandBadge } from '@/components/icons/MetaLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/Skeleton'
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
  MetaIntegrationsPageLoadingSkeleton,
} from '@/pages/integrations/integration-app-page-skeleton'
import { AppToastBanner, useAppToast } from '@/hooks/use-app-toast'
import { ApiError } from '@/lib/api'
import { academyCard, academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { LEGAL } from '@/lib/legal-constants'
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
    description: `Connexion sécurisée via Meta — aucun mot de passe stocké dans ${LEGAL.appName}.`,
  },
] as const

function daysUntil(iso: string | null | undefined): number | null {
  if (!iso) return null
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return null
  return Math.ceil((t - Date.now()) / (1000 * 60 * 60 * 24))
}

function relativeMetaSync(iso: string | null | undefined): string {
  if (!iso) return 'Jamais synchronisé'
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000)
  if (min < 1) return "À l'instant"
  if (min < 60) return `Il y a ${min} min`
  const h = Math.floor(min / 60)
  if (h < 48) return `Il y a ${h} h`
  return `Il y a ${Math.floor(h / 24)} j`
}

function formatAdAccountId(id: string | null | undefined): string {
  const raw = id?.trim()
  if (!raw) return '—'
  return raw.startsWith('act_') ? raw : `act_${raw}`
}

function MetaInfoCard({
  label,
  children,
  className,
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/60 px-4 py-3 dark:border-border dark:bg-muted/15',
        className,
      )}
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#6B7280] dark:text-muted-foreground">
        {label}
      </p>
      <div className="mt-1.5 min-w-0 text-sm font-medium text-[#1F2937] dark:text-foreground">{children}</div>
    </div>
  )
}

function MetaTokenAlert({ tokenExpiresAt }: { tokenExpiresAt: string | null | undefined }) {
  const daysLeft = daysUntil(tokenExpiresAt)
  if (daysLeft == null || daysLeft > 30) return null

  const urgent = daysLeft < 7
  return (
    <div
      className={cn(
        'rounded-xl border px-4 py-3 text-sm',
        urgent
          ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950/30 dark:text-red-100'
          : 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100',
      )}
      role="status"
    >
      <p className="leading-snug">
        {urgent ? (
          <>
            <span className="font-semibold">Connexion Meta bientôt expirée.</span> Le renouvellement
            automatique est en cours — aucune action de votre part n&apos;est nécessaire.
          </>
        ) : (
          <>
            Connexion valide encore <span className="font-semibold">{daysLeft} jours</span>. Elle sera
            renouvelée automatiquement avant expiration.
          </>
        )}
      </p>
    </div>
  )
}

function MetaIntegrationStatusBadge({
  fullyConnected,
  tokenExpired,
  needsAccountPick,
  oauthConnected,
}: {
  fullyConnected: boolean
  tokenExpired: boolean
  needsAccountPick: boolean
  oauthConnected: boolean
}) {
  return (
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
        'Connexion expirée'
      ) : needsAccountPick ? (
        'Compte connecté'
      ) : (
        'Non connecté'
      )}
    </Badge>
  )
}

function MetaAdAccountSelectField({
  accounts,
  accountsLoading,
  selectedAccountId,
  onSelect,
  activeAccountId,
  label = 'Compte publicitaire synchronisé',
  description = `Ouvrez la liste pour choisir le compte dont les dépenses alimentent Meta Ads dans ${LEGAL.appName}.`,
  headerStart,
}: {
  accounts: MetaAdAccount[]
  accountsLoading: boolean
  selectedAccountId: string
  onSelect: (id: string) => void
  activeAccountId?: string | null
  label?: string
  description?: string
  /** Ex. badge « Actif » — aligné en haut à gauche, même ligne que le titre. */
  headerStart?: ReactNode
}) {
  const triggerId = useId()
  const listId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')

  const selected = accounts.find((a) => a.id === selectedAccountId)
  const isDirty =
    Boolean(activeAccountId?.trim()) &&
    Boolean(selectedAccountId) &&
    selectedAccountId !== activeAccountId?.trim()

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return accounts
    return accounts.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q) ||
        (a.businessName?.toLowerCase().includes(q) ?? false),
    )
  }, [accounts, query])

  return (
    <div className="space-y-2.5 rounded-xl border border-[#0081FB]/25 bg-gradient-to-br from-[#0081FB]/[0.05] to-white p-4 dark:border-[#60A5FA]/30 dark:from-[#0081FB]/10 dark:to-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <label htmlFor={triggerId} className="text-sm font-semibold text-[#1F2937] dark:text-foreground">
            {label}
          </label>
          <p className="text-xs leading-relaxed text-[#6B7280] dark:text-muted-foreground">{description}</p>
        </div>
        {headerStart ? <div className="shrink-0 pt-0.5">{headerStart}</div> : null}
      </div>

      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) setQuery('')
        }}
      >
        <PopoverTrigger asChild>
          <button
            id={triggerId}
            type="button"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-haspopup="listbox"
            disabled={accountsLoading || accounts.length === 0}
            className={cn(
              'flex h-auto min-h-12 w-full items-center justify-between gap-3 rounded-xl border-2 bg-white px-4 py-3 text-left shadow-sm transition-[border-color,box-shadow]',
              'border-[#0081FB]/40 hover:border-[#0081FB]/70 hover:shadow-md',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0081FB]/35 focus-visible:ring-offset-2',
              'disabled:cursor-not-allowed disabled:opacity-60',
              'dark:border-[#60A5FA]/45 dark:bg-card dark:hover:border-[#60A5FA]/70',
              open && 'border-[#0081FB] ring-2 ring-[#0081FB]/20 dark:border-[#60A5FA]',
            )}
          >
            {accountsLoading ? (
              <div className="flex w-full items-center justify-between gap-3" aria-busy="true">
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-4 w-40 max-w-[70%]" />
                  <Skeleton className="h-3 w-52 max-w-[85%]" />
                </div>
                <Skeleton className="size-9 shrink-0 rounded-lg" />
              </div>
            ) : selected ? (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-[#1F2937] dark:text-foreground">
                  {selected.name}
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#6B7280] dark:text-muted-foreground">
                  <span>{formatAdAccountId(selected.id)}</span>
                  <Badge variant="outline" className="h-5 rounded px-1.5 text-[10px] font-medium">
                    {selected.currency}
                  </Badge>
                  {selected.businessName ? (
                    <span className="truncate font-sans">{selected.businessName}</span>
                  ) : null}
                </span>
              </span>
            ) : (
              <span className="text-sm text-muted-foreground">Choisir un compte dans la liste</span>
            )}
            <span
              className={cn(
                'flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#0081FB]/10 text-[#0081FB] dark:bg-[#0081FB]/20 dark:text-[#60A5FA]',
              )}
              aria-hidden
            >
              <ChevronDown className={cn('size-5 transition-transform duration-200', open && 'rotate-180')} />
            </span>
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          sideOffset={8}
          className="w-[min(100vw-2.5rem,32rem)] p-0 shadow-xl"
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <div className="border-b border-[#E5E7EB] p-3 dark:border-border">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#6B7280] dark:text-muted-foreground">
              Comptes publicitaires Meta
            </p>
            {accounts.length > 5 ? (
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher par nom ou ID…"
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#0081FB]/50 focus:ring-2 focus:ring-[#0081FB]/15 dark:border-border dark:bg-muted/30"
                autoFocus
                aria-label="Rechercher un compte publicitaire"
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                {accounts.length} compte{accounts.length === 1 ? '' : 's'} disponible
                {accounts.length === 1 ? '' : 's'} — sélectionnez-en un.
              </p>
            )}
          </div>

          <ul
            id={listId}
            role="listbox"
            aria-label="Comptes publicitaires"
            className="max-h-[min(280px,50vh)] overflow-y-auto p-1.5"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-muted-foreground">Aucun compte trouvé.</li>
            ) : (
              filtered.map((acc) => {
                const isSelected = acc.id === selectedAccountId
                const isActive = acc.id === activeAccountId?.trim()
                return (
                  <li key={acc.id} role="presentation">
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onSelect(acc.id)
                        setOpen(false)
                        setQuery('')
                      }}
                      className={cn(
                        'flex w-full flex-col items-start gap-0.5 rounded-lg px-3 py-2.5 text-left text-sm transition-colors',
                        isSelected
                          ? 'bg-[#0081FB]/10 text-[#1F2937] dark:bg-[#0081FB]/15 dark:text-foreground'
                          : 'hover:bg-[#F5F6F8] dark:hover:bg-muted/40',
                      )}
                    >
                      <span className="flex w-full items-center justify-between gap-2">
                        <span className="min-w-0 truncate font-medium">{acc.name}</span>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {isActive ? (
                            <Badge className="h-5 bg-[#0081FB] text-[10px] hover:bg-[#0081FB]">Actif</Badge>
                          ) : null}
                          {isSelected ? (
                            <CheckCircle2 className="size-4 text-[#0081FB] dark:text-[#60A5FA]" aria-hidden />
                          ) : null}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {formatAdAccountId(acc.id)} · {acc.currency}
                      </span>
                    </button>
                  </li>
                )
              })
            )}
          </ul>
        </PopoverContent>
      </Popover>

      {!accountsLoading && selectedAccountId ? (
        <p
          className={cn(
            'text-xs font-medium',
            isDirty
              ? 'text-amber-800 dark:text-amber-300'
              : 'text-[#166534] dark:text-[#86EFAC]',
          )}
          role="status"
        >
          {isDirty
            ? 'Nouveau compte sélectionné — cliquez sur « Enregistrer » pour appliquer le changement.'
            : 'Ce compte est celui synchronisé avec Meta Ads.'}
        </p>
      ) : null}
    </div>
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
  const [syncing, setSyncing] = useState(false)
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
    if ((needsAccountPick || fullyConnected) && token) void loadAccounts()
  }, [needsAccountPick, fullyConnected, token, loadAccounts])

  const accountSelectionDirty =
    fullyConnected &&
    Boolean(status?.adAccountId?.trim()) &&
    Boolean(selectedAccountId) &&
    selectedAccountId !== status?.adAccountId?.trim()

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
      setError(e instanceof ApiError ? e.message : 'Impossible de démarrer la connexion Meta.')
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
      const firstSelection = !status?.adAccountId?.trim()

      void triggerMetaManualSync(token, tenantId).catch(() => {
        /* sync horaire en secours */
      })

      showSuccess(
        firstSelection ? 'Compte connecté — synchronisation en cours…' : 'Compte publicitaire mis à jour.',
      )
      if (firstSelection) {
        setTimeout(() => navigate('/meta-ads'), 1500)
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Sélection impossible.')
    } finally {
      setSavingAccount(false)
    }
  }

  const handleManualSync = async () => {
    if (!token) return
    setSyncing(true)
    try {
      await triggerMetaManualSync(token, tenantId)
      await loadStatus()
      showSuccess('Synchronisation Meta lancée.')
    } catch (e) {
      showError(e instanceof ApiError ? e.message : 'Synchronisation impossible.')
    } finally {
      setSyncing(false)
    }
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
        {loading ? (
          <MetaIntegrationsPageLoadingSkeleton />
        ) : (
          <>
        <IntegrationAppCardHeader
          icon={<MetaBrandBadge size="header" />}
          title="Meta Ads"
          description={`Connectez votre compte publicitaire Meta pour afficher dépenses, campagnes et ROAS ${LEGAL.appName}.`}
          actions={
            fullyConnected ? (
              <>
                <Button
                  type="button"
                  className={cn(academyPrimarySolidButtonClass, 'h-9 rounded-lg px-3.5 text-xs sm:h-10 sm:px-4 sm:text-sm')}
                  asChild
                >
                  <Link to="/meta-ads">
                    Voir Meta Ads
                    <ArrowUpRight className="ml-1.5 size-4 shrink-0 stroke-white text-white" aria-hidden />
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-9 shrink-0 sm:size-10"
                  disabled={syncing}
                  aria-label={syncing ? 'Synchronisation en cours' : 'Synchroniser les données Meta'}
                  onClick={() => void handleManualSync()}
                >
                  {syncing ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <RefreshCw className="size-4" aria-hidden />
                  )}
                </Button>
              </>
            ) : undefined
          }
          status={
            fullyConnected ? null : (
              <MetaIntegrationStatusBadge
                fullyConnected={fullyConnected}
                tokenExpired={tokenExpired}
                needsAccountPick={needsAccountPick}
                oauthConnected={oauthConnected}
              />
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

          {!oauthConnected && !tokenExpired ? (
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
              <div className="rounded-xl border border-[#0081FB]/25 bg-gradient-to-br from-[#0081FB]/[0.07] to-white px-4 py-4 dark:border-[#60A5FA]/30 dark:from-[#0081FB]/10 dark:to-card">
                <p className="text-sm font-medium text-[#1F2937] dark:text-foreground">
                  Bonjour{status?.metaUserName ? `, ${status.metaUserName}` : ''}
                </p>
                <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">
                  Sélectionnez le compte publicitaire à synchroniser avec {LEGAL.appName}.
                </p>
              </div>
              {accountsLoading ? (
                <div
                  className="flex items-center gap-3 rounded-xl border border-[#0081FB]/15 bg-white px-4 py-3 dark:border-[#60A5FA]/20 dark:bg-card"
                  aria-busy="true"
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-44" />
                    <Skeleton className="h-3 w-36" />
                  </div>
                  <Skeleton className="size-9 shrink-0 rounded-lg" />
                </div>
              ) : accounts.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#E5E7EB] px-4 py-6 text-center text-sm text-muted-foreground dark:border-border">
                  Aucun compte actif trouvé sur ce profil Meta.
                </p>
              ) : (
                <MetaAdAccountSelectField
                  accounts={accounts}
                  accountsLoading={accountsLoading}
                  selectedAccountId={selectedAccountId}
                  onSelect={setSelectedAccountId}
                  label="Choisir un compte publicitaire"
                  description={`Ouvrez la liste déroulante pour sélectionner le compte à connecter à ${LEGAL.appName}.`}
                />
              )}
              <Button
                type="button"
                className={cn(academyPrimarySolidButtonClass, 'h-10 w-full px-5 font-medium sm:w-auto')}
                disabled={savingAccount || !selectedAccountId}
                onClick={() => void handleConfirmAccount()}
              >
                {savingAccount ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    Connexion en cours…
                  </>
                ) : (
                  'Connecter ce compte'
                )}
              </Button>
            </div>
          ) : fullyConnected ? (
            <div className="space-y-5">
              <MetaTokenAlert tokenExpiresAt={status?.tokenExpiresAt} />

              <div className="space-y-3">
                <MetaAdAccountSelectField
                  accounts={accounts}
                  accountsLoading={accountsLoading}
                  selectedAccountId={selectedAccountId}
                  onSelect={setSelectedAccountId}
                  activeAccountId={status?.adAccountId}
                  headerStart={
                    <MetaIntegrationStatusBadge
                      fullyConnected={fullyConnected}
                      tokenExpired={tokenExpired}
                      needsAccountPick={needsAccountPick}
                      oauthConnected={oauthConnected}
                    />
                  }
                />
                {accountSelectionDirty ? (
                  <div className="flex flex-wrap items-center gap-2 pl-0.5">
                    <Button
                      type="button"
                      className={cn(academyPrimarySolidButtonClass, 'h-10 px-5')}
                      disabled={savingAccount || !selectedAccountId}
                      onClick={() => void handleConfirmAccount()}
                    >
                      {savingAccount ? (
                        <>
                          <Loader2 className="size-4 animate-spin" aria-hidden />
                          Enregistrement…
                        </>
                      ) : (
                        'Enregistrer le compte sélectionné'
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-10"
                      disabled={savingAccount}
                      onClick={() => {
                        if (status?.adAccountId) setSelectedAccountId(status.adAccountId)
                      }}
                    >
                      Annuler
                    </Button>
                  </div>
                ) : null}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <MetaInfoCard label="Profil Meta">
                  <span className="inline-flex items-center gap-2">
                    <User className="size-4 shrink-0 text-[#6B7280] dark:text-muted-foreground" aria-hidden />
                    <span className="truncate">{status?.metaUserName ?? '—'}</span>
                  </span>
                </MetaInfoCard>
                <MetaInfoCard label="Dernière synchro">
                  <span className="inline-flex items-center gap-2">
                    <RefreshCw className="size-4 shrink-0 text-[#6B7280] dark:text-muted-foreground" aria-hidden />
                    {relativeMetaSync(status?.lastSyncAt)}
                  </span>
                </MetaInfoCard>
                <MetaInfoCard label="Connexion Meta">
                  {(() => {
                    const days = daysUntil(status?.tokenExpiresAt)
                    if (days == null) return '—'
                    return (
                      <span
                        className={cn(
                          days > 30 && 'text-[#166534] dark:text-[#86EFAC]',
                          days <= 30 && days >= 7 && 'text-amber-700 dark:text-amber-400',
                          days < 7 && 'text-red-700 dark:text-red-400',
                        )}
                      >
                        {days} j restant{days === 1 ? '' : 's'}
                      </span>
                    )
                  })()}
                </MetaInfoCard>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] pt-4 dark:border-border">
                <p className="min-w-0 flex-1 text-xs leading-relaxed text-[#6B7280] dark:text-muted-foreground">
                  La connexion Meta est renouvelée automatiquement avant expiration. Changez de compte via la liste
                  ci-dessus, ou utilisez le bouton de synchronisation (icône en haut à droite) pour forcer une mise à
                  jour des données.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 shrink-0 rounded-lg text-red-700 hover:bg-red-50 hover:text-red-800 dark:text-red-400 dark:hover:bg-red-950/30"
                  disabled={disconnecting}
                  onClick={() => void handleDisconnect()}
                >
                  {disconnecting ? 'Déconnexion…' : 'Déconnecter'}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
          </>
        )}
      </article>
    </>
  )
}
