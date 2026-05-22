import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowUpRight, Loader2, Plus } from 'lucide-react'
import { useState } from 'react'
import { Navigate } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError } from '@/lib/api'
import { academyCard } from '@/lib/academy-ui'
import {
  createWalletTransaction,
  getWalletOverview,
  listWalletTransactions,
  WALLET_TX_TYPE_OPTIONS,
  type WalletTransactionDirection,
  type WalletTransactionType,
} from '@/lib/wallet-api'
import { cn } from '@/lib/utils'

function formatTnd(value: number) {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(value)
}

function formatDate(iso: string) {
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso))
}

export function WalletPage() {
  const { token, user } = useAuth()
  const qc = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [formTenantId, setFormTenantId] = useState('')
  const [direction, setDirection] = useState<WalletTransactionDirection>('CREDIT')
  const [txType, setTxType] = useState<WalletTransactionType>('TOP_UP')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  if (!user?.isSuperAdmin) {
    return <Navigate to="/dashboard" replace />
  }

  const overviewQ = useQuery({
    queryKey: ['wallet', 'overview'],
    queryFn: () => getWalletOverview(token!),
    enabled: Boolean(token),
  })

  const transactionsQ = useQuery({
    queryKey: ['wallet', 'transactions'],
    queryFn: () => listWalletTransactions(token!, { limit: 80 }),
    enabled: Boolean(token),
  })

  const createM = useMutation({
    mutationFn: (body: Parameters<typeof createWalletTransaction>[1]) =>
      createWalletTransaction(token!, body),
    onSuccess: async () => {
      setDialogOpen(false)
      setAmount('')
      setNote('')
      setFormTenantId('')
      setFormError(null)
      await qc.invalidateQueries({ queryKey: ['wallet'] })
    },
    onError: (e: unknown) => {
      setFormError(e instanceof ApiError ? e.message : 'Échec de l’opération')
    },
  })

  const tenants = overviewQ.data?.tenants ?? []
  const balance =
    overviewQ.data?.balanceTnd ?? overviewQ.data?.totalBalanceTnd ?? 0

  function openMovement() {
    setFormTenantId('')
    setDirection('CREDIT')
    setTxType('TOP_UP')
    setAmount('')
    setNote('')
    setFormError(null)
    setDialogOpen(true)
  }

  function submitForm(e: React.FormEvent) {
    e.preventDefault()
    const parsed = Number.parseFloat(amount.replace(',', '.'))
    if (Number.isNaN(parsed) || parsed <= 0) {
      setFormError('Indiquez un montant valide')
      return
    }
    createM.mutate({
      tenantId: formTenantId || undefined,
      direction,
      type: txType,
      amountTnd: parsed,
      note: note.trim() || undefined,
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className={cn(academyCard, 'min-w-[min(100%,280px)] flex-1 p-5')}>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Solde universel (super admin)
          </p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">
            {overviewQ.isLoading ? '…' : `${formatTnd(balance)} TND`}
          </p>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">
            Une seule caisse plateforme : créditez ou débitez librement. Le tenant
            est optionnel (référence dans l’historique uniquement).
          </p>
        </div>
        <Button type="button" className="gap-1.5" onClick={openMovement}>
          <Plus className="size-4" aria-hidden />
          Nouveau mouvement
        </Button>
      </div>

      <div className={cn(academyCard, 'overflow-hidden')}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8EAED] px-4 py-3 dark:border-border">
          <h2 className="text-sm font-semibold">Historique des mouvements</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-[#E8EAED] text-xs uppercase tracking-wide text-muted-foreground dark:border-border">
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Référence</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Sens</th>
                <th className="px-4 py-3 font-medium text-right">Montant</th>
                <th className="px-4 py-3 font-medium text-right">Solde après</th>
                <th className="px-4 py-3 font-medium">Note</th>
              </tr>
            </thead>
            <tbody>
              {transactionsQ.isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                    <Loader2 className="mx-auto size-5 animate-spin" aria-hidden />
                  </td>
                </tr>
              ) : (transactionsQ.data?.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                    Aucun mouvement — utilisez « Nouveau mouvement » pour créditer la
                    caisse.
                  </td>
                </tr>
              ) : (
                transactionsQ.data?.map((tx) => (
                  <tr
                    key={tx.id}
                    className="border-b border-[#E8EAED]/80 last:border-0 dark:border-border/80"
                  >
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                      {formatDate(tx.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {tx.tenant?.name ?? '—'}
                    </td>
                    <td className="px-4 py-3">{tx.typeLabel}</td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium',
                          tx.direction === 'CREDIT'
                            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-300',
                        )}
                      >
                        {tx.direction === 'CREDIT' ? (
                          <ArrowDownLeft className="size-3" aria-hidden />
                        ) : (
                          <ArrowUpRight className="size-3" aria-hidden />
                        )}
                        {tx.direction === 'CREDIT' ? 'Crédit' : 'Débit'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {formatTnd(tx.amountTnd)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-muted-foreground">
                      {formatTnd(tx.balanceAfterTnd)}
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3 text-muted-foreground">
                      {tx.note ?? '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {dialogOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="presentation"
          onClick={() => !createM.isPending && setDialogOpen(false)}
        >
          <form
            className={cn(academyCard, 'w-full max-w-md p-5 shadow-xl')}
            onClick={(e) => e.stopPropagation()}
            onSubmit={submitForm}
          >
            <h3 className="text-lg font-semibold">Mouvement sur le solde universel</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Le montant s’applique à la caisse plateforme, pas au solde d’un tenant.
            </p>

            <div className="mt-4 space-y-3">
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant={direction === 'CREDIT' ? 'default' : 'outline'}
                  className="flex-1"
                  onClick={() => setDirection('CREDIT')}
                >
                  Crédit
                </Button>
                <Button
                  type="button"
                  variant={direction === 'DEBIT' ? 'default' : 'outline'}
                  className="flex-1"
                  onClick={() => setDirection('DEBIT')}
                >
                  Débit
                </Button>
              </div>

              <label className="block text-sm font-medium">
                Type
                <select
                  className="mt-1 flex h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm"
                  value={txType}
                  onChange={(e) => setTxType(e.target.value as WalletTransactionType)}
                >
                  {WALLET_TX_TYPE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium">
                Montant (TND)
                <Input
                  className="mt-1"
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </label>

              <label className="block text-sm font-medium">
                Référence tenant (optionnel)
                <select
                  className="mt-1 flex h-9 w-full rounded-lg border border-input bg-transparent px-2 text-sm"
                  value={formTenantId}
                  onChange={(e) => setFormTenantId(e.target.value)}
                >
                  <option value="">— Aucun —</option>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium">
                Note (optionnel)
                <Input
                  className="mt-1"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={500}
                />
              </label>

              {formError ? (
                <p className="text-sm text-destructive">{formError}</p>
              ) : null}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={createM.isPending}
                onClick={() => setDialogOpen(false)}
              >
                Annuler
              </Button>
              <Button type="submit" disabled={createM.isPending}>
                {createM.isPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  'Enregistrer'
                )}
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  )
}
