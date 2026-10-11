import {
  ArrowDownCircle,
  ArrowUpCircle,
  Building2,
  History,
  Loader2,
  Wallet,
} from 'lucide-react'
import { useState } from 'react'

import { useAuth } from '@/auth/AuthProvider'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { academyCard } from '@/lib/academy-ui'
import type { PlatformUser } from '@/lib/auth'
import { useAdjustPlatformUserWallet, usePlatformUserWallet } from '@/lib/queries'
import { cn, formatDate, formatTnd } from '@/lib/utils'

type UserWalletSheetProps = {
  user: PlatformUser | null
  token: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

function initialsFromUser(user: PlatformUser | null): string {
  if (!user) return '—'
  if (user.fullName?.trim()) {
    const parts = user.fullName.trim().split(/\s+/).filter(Boolean)
    if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase()
    return parts[0]!.slice(0, 2).toUpperCase()
  }
  return user.email.slice(0, 2).toUpperCase()
}

function parseAmount(raw: string): number | null {
  const t = raw.replace(/\s/g, '').replace(',', '.')
  if (!t) return null
  const n = Number(t)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.round(n * 1000) / 1000
}

type WalletAdjustFormProps = {
  direction: 'CREDIT' | 'DEBIT'
  label: string
  hint: string
  icon: typeof ArrowUpCircle
  accentClass: string
  disabled: boolean
  saving: boolean
  onSubmit: (amountTnd: number, note: string) => void
}

function WalletAdjustForm({
  direction,
  label,
  hint,
  icon: Icon,
  accentClass,
  disabled,
  saving,
  onSubmit,
}: WalletAdjustFormProps) {
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const parsed = parseAmount(amount)
    if (parsed == null) return
    onSubmit(parsed, note.trim())
    setAmount('')
    setNote('')
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={cn(academyCard, 'gap-0 overflow-hidden py-0', accentClass)}
    >
      <div className="flex items-start gap-3 border-b border-border/60 px-4 py-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-background/80">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold">{label}</p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      </div>
      <div className="space-y-3 px-4 py-3">
        <div className="space-y-1.5">
          <label htmlFor={`wallet-${direction}-amount`} className="text-xs font-medium text-muted-foreground">
            Montant (TND)
          </label>
          <Input
            id={`wallet-${direction}-amount`}
            inputMode="decimal"
            placeholder="0,000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            disabled={disabled || saving}
            className="h-9 tabular-nums"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`wallet-${direction}-note`} className="text-xs font-medium text-muted-foreground">
            Motif (optionnel)
          </label>
          <Input
            id={`wallet-${direction}-note`}
            placeholder="Ex. recharge manuelle, correction…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={disabled || saving}
            className="h-9"
          />
        </div>
        <Button
          type="submit"
          size="sm"
          className="w-full"
          disabled={disabled || saving || parseAmount(amount) == null}
        >
          {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {direction === 'CREDIT' ? 'Créditer le wallet' : 'Débiter le wallet'}
        </Button>
      </div>
    </form>
  )
}

export function UserWalletSheet({ user, token, open, onOpenChange }: UserWalletSheetProps) {
  const { user: currentUser } = useAuth()
  const walletQ = usePlatformUserWallet(open ? token : null, open ? user?.id ?? null : null)
  const adjustMut = useAdjustPlatformUserWallet(token)
  const [actionError, setActionError] = useState<string | null>(null)

  const data = walletQ.data
  const canManage = Boolean(data?.canManage)

  async function handleAdjust(direction: 'CREDIT' | 'DEBIT', amountTnd: number, note: string) {
    if (!user) return
    setActionError(null)
    try {
      await adjustMut.mutateAsync({
        userId: user.id,
        body: { direction, amountTnd, note: note || undefined },
      })
    } catch (err) {
      setActionError((err as Error).message)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border/70 px-6 py-5 text-left">
          <div className="flex items-start gap-4">
            <Avatar className="size-11 border border-border">
              <AvatarFallback className="bg-muted text-sm font-semibold">
                {initialsFromUser(user)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <SheetTitle className="flex items-center gap-2 text-base">
                <Wallet className="size-4 text-[var(--brand-orange)]" aria-hidden />
                Wallet utilisateur
              </SheetTitle>
              <SheetDescription className="mt-1 truncate">
                {user?.fullName?.trim() || user?.email}
              </SheetDescription>
              {data?.tenant ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="gap-1 font-normal">
                    <Building2 className="size-3" aria-hidden />
                    {data.tenant.name}
                  </Badge>
                  <span className="font-mono text-[11px] text-muted-foreground">{data.tenant.slug}</span>
                </div>
              ) : null}
            </div>
          </div>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-6 px-6 py-5">
            {walletQ.isLoading ? (
              <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
                <Loader2 className="size-5 animate-spin" aria-hidden />
                Chargement du wallet…
              </div>
            ) : walletQ.error ? (
              <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {(walletQ.error as Error).message}
              </p>
            ) : data ? (
              <>
                <div
                  className={cn(
                    'overflow-hidden rounded-2xl border',
                    'border-[color-mix(in_srgb,var(--brand-orange)_35%,transparent)]',
                    'bg-gradient-to-br from-[var(--brand-orange)] to-[var(--brand-orange-light)] text-white shadow-[0_16px_40px_rgba(252,90,49,0.22)]',
                  )}
                >
                  <div className="px-5 py-5">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/75">
                      Solde disponible
                    </p>
                    <p className="mt-2 text-4xl font-semibold tabular-nums tracking-tight">
                      {data.balanceTnd != null
                        ? `${formatTnd(data.balanceTnd)} ${data.currency}`
                        : '—'}
                    </p>
                    {data.message ? (
                      <p className="mt-3 text-sm text-white/85">{data.message}</p>
                    ) : (
                      <p className="mt-3 text-sm text-white/80">
                        Wallet du tenant · géré par l’administration plateforme
                      </p>
                    )}
                  </div>
                </div>

                {actionError ? (
                  <p
                    className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
                    role="alert"
                  >
                    {actionError}
                  </p>
                ) : null}

                {canManage ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <WalletAdjustForm
                      direction="CREDIT"
                      label="Ajouter des fonds"
                      hint="Crédit sur le wallet tenant"
                      icon={ArrowUpCircle}
                      accentClass="ring-1 ring-emerald-500/15"
                      disabled={!token}
                      saving={adjustMut.isPending}
                      onSubmit={(amount, note) => void handleAdjust('CREDIT', amount, note)}
                    />
                    <WalletAdjustForm
                      direction="DEBIT"
                      label="Retirer des fonds"
                      hint="Débit du wallet tenant"
                      icon={ArrowDownCircle}
                      accentClass="ring-1 ring-red-500/10"
                      disabled={!token}
                      saving={adjustMut.isPending}
                      onSubmit={(amount, note) => void handleAdjust('DEBIT', amount, note)}
                    />
                  </div>
                ) : null}

                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <History className="size-4 text-muted-foreground" aria-hidden />
                      <h3 className="text-sm font-semibold">Historique des mouvements</h3>
                    </div>
                    {data.transactions.length ? (
                      <Badge variant="secondary" className="tabular-nums">
                        {data.transactions.length}
                      </Badge>
                    ) : null}
                  </div>

                  {data.transactions.length ? (
                    <div className={cn(academyCard, 'gap-0 overflow-hidden py-0')}>
                      <Table>
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead className="text-xs">Date</TableHead>
                            <TableHead className="text-xs">Type</TableHead>
                            <TableHead className="text-right text-xs">Montant</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {data.transactions.map((tx) => (
                            <TableRow key={tx.id}>
                              <TableCell className="align-top text-xs text-muted-foreground">
                                {formatDate(tx.createdAt)}
                                {tx.note ? (
                                  <p className="mt-1 max-w-[9rem] truncate text-[11px] text-foreground/70">
                                    {tx.note}
                                  </p>
                                ) : null}
                                {tx.createdBy ? (
                                  <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                                    par {tx.createdBy.fullName?.trim() || tx.createdBy.email}
                                  </p>
                                ) : null}
                              </TableCell>
                              <TableCell className="align-top text-xs">
                                {tx.typeLabel}
                              </TableCell>
                              <TableCell
                                className={cn(
                                  'align-top text-right text-sm tabular-nums font-semibold',
                                  tx.direction === 'CREDIT'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-red-700 dark:text-red-400',
                                )}
                              >
                                {tx.direction === 'CREDIT' ? '+' : '−'}
                                {formatTnd(tx.amountTnd)}
                                <p className="mt-1 text-[10px] font-normal text-muted-foreground">
                                  Solde {formatTnd(tx.balanceAfterTnd)}
                                </p>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
                      Aucun mouvement enregistré pour ce wallet.
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </ScrollArea>

        {currentUser ? (
          <>
            <Separator />
            <div className="px-6 py-3 text-[11px] text-muted-foreground">
              Opérations tracées · admin {currentUser.email}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
