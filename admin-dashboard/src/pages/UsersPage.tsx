import {
  Ban,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ListFilter,
  Loader2,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { useAuth } from '@/auth/AuthProvider'
import { UserEditSheet } from '@/components/users/UserEditSheet'
import { UserWalletSheet } from '@/components/users/UserWalletSheet'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { academyCard, academySearchInput } from '@/lib/academy-ui'
import type { PlatformUser } from '@/lib/auth'
import {
  useDeletePlatformUser,
  usePlatformUsers,
  useRevokePlatformUserSessions,
  useUpdatePlatformUser,
} from '@/lib/queries'
import {
  getStoredAdminUsersPageSize,
  normalizeTablePageSize,
  persistAdminUsersPagePrefs,
  TABLE_PAGE_SIZE_OPTIONS,
  visiblePageItems,
  type TablePageSize,
} from '@/lib/table-pagination'
import { cn, formatDate } from '@/lib/utils'

type RoleFilter = 'all' | 'super_admin' | 'user'
type TenantFilter = 'all' | string
type SessionFilter = 'all' | 'online' | 'offline'

const TOOLBAR_MENU_CLASS =
  'max-h-[min(420px,calc(100vh-8rem))] overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 shadow-xl backdrop-blur-sm dark:border-border dark:bg-card/95'

function filterPillClass(active: boolean) {
  return cn(
    'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium shadow-xs outline-none transition-all',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 dark:border-border dark:bg-card dark:text-foreground',
    active && 'border-[#1F2937]/30 bg-[#1F2937]/[0.06] dark:bg-muted/50',
  )
}

function initialsFromUser(user: PlatformUser): string {
  if (user.fullName?.trim()) {
    const parts = user.fullName.trim().split(/\s+/).filter(Boolean)
    if (parts.length >= 2) return (parts[0]![0]! + parts[1]![0]!).toUpperCase()
    return parts[0]!.slice(0, 2).toUpperCase()
  }
  const local = user.email.split('@')[0] ?? user.email
  return local.slice(0, 2).toUpperCase()
}

function normalizeSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function UsersPage() {
  const { token, user: currentUser } = useAuth()
  const usersQuery = usePlatformUsers(token)
  const updateMut = useUpdatePlatformUser(token)
  const deleteMut = useDeletePlatformUser(token)
  const revokeMut = useRevokePlatformUserSessions(token)

  const [searchInput, setSearchInput] = useState('')
  const [searchDebounced, setSearchDebounced] = useState('')
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all')
  const [tenantFilter, setTenantFilter] = useState<TenantFilter>('all')
  const [sessionFilter, setSessionFilter] = useState<SessionFilter>('all')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState<TablePageSize>(() => getStoredAdminUsersPageSize(25))

  const [editUser, setEditUser] = useState<PlatformUser | null>(null)
  const [walletUser, setWalletUser] = useState<PlatformUser | null>(null)
  const [deleteUser, setDeleteUser] = useState<PlatformUser | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    const t = window.setTimeout(() => setSearchDebounced(searchInput.trim()), 350)
    return () => window.clearTimeout(t)
  }, [searchInput])

  useEffect(() => {
    setPage(0)
  }, [searchDebounced, roleFilter, tenantFilter, sessionFilter])

  const tenants = useMemo(() => {
    const map = new Map<string, { id: string; name: string; slug: string }>()
    for (const row of usersQuery.data ?? []) {
      if (row.tenant) map.set(row.tenant.id, row.tenant)
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  }, [usersQuery.data])

  const filteredRows = useMemo(() => {
    const q = normalizeSearch(searchDebounced)
    return (usersQuery.data ?? []).filter((row) => {
      if (roleFilter === 'super_admin' && !row.isSuperAdmin) return false
      if (roleFilter === 'user' && row.isSuperAdmin) return false
      if (tenantFilter !== 'all' && row.tenantId !== tenantFilter) {
        return false
      }
      if (sessionFilter === 'online' && row.activeSessionCount === 0) return false
      if (sessionFilter === 'offline' && row.activeSessionCount > 0) return false
      if (!q) return true
      const haystack = normalizeSearch(
        `${row.email} ${row.fullName ?? ''} ${row.tenant?.name ?? ''} ${row.tenant?.slug ?? ''}`,
      )
      return haystack.includes(q)
    })
  }, [usersQuery.data, searchDebounced, roleFilter, tenantFilter, sessionFilter])

  const totalFiltered = filteredRows.length
  const pageCount = Math.max(1, Math.ceil(totalFiltered / pageSize) || 0)
  const safePage = Math.min(page, Math.max(0, pageCount - 1))

  useEffect(() => {
    if (page !== safePage) setPage(safePage)
  }, [page, safePage])

  const paginatedRows = useMemo(() => {
    const start = safePage * pageSize
    return filteredRows.slice(start, start + pageSize)
  }, [filteredRows, safePage, pageSize])

  const rangeLabel =
    totalFiltered === 0
      ? '—'
      : `Affichage ${safePage * pageSize + 1}–${Math.min(totalFiltered, (safePage + 1) * pageSize)} sur ${totalFiltered} utilisateur${totalFiltered > 1 ? 's' : ''}`

  const filtersActive =
    Boolean(searchDebounced) ||
    roleFilter !== 'all' ||
    tenantFilter !== 'all' ||
    sessionFilter !== 'all'

  const roleLabel =
    roleFilter === 'super_admin'
      ? 'Super admin'
      : roleFilter === 'user'
        ? 'Utilisateur'
        : 'Rôle'

  const tenantLabel =
    tenantFilter === 'all'
      ? 'Tenant'
      : (tenants.find((t) => t.id === tenantFilter)?.name ?? 'Tenant')

  const sessionLabel =
    sessionFilter === 'online'
      ? 'Connecté'
      : sessionFilter === 'offline'
        ? 'Déconnecté'
        : 'Session'

  async function handleSaveEdit(body: {
    email: string
    fullName: string
    isSuperAdmin: boolean
    password?: string
  }) {
    if (!editUser) return
    setActionError(null)
    try {
      await updateMut.mutateAsync({ id: editUser.id, body })
      setEditUser(null)
    } catch (err) {
      setActionError((err as Error).message)
    }
  }

  async function handleDelete() {
    if (!deleteUser) return
    setActionError(null)
    try {
      await deleteMut.mutateAsync(deleteUser.id)
      setDeleteUser(null)
    } catch (err) {
      setActionError((err as Error).message)
    }
  }

  async function handleRevoke(row: PlatformUser) {
    setActionError(null)
    try {
      await revokeMut.mutateAsync(row.id)
    } catch (err) {
      setActionError((err as Error).message)
    }
  }

  const loading = usersQuery.isLoading
  const fetching = usersQuery.isFetching
  const listError = usersQuery.error ? (usersQuery.error as Error).message : null

  return (
    <div className="space-y-4">
      {listError || actionError ? (
        <p
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
          role="alert"
        >
          {actionError ?? listError}
        </p>
      ) : null}

      <article className={cn(academyCard, 'gap-0 overflow-hidden py-0')}>
        <header className="border-b border-[#E5E7EB] px-4 py-4 dark:border-border sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Users className="size-5 text-[var(--brand-orange)]" aria-hidden />
                <h1 className="text-base font-semibold text-foreground">Utilisateurs</h1>
                <Badge variant="secondary" className="font-normal tabular-nums">
                  {filteredRows.length}
                  {usersQuery.data ? ` / ${usersQuery.data.length}` : ''}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Utilisateurs ERP des tenants — hors owners plateforme
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-lg"
              disabled={fetching}
              onClick={() => void usersQuery.refetch()}
            >
              {fetching ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              <RefreshCw className={cn('size-4', !fetching && 'opacity-70')} aria-hidden />
              Actualiser
            </Button>
          </div>

          <div className="mt-4 flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                className={cn(academySearchInput, 'h-9 w-full pl-9')}
                placeholder="Rechercher e-mail, nom, tenant…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                aria-label="Rechercher des utilisateurs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className={filterPillClass(roleFilter !== 'all')}
                  >
                    <ListFilter className="size-3.5 opacity-60" aria-hidden />
                    {roleLabel}
                    <ChevronDown className="size-3.5 opacity-60" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className={TOOLBAR_MENU_CLASS}>
                  <DropdownMenuRadioGroup
                    value={roleFilter}
                    onValueChange={(v) => setRoleFilter(v as RoleFilter)}
                  >
                    <DropdownMenuRadioItem value="all">Tous les rôles</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="super_admin">Super admin</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="user">Utilisateur</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className={filterPillClass(tenantFilter !== 'all')}
                  >
                    {tenantLabel}
                    <ChevronDown className="size-3.5 opacity-60" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className={cn(TOOLBAR_MENU_CLASS, 'min-w-[12rem]')}>
                  <DropdownMenuRadioGroup
                    value={tenantFilter}
                    onValueChange={(v) => setTenantFilter(v as TenantFilter)}
                  >
                    <DropdownMenuRadioItem value="all">Tous les tenants</DropdownMenuRadioItem>
                    {tenants.map((t) => (
                      <DropdownMenuRadioItem key={t.id} value={t.id}>
                        {t.name}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className={filterPillClass(sessionFilter !== 'all')}
                  >
                    {sessionLabel}
                    <ChevronDown className="size-3.5 opacity-60" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className={TOOLBAR_MENU_CLASS}>
                  <DropdownMenuRadioGroup
                    value={sessionFilter}
                    onValueChange={(v) => setSessionFilter(v as SessionFilter)}
                  >
                    <DropdownMenuRadioItem value="all">Toutes sessions</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="online">Connecté</DropdownMenuRadioItem>
                    <DropdownMenuRadioItem value="offline">Déconnecté</DropdownMenuRadioItem>
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              {filtersActive ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 gap-1 text-muted-foreground"
                  onClick={() => {
                    setSearchInput('')
                    setRoleFilter('all')
                    setTenantFilter('all')
                    setSessionFilter('all')
                  }}
                >
                  <X className="size-3.5" aria-hidden />
                  Effacer
                </Button>
              ) : null}
            </div>
          </div>
        </header>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="border-[#E5E7EB] hover:bg-transparent dark:border-border">
                <TableHead className="min-w-[220px] text-muted-foreground">Utilisateur</TableHead>
                <TableHead className="text-muted-foreground">Rôle</TableHead>
                <TableHead className="text-muted-foreground">Tenant</TableHead>
                <TableHead className="text-muted-foreground">Dernière connexion</TableHead>
                <TableHead className="text-muted-foreground">Créé le</TableHead>
                <TableHead className="w-[72px] text-right text-muted-foreground">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                    <Loader2 className="mx-auto mb-2 size-5 animate-spin" aria-hidden />
                    Chargement…
                  </TableCell>
                </TableRow>
              ) : listError ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                    Impossible de charger les utilisateurs.
                  </TableCell>
                </TableRow>
              ) : filteredRows.length ? (
                paginatedRows.map((row) => {
                  const isSelf = row.id === currentUser?.id
                  return (
                    <TableRow key={row.id} className="border-[#E5E7EB] dark:border-border">
                      <TableCell>
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar className="size-9 border border-slate-200/90 dark:border-border">
                            <AvatarFallback className="bg-muted text-xs font-semibold">
                              {initialsFromUser(row)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="truncate font-medium">{row.fullName?.trim() || row.email}</p>
                            <p className="truncate text-xs text-muted-foreground">{row.email}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {row.isSuperAdmin ? (
                          <Badge className="border-0 bg-[#1F2937] text-[11px] text-primary-foreground dark:bg-primary">
                            Super admin
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="font-normal">
                            Utilisateur
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[180px]">
                        {row.tenant ? (
                          <span className="text-sm">
                            <span className="font-medium">{row.tenant.name}</span>
                            <span className="mt-0.5 block font-mono text-[11px] text-muted-foreground">
                              {row.tenant.slug}
                            </span>
                          </span>
                        ) : (
                          <span className="text-sm text-muted-foreground">Plateforme</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {row.lastLoginAt ? formatDate(row.lastLoginAt) : '—'}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {formatDate(row.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="size-8 rounded-lg"
                              aria-label={`Actions — ${row.email}`}
                            >
                              <MoreHorizontal className="size-4" aria-hidden />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="min-w-[11rem]">
                            <DropdownMenuItem onSelect={() => setEditUser(row)}>
                              <Pencil className="size-4" aria-hidden />
                              Modifier
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setWalletUser(row)}>
                              <Wallet className="size-4" aria-hidden />
                              Wallet
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={isSelf || revokeMut.isPending}
                              onSelect={() => void handleRevoke(row)}
                            >
                              <Ban className="size-4" aria-hidden />
                              Bannir (révoquer sessions)
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              disabled={isSelf}
                              onSelect={() => setDeleteUser(row)}
                            >
                              <Trash2 className="size-4" aria-hidden />
                              Supprimer
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  )
                })
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                    Aucun utilisateur ne correspond aux filtres.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {!loading && !listError ? (
          <div className="flex min-w-0 flex-col gap-3 border-t border-[#E5E7EB] px-4 py-4 dark:border-border sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6">
            <p className="min-w-0 text-xs tabular-nums text-muted-foreground sm:min-h-[2rem] sm:max-w-[min(100%,28rem)]">
              {rangeLabel}
            </p>
            <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="whitespace-nowrap">Par page</span>
                <select
                  value={pageSize}
                  aria-label="Nombre d’utilisateurs par page"
                  onChange={(e) => {
                    const n = normalizeTablePageSize(Number(e.target.value), 25)
                    setPageSize(n)
                    setPage(0)
                    persistAdminUsersPagePrefs({ pageSize: n })
                  }}
                  className={cn(
                    'h-8 rounded-lg border border-input bg-background px-2 py-1 text-xs font-medium text-foreground shadow-xs outline-none',
                    'focus-visible:ring-2 focus-visible:ring-ring/40',
                  )}
                >
                  {TABLE_PAGE_SIZE_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              {totalFiltered > 0 ? (
                <nav
                  className="flex max-w-full flex-wrap items-center gap-1 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:pb-0"
                  aria-label={`Pagination, page ${safePage + 1} sur ${pageCount}`}
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2"
                    disabled={safePage <= 0 || fetching}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    aria-label="Page précédente"
                  >
                    <ChevronLeft className="size-4" aria-hidden />
                  </Button>
                  {visiblePageItems(pageCount, safePage).map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span
                        key={`e-${idx}`}
                        className="flex h-8 min-w-8 items-center justify-center px-1 text-xs text-muted-foreground"
                        aria-hidden
                      >
                        …
                      </span>
                    ) : (
                      <Button
                        key={item}
                        type="button"
                        variant={item === safePage + 1 ? 'default' : 'outline'}
                        size="sm"
                        className="h-8 min-w-8 px-2"
                        disabled={fetching}
                        onClick={() => setPage(item - 1)}
                        aria-label={`Page ${item}`}
                        aria-current={item === safePage + 1 ? 'page' : undefined}
                      >
                        {item}
                      </Button>
                    ),
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 px-2"
                    disabled={safePage >= pageCount - 1 || fetching}
                    onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                    aria-label="Page suivante"
                  >
                    <ChevronRight className="size-4" aria-hidden />
                  </Button>
                </nav>
              ) : null}
            </div>
          </div>
        ) : null}
      </article>

      <UserEditSheet
        user={editUser}
        open={Boolean(editUser)}
        onOpenChange={(open) => !open && setEditUser(null)}
        saving={updateMut.isPending}
        error={editUser ? actionError : null}
        onSave={handleSaveEdit}
      />

      <UserWalletSheet
        user={walletUser}
        token={token}
        open={Boolean(walletUser)}
        onOpenChange={(open) => !open && setWalletUser(null)}
      />

      <Sheet open={Boolean(deleteUser)} onOpenChange={(open) => !open && setDeleteUser(null)}>
        <SheetContent className="sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Supprimer l’utilisateur</SheetTitle>
          </SheetHeader>
          <p className="mt-4 text-sm text-muted-foreground">
            Confirmer la suppression de{' '}
            <span className="font-medium text-foreground">
              {deleteUser?.fullName?.trim() || deleteUser?.email}
            </span>
            ? Cette action est irréversible.
          </p>
          <SheetFooter className="mt-6 gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={() => setDeleteUser(null)}>
              Annuler
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMut.isPending}
              onClick={() => void handleDelete()}
            >
              {deleteMut.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Supprimer
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  )
}
