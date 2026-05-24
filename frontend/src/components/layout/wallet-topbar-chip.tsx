import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Loader2, Wallet } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { getWalletOverview } from '@/lib/wallet-api'
import { cn } from '@/lib/utils'

function formatTnd(value: number) {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(value)
}

export function WalletTopbarChip() {
  const { token, user } = useAuth()
  const navigate = useNavigate()

  const overviewQ = useQuery({
    queryKey: ['wallet', 'overview', 'topbar'],
    queryFn: () => getWalletOverview(token!),
    enabled: Boolean(token && user?.isSuperAdmin),
    staleTime: 45_000,
    refetchOnWindowFocus: true,
  })

  if (!user?.isSuperAdmin) return null

  const balance = overviewQ.data?.balanceTnd ?? overviewQ.data?.totalBalanceTnd
  const loading = overviewQ.isLoading && balance == null
  const failed = overviewQ.isError
  const recent = overviewQ.data?.recentTransactions ?? []

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn(
            'size-8 rounded-md text-[var(--brand-orange)] hover:bg-[color-mix(in_srgb,var(--brand-orange)_10%,transparent)] dark:hover:bg-[color-mix(in_srgb,var(--brand-orange)_14%,transparent)]',
            'data-[state=open]:bg-[color-mix(in_srgb,var(--brand-orange)_12%,transparent)] dark:data-[state=open]:bg-[color-mix(in_srgb,var(--brand-orange)_16%,transparent)]',
          )}
          aria-label="Wallet plateforme"
        >
          {loading ? (
            <Loader2 className="size-4 animate-spin text-[var(--brand-orange)]" aria-hidden />
          ) : (
            <Wallet className="size-4 text-[var(--brand-orange)]" strokeWidth={1.75} aria-hidden />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-72 overflow-hidden border-border/80 p-0 shadow-lg dark:bg-card dark:ring-border/60"
      >
        <div
          className={cn(
            'border-b border-[color-mix(in_srgb,var(--brand-orange)_35%,transparent)] px-4 py-3',
            'bg-gradient-to-br from-[var(--brand-orange)] to-[var(--brand-orange-light)] text-white',
          )}
        >
          <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-white/80">
            Solde universel
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight text-white">
            {loading ? '…' : failed ? '—' : `${formatTnd(balance ?? 0)} TND`}
          </p>
          <p className="mt-1 text-xs text-white/85">
            {loading
              ? 'Chargement…'
              : failed
                ? 'Impossible de charger le wallet'
                : 'Super admin — une seule caisse'}
          </p>
        </div>

        {recent.length > 0 ? (
          <div className="max-h-48 overflow-y-auto px-1 py-1">
            <p className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Derniers mouvements
            </p>
            {recent.slice(0, 5).map((tx) => (
              <div
                key={tx.id}
                className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50 dark:hover:bg-muted/40"
              >
                <span className="min-w-0 truncate text-muted-foreground">
                  {tx.tenant?.name ?? tx.typeLabel}
                </span>
                <span
                  className={cn(
                    'shrink-0 tabular-nums font-medium',
                    tx.direction === 'CREDIT'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400',
                  )}
                >
                  {tx.direction === 'CREDIT' ? '+' : '−'}
                  {formatTnd(tx.amountTnd)}
                </span>
              </div>
            ))}
          </div>
        ) : null}

        <DropdownMenuSeparator className="m-0 bg-border/80" />
        <div className="bg-popover p-1 dark:bg-card">
          <DropdownMenuItem
            className="gap-2 font-medium focus:bg-accent dark:focus:bg-muted/50"
            onSelect={() => navigate('/wallet')}
          >
            <ArrowRight className="size-4" aria-hidden />
            Ouvrir le wallet
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
