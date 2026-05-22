import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Ban,
  ChevronDown,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  User,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react'

import { useAuth } from '@/auth/auth-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { SkeletonText } from '@/components/ui/Skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ApiError } from '@/lib/api'
import {
  getCrmCustomer,
  getCrmCustomerStats,
  listCrmCustomers,
  patchCrmCustomer,
  patchCrmCustomerBlacklist,
  type CrmCustomerListItem,
  type CrmCustomerStatus,
} from '@/lib/crm-api'
import { cn } from '@/lib/utils'

const dtf = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

type StatusFilter = 'all' | CrmCustomerStatus
type RiskyFilter = 'all' | 'risky' | 'not_risky'
type BlacklistFilter = 'all' | 'blacklisted' | 'not_blacklisted'

function formatTnd(value: number) {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(value)
}

function customerDisplayName(row: Pick<CrmCustomerListItem, 'name' | 'phone'>) {
  return row.name?.trim() || row.phone
}

function statusBadge(status: CrmCustomerStatus) {
  if (status === 'BLACKLISTED') {
    return <Badge variant="destructive">Blacklisté</Badge>
  }
  return <Badge variant="secondary">Actif</Badge>
}

export function CrmPage() {
  const { token } = useAuth()
  const queryClient = useQueryClient()

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [riskyFilter, setRiskyFilter] = useState<RiskyFilter>('all')
  const [blacklistFilter, setBlacklistFilter] = useState<BlacklistFilter>('all')
  const [cursor, setCursor] = useState<string | undefined>(undefined)
  const [accumulated, setAccumulated] = useState<CrmCustomerListItem[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [editName, setEditName] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editNotes, setEditNotes] = useState('')

  useEffect(() => {
    const t = window.setTimeout(() => setSearch(searchInput.trim()), 300)
    return () => window.clearTimeout(t)
  }, [searchInput])

  useEffect(() => {
    setCursor(undefined)
    setAccumulated([])
  }, [search, statusFilter, riskyFilter, blacklistFilter])

  const listFilters = useMemo(
    () => ({
      search: search || undefined,
      status: statusFilter,
      risky: riskyFilter === 'risky' ? true : undefined,
      notRisky: riskyFilter === 'not_risky' ? true : undefined,
      blacklisted:
        blacklistFilter === 'blacklisted'
          ? true
          : statusFilter === 'BLACKLISTED'
            ? true
            : undefined,
    }),
    [search, statusFilter, riskyFilter, blacklistFilter],
  )

  const statsQuery = useQuery({
    queryKey: ['crm', 'stats'],
    queryFn: () => getCrmCustomerStats(token!),
    enabled: !!token,
    staleTime: 60_000,
  })

  const listQuery = useQuery({
    queryKey: ['crm', 'customers', listFilters, cursor ?? ''],
    queryFn: () =>
      listCrmCustomers(token!, {
        ...listFilters,
        cursor,
        limit: 50,
      }),
    enabled: !!token,
    staleTime: 30_000,
  })

  useEffect(() => {
    if (!listQuery.data) return
    if (!cursor) {
      setAccumulated(listQuery.data.data)
    } else {
      setAccumulated((prev) => {
        const ids = new Set(prev.map((r) => r.id))
        const next = [...prev]
        for (const row of listQuery.data!.data) {
          if (!ids.has(row.id)) next.push(row)
        }
        return next
      })
    }
  }, [listQuery.data, cursor])

  const detailQuery = useQuery({
    queryKey: ['crm', 'customer', selectedId],
    queryFn: () => getCrmCustomer(token!, selectedId!),
    enabled: !!token && !!selectedId,
  })

  useEffect(() => {
    if (!detailQuery.data) return
    setEditName(detailQuery.data.name ?? '')
    setEditEmail(detailQuery.data.email ?? '')
    setEditNotes(detailQuery.data.notes ?? '')
  }, [detailQuery.data])

  const invalidateCrm = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['crm'] })
  }, [queryClient])

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!token || !selectedId) return
      return patchCrmCustomer(token, selectedId, {
        name: editName.trim() || null,
        email: editEmail.trim() || null,
        notes: editNotes.trim() || null,
      })
    },
    onSuccess: () => {
      invalidateCrm()
      setError(null)
    },
    onError: (e) => {
      setError(e instanceof ApiError ? e.message : 'Enregistrement impossible.')
    },
  })

  const blacklistMutation = useMutation({
    mutationFn: async (blacklisted: boolean) => {
      if (!token || !selectedId) return
      return patchCrmCustomerBlacklist(token, selectedId, blacklisted)
    },
    onSuccess: () => {
      invalidateCrm()
      setError(null)
    },
    onError: (e) => {
      setError(e instanceof ApiError ? e.message : 'Mise à jour impossible.')
    },
  })

  const rows = accumulated
  const total = listQuery.data?.total ?? 0
  const hasMore = listQuery.data?.hasMore ?? false
  const loading = listQuery.isPending && rows.length === 0

  const openProfile = (id: string) => {
    setSelectedId(id)
    setError(null)
  }

  const loadMore = () => {
    if (listQuery.data?.nextCursor) setCursor(listQuery.data.nextCursor)
  }

  const detail = detailQuery.data

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">CRM</h1>
          <p className="text-sm text-muted-foreground">
            Clients, retours, blacklist et historique commandes.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={listQuery.isFetching}
          onClick={() => {
            setCursor(undefined)
            setAccumulated([])
            invalidateCrm()
          }}
        >
          <RefreshCw className={cn('mr-2 size-4', listQuery.isFetching && 'animate-spin')} />
          Actualiser
        </Button>
      </div>

      {error ? (
        <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(
          [
            { label: 'Total clients', value: statsQuery.data?.total, icon: User },
            { label: 'Actifs', value: statsQuery.data?.active, icon: User },
            { label: 'Blacklistés', value: statsQuery.data?.blacklisted, icon: Ban },
            { label: 'Risqués', value: statsQuery.data?.risky, icon: ShieldAlert },
          ] as const
        ).map(({ label, value, icon: Icon }) => (
          <Card key={label}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{label}</CardTitle>
              <Icon className="size-4 text-muted-foreground" aria-hidden />
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold tabular-nums">
                {statsQuery.isPending ? '…' : (value ?? 0)}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="space-y-3 border-b border-border/70 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Rechercher nom / téléphone / email"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1">
                  Statut: {statusFilter === 'all' ? 'Tous' : statusFilter === 'ACTIVE' ? 'Actifs' : 'Blacklistés'}
                  <ChevronDown className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as StatusFilter)}
                >
                  <DropdownMenuRadioItem value="all">Tous</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="ACTIVE">Actifs</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="BLACKLISTED">Blacklistés</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1">
                  Risqué:{' '}
                  {riskyFilter === 'all'
                    ? 'Tous'
                    : riskyFilter === 'risky'
                      ? 'Oui'
                      : 'Non'}
                  <ChevronDown className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup
                  value={riskyFilter}
                  onValueChange={(v) => setRiskyFilter(v as RiskyFilter)}
                >
                  <DropdownMenuRadioItem value="all">Tous</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="risky">Risqués uniquement</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="not_risky">Non risqués</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1">
                  Blacklist:{' '}
                  {blacklistFilter === 'all'
                    ? 'Tous'
                    : blacklistFilter === 'blacklisted'
                      ? 'Oui'
                      : 'Non'}
                  <ChevronDown className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup
                  value={blacklistFilter}
                  onValueChange={(v) => setBlacklistFilter(v as BlacklistFilter)}
                >
                  <DropdownMenuRadioItem value="all">Tous</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="blacklisted">Blacklistés</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="not_blacklisted">Non blacklistés</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {total} client{total !== 1 ? 's' : ''} au total
            {rows.length > 0 ? ` · ${rows.length} affiché${rows.length > 1 ? 's' : ''}` : ''}
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-2 p-4">
              <SkeletonText className="h-8 w-full" />
              <SkeletonText className="h-8 w-full" />
              <SkeletonText className="h-8 w-full" />
            </div>
          ) : rows.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Aucun client trouvé.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Client</TableHead>
                    <TableHead>Téléphone</TableHead>
                    <TableHead className="text-right">Commandes</TableHead>
                    <TableHead className="text-right">Dépensé (TND)</TableHead>
                    <TableHead className="text-right">Retours</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead>Tags</TableHead>
                    <TableHead>Dernière commande</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">{customerDisplayName(row)}</TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">{row.phone}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.totalOrders}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatTnd(row.totalSpent)}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.returnCount}</TableCell>
                      <TableCell>{statusBadge(row.status)}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {row.isRisky ? <Badge variant="outline">risky</Badge> : null}
                          {row.tags
                            .filter((t) => t !== 'risky')
                            .map((t) => (
                              <Badge key={t} variant="outline">
                                {t}
                              </Badge>
                            ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {row.lastOrderAt ? dtf.format(new Date(row.lastOrderAt)) : '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button type="button" variant="ghost" size="sm" onClick={() => openProfile(row.id)}>
                          Voir
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {hasMore ? (
            <div className="flex justify-center border-t border-border/70 p-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={listQuery.isFetching}
                onClick={loadMore}
              >
                {listQuery.isFetching ? (
                  <>
                    <Loader2 className="mr-2 size-4 animate-spin" />
                    Chargement…
                  </>
                ) : (
                  'Charger plus'
                )}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Sheet open={selectedId != null} onOpenChange={(open) => !open && setSelectedId(null)}>
        <SheetContent side="right" className="flex w-full flex-col gap-0 sm:max-w-lg">
          <SheetHeader className="border-b border-border/70 pb-4">
            <SheetTitle>{detail ? customerDisplayName(detail) : 'Profil client'}</SheetTitle>
            <SheetDescription>
              {detail?.phone ?? ''}
              {detail?.email ? ` · ${detail.email}` : ''}
            </SheetDescription>
          </SheetHeader>

          {detailQuery.isPending ? (
            <div className="space-y-3 p-4">
              <SkeletonText className="h-6 w-full" />
              <SkeletonText className="h-24 w-full" />
            </div>
          ) : detail ? (
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              <div className="flex flex-wrap gap-2">
                {statusBadge(detail.status)}
                {detail.isRisky ? <Badge variant="outline">risky</Badge> : null}
                <Badge variant="outline" className="tabular-nums">
                  Retours: {detail.returnCount}
                </Badge>
                <Badge variant="outline" className="tabular-nums">
                  Annulations: {detail.cancelCount}
                </Badge>
              </div>

              <div className="grid gap-3">
                <div className="grid gap-1.5">
                  <label htmlFor="crm-name" className="text-sm font-medium">
                    Nom
                  </label>
                  <Input id="crm-name" value={editName} onChange={(e) => setEditName(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor="crm-email" className="text-sm font-medium">
                    Email
                  </label>
                  <Input
                    id="crm-email"
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <label htmlFor="crm-notes" className="text-sm font-medium">
                    Notes
                  </label>
                  <textarea
                    id="crm-notes"
                    rows={4}
                    value={editNotes}
                    onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setEditNotes(e.target.value)}
                    placeholder="Notes internes sur ce client…"
                    className="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  />
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-sm font-semibold">Dernières commandes</h3>
                {detail.orders.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucune commande liée à ce téléphone.</p>
                ) : (
                  <ul className="space-y-2 text-sm">
                    {detail.orders.map((o) => (
                      <li
                        key={o.id}
                        className="rounded-lg border border-border/70 px-3 py-2"
                      >
                        <div className="flex justify-between gap-2">
                          <span className="font-medium">
                            {o.sourceOrderNumber ?? o.sourceOrderId}
                          </span>
                          <span className="tabular-nums text-muted-foreground">
                            {formatTnd(o.totalPrice)} {o.currency}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {o.status}
                          {o.isCod ? ' · COD' : ''} · {dtf.format(new Date(o.firstSeenAt))}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <p className="text-xs text-muted-foreground tabular-nums">
                {detail.totalOrders} commande{detail.totalOrders !== 1 ? 's' : ''} ·{' '}
                {formatTnd(detail.totalSpent)} TND dépensés
              </p>
            </div>
          ) : null}

          <SheetFooter className="mt-auto flex-col gap-2 border-t border-border/70 sm:flex-col">
            {detail ? (
              <>
                <Button
                  type="button"
                  disabled={saveMutation.isPending || blacklistMutation.isPending}
                  onClick={() => saveMutation.mutate()}
                >
                  {saveMutation.isPending ? 'Enregistrement…' : 'Enregistrer'}
                </Button>
                <Button
                  type="button"
                  variant={detail.status === 'BLACKLISTED' ? 'outline' : 'destructive'}
                  disabled={blacklistMutation.isPending || saveMutation.isPending}
                  onClick={() =>
                    blacklistMutation.mutate(detail.status !== 'BLACKLISTED')
                  }
                >
                  {detail.status === 'BLACKLISTED'
                    ? 'Retirer de la blacklist'
                    : 'Blacklister'}
                </Button>
              </>
            ) : null}
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  )
}
