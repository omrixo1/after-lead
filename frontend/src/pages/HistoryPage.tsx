import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Info,
  Layers,
  ListFilter,
  Loader2,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import { CodPeriodRangePicker } from '@/components/cod-period-range-picker'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { SkeletonTable } from '@/components/ui/Skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ApiError } from '@/lib/api'
import {
  AUDIT_ENTITY_FILTER_OPTIONS,
  auditContextLine,
  auditDescriptionDisplay,
  auditHttpMethodFriendlyLabel,
  auditModuleLabel,
  auditUserDisplayLabel,
  shortEntityRef,
} from '@/lib/audit-display'
import {
  AUDIT_LOG_PAGE_SIZE_OPTIONS,
  getStoredAuditLogPageSize,
  normalizeAuditLogPageSize,
  persistAuditLogPagePrefs,
  type AuditLogPageSize,
} from '@/lib/audit-log-page-prefs'
import { listAuditLogs, type AuditLogRow } from '@/lib/audit-api'
import { queryKeys } from '@/lib/query-keys'
import { listAdmins, type AdminUserRow } from '@/lib/users-api'
import { academySuccessBgSoft } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

const dtf = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

const AUDIT_HISTORY_TOOLBAR_LABEL = 'Historique — recherche et filtres'

const AUDIT_TOOLBAR_MENU_CONTENT_CLASS =
  'max-h-[min(420px,calc(100vh-8rem))] overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 shadow-xl backdrop-blur-sm dark:border-border dark:bg-card/95'

function auditToolbarFilterPillClass(active: boolean): string {
  return cn(
    'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    active && 'border-[#1F2937]/30 bg-[#1F2937]/[0.06]',
  )
}

type AuditColumnId = 'date' | 'user' | 'method' | 'description' | 'module'

const AUDIT_COLUMN_ORDER: AuditColumnId[] = ['date', 'user', 'method', 'description', 'module']

const AUDIT_COLUMN_META: Record<AuditColumnId, { label: string }> = {
  date: { label: 'Date' },
  user: { label: 'Nom' },
  method: { label: 'Type d’action' },
  description: { label: 'Description' },
  module: { label: 'Module · contexte' },
}

const HIDDEN_COLUMNS_STORAGE_KEY = 'erp_audit_history_hidden_columns_v1'

function loadHiddenColumns(): Set<AuditColumnId> {
  try {
    const raw = localStorage.getItem(HIDDEN_COLUMNS_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return new Set()
    return new Set(parsed.filter((x): x is AuditColumnId => AUDIT_COLUMN_ORDER.includes(x as AuditColumnId)))
  } catch {
    return new Set()
  }
}

function persistHiddenColumns(hidden: Set<AuditColumnId>) {
  try {
    localStorage.setItem(HIDDEN_COLUMNS_STORAGE_KEY, JSON.stringify([...hidden]))
  } catch {
    // ignore
  }
}

type HttpMethodFilter = 'all' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

const HTTP_METHOD_OPTIONS: { value: HttpMethodFilter; label: string }[] = [
  { value: 'all', label: 'Type d’action' },
  { value: 'POST', label: 'Ajout' },
  { value: 'PATCH', label: 'Modification' },
  { value: 'PUT', label: 'Mise à jour' },
  { value: 'DELETE', label: 'Suppression' },
]

function actionBadgeClass(method: string) {
  if (method === 'POST') return academySuccessBgSoft
  if (method === 'PATCH' || method === 'PUT')
    return 'bg-amber-100 text-amber-950 dark:bg-amber-950/35 dark:text-amber-100'
  if (method === 'DELETE') return 'bg-rose-100 text-rose-900 dark:bg-rose-950/35 dark:text-rose-100'
  return 'bg-slate-100 text-slate-700 dark:bg-muted dark:text-muted-foreground'
}

function visiblePageItems(
  totalPages: number,
  currentZeroBased: number,
): Array<number | 'ellipsis'> {
  if (totalPages <= 0) return []
  if (totalPages <= 9) {
    return Array.from({ length: totalPages }, (_, i) => i + 1)
  }
  const current = currentZeroBased + 1
  const pages = new Set<number>()
  pages.add(1)
  pages.add(totalPages)
  for (let d = -2; d <= 2; d++) {
    const p = current + d
    if (p >= 1 && p <= totalPages) pages.add(p)
  }
  const sorted = [...pages].sort((a, b) => a - b)
  const out: Array<number | 'ellipsis'> = []
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('ellipsis')
    out.push(sorted[i])
  }
  return out
}

function entityFilterLabel(value: string): string {
  return AUDIT_ENTITY_FILTER_OPTIONS.find((o) => o.value === value)?.label ?? 'Module'
}

function userFilterPillLabel(userId: string, admins: AdminUserRow[]): string {
  if (!userId.trim()) return 'Utilisateur'
  const row = admins.find((a) => a.id === userId)
  const name = row?.fullName?.trim()
  if (name) return name
  if (row?.email?.trim()) return row.email.trim()
  return 'Utilisateur'
}

function formatAuditMetadata(raw: unknown): string {
  if (raw == null) return 'Aucune donnée supplémentaire.'
  try {
    return JSON.stringify(raw, null, 2)
  } catch {
    return String(raw)
  }
}

function DetailField({
  label,
  value,
  mono = false,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 dark:border-border dark:bg-muted/20">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div
        className={cn(
          'mt-1 break-words text-sm text-[#1F2937] dark:text-foreground',
          mono && 'font-mono text-xs',
        )}
      >
        {value || '—'}
      </div>
    </div>
  )
}

export function HistoryPage() {
  const { token, user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedUserId = searchParams.get('userId')?.trim() || ''

  const [searchInput, setSearchInput] = useState('')
  const [searchDebounced, setSearchDebounced] = useState('')
  const [periodFrom, setPeriodFrom] = useState('')
  const [periodTo, setPeriodTo] = useState('')
  const [methodFilter, setMethodFilter] = useState<HttpMethodFilter>('all')
  const [moduleFilter, setModuleFilter] = useState<string>('all')

  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState<AuditLogPageSize>(() => getStoredAuditLogPageSize(25))
  const [hiddenColumns, setHiddenColumns] = useState<Set<AuditColumnId>>(() => loadHiddenColumns())
  const [detailsRow, setDetailsRow] = useState<AuditLogRow | null>(null)

  useEffect(() => {
    const t = window.setTimeout(() => setSearchDebounced(searchInput.trim()), 400)
    return () => window.clearTimeout(t)
  }, [searchInput])

  const visibleColumnIds = useMemo(
    () => AUDIT_COLUMN_ORDER.filter((id) => !hiddenColumns.has(id)),
    [hiddenColumns],
  )

  const filtersActive =
    Boolean(searchDebounced) ||
    Boolean(periodFrom.trim()) ||
    Boolean(periodTo.trim()) ||
    methodFilter !== 'all' ||
    moduleFilter !== 'all' ||
    (Boolean(user?.isSuperAdmin) && Boolean(selectedUserId.trim()))

  const auditQueryParams = useMemo(
    () => ({
      limit: pageSize,
      offset: page * pageSize,
      userId: selectedUserId,
      q: searchDebounced,
      method: methodFilter === 'all' ? '' : methodFilter,
      entityType: moduleFilter === 'all' ? '' : moduleFilter,
      dateFrom: periodFrom.trim(),
      dateTo: periodTo.trim(),
    }),
    [
      page,
      pageSize,
      selectedUserId,
      searchDebounced,
      methodFilter,
      moduleFilter,
      periodFrom,
      periodTo,
    ],
  )

  const adminsQuery = useQuery({
    queryKey: queryKeys.hrAdmins(),
    queryFn: () => listAdmins(token!),
    enabled: Boolean(token && user?.isSuperAdmin),
  })
  const adminRows = adminsQuery.data ?? []

  const auditQuery = useQuery({
    queryKey: queryKeys.auditLogs(auditQueryParams),
    queryFn: () =>
      listAuditLogs(token!, {
        limit: auditQueryParams.limit,
        offset: auditQueryParams.offset,
        userId: auditQueryParams.userId || undefined,
        q: auditQueryParams.q || undefined,
        method: auditQueryParams.method || undefined,
        entityType: auditQueryParams.entityType || undefined,
        dateFrom: auditQueryParams.dateFrom || undefined,
        dateTo: auditQueryParams.dateTo || undefined,
      }),
    enabled: Boolean(token),
    placeholderData: keepPreviousData,
  })

  const rows = auditQuery.data?.items ?? []
  const total = auditQuery.data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(page, pageCount - 1)

  useEffect(() => {
    setPage((p) => Math.min(p, Math.max(0, pageCount - 1)))
  }, [pageCount])

  const loadingFetch = auditQuery.isPending && !auditQuery.data
  const fetching = auditQuery.isFetching
  const errorMessage = auditQuery.error
    ? auditQuery.error instanceof ApiError
      ? auditQuery.error.message
      : 'Chargement de l’historique impossible.'
    : null

  useEffect(() => {
    setPage(0)
  }, [
    selectedUserId,
    pageSize,
    searchDebounced,
    periodFrom,
    periodTo,
    methodFilter,
    moduleFilter,
  ])

  const rangeLabel = useMemo(() => {
    if (total === 0) return '—'
    const start = safePage * pageSize + 1
    const end = Math.min(total, (safePage + 1) * pageSize)
    const noun = total > 1 ? 'entrées' : 'entrée'
    return `Affichage ${start}–${end} sur ${total} ${noun}`
  }, [total, safePage, pageSize])

  function toggleColumn(id: AuditColumnId, show: boolean) {
    setHiddenColumns((prev) => {
      const next = new Set(prev)
      const visibleCount = AUDIT_COLUMN_ORDER.filter((c) => !next.has(c)).length
      if (!show && visibleCount <= 1 && !next.has(id)) return prev
      if (show) next.delete(id)
      else next.add(id)
      persistHiddenColumns(next)
      return next
    })
  }

  function renderCell(colId: AuditColumnId, row: AuditLogRow) {
    switch (colId) {
      case 'date':
        return (
          <TableCell key={colId} className="whitespace-nowrap text-xs text-muted-foreground">
            {dtf.format(new Date(row.createdAt))}
          </TableCell>
        )
      case 'user':
        return (
          <TableCell
            key={colId}
            className="max-w-[220px] truncate text-sm"
            title={row.userEmail ?? undefined}
          >
            {auditUserDisplayLabel(row)}
          </TableCell>
        )
      case 'method':
        return (
          <TableCell key={colId}>
            <Badge
              variant="secondary"
              className={actionBadgeClass(row.method)}
              title={row.method}
            >
              {auditHttpMethodFriendlyLabel(row.method)}
            </Badge>
          </TableCell>
        )
      case 'description':
        return (
          <TableCell
            key={colId}
            className="max-w-[min(520px,90vw)] whitespace-normal text-sm leading-snug text-muted-foreground"
          >
            {auditDescriptionDisplay(row)}
          </TableCell>
        )
      case 'module':
        return (
          <TableCell
            key={colId}
            className="max-w-[min(380px,85vw)] whitespace-normal text-sm leading-snug"
          >
            <div className="font-medium text-[#1F2937] dark:text-foreground">{auditModuleLabel(row.path)}</div>
            <div className="mt-1 text-xs text-muted-foreground">{auditContextLine(row)}</div>
          </TableCell>
        )
      default:
        return null
    }
  }

  return (
    <div className="space-y-6">
      <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
        <CardHeader className="space-y-2 border-b border-slate-100 pb-2 dark:border-border/80">
          <div
            role="toolbar"
            aria-label={AUDIT_HISTORY_TOOLBAR_LABEL}
            className="grid gap-2"
          >
            <div
              className="flex w-full min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-1.5 dark:border-border dark:bg-muted/20"
              role="group"
              aria-label="Filtres et recherche"
            >
              <div className="relative h-9 w-[min(100%,320px)] shrink-0">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-[15px] -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                  strokeWidth={2.25}
                />
                <Input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Rechercher description, chemin, e-mail, action…"
                  autoComplete="off"
                  aria-label="Filtrer l’historique"
                  className={cn(
                    'h-9 border-[#E5E7EB] bg-white py-0 pl-9 pr-2.5 text-sm leading-9 shadow-xs dark:border-border dark:bg-card',
                    'placeholder:text-muted-foreground/80',
                  )}
                />
              </div>

              <CodPeriodRangePicker
                periodFrom={periodFrom}
                periodTo={periodTo}
                onApply={(from, to) => {
                  setPeriodFrom(from)
                  setPeriodTo(to)
                }}
                ariaSummaryPrefix="Plage de dates de l’historique"
              />

              {user?.isSuperAdmin ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className={cn(
                        auditToolbarFilterPillClass(Boolean(selectedUserId.trim())),
                        'min-w-[min(280px,calc(100vw-2rem))] max-w-[min(280px,calc(100vw-2rem))]',
                      )}
                      aria-label="Filtrer par utilisateur"
                    >
                      <Users className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                      <span className="max-w-[min(160px,calc(100vw-12rem))] truncate">
                        {userFilterPillLabel(selectedUserId, adminRows)}
                      </span>
                      <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className={cn('w-[min(calc(100vw-2rem),280px)]', AUDIT_TOOLBAR_MENU_CONTENT_CLASS)}
                  >
                    <DropdownMenuRadioGroup
                      value={selectedUserId.trim() || 'all'}
                      onValueChange={(v) => {
                        const next = new URLSearchParams(searchParams)
                        if (v === 'all') next.delete('userId')
                        else next.set('userId', v)
                        setSearchParams(next, { replace: true })
                      }}
                    >
                      <DropdownMenuRadioItem
                        value="all"
                        className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                      >
                        Tous les utilisateurs
                      </DropdownMenuRadioItem>
                      {adminRows.map((row) => (
                        <DropdownMenuRadioItem
                          key={row.id}
                          value={row.id}
                          className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                        >
                          <span className="block truncate font-medium text-[#1F2937] dark:text-foreground">
                            {row.fullName?.trim() || row.email}
                          </span>
                          {row.fullName?.trim() ? (
                            <span className="mt-0.5 block truncate font-mono text-[11px] text-muted-foreground">
                              {row.email}
                            </span>
                          ) : null}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={auditToolbarFilterPillClass(methodFilter !== 'all')}
                    aria-label="Filtrer par type d’action"
                  >
                    <ListFilter className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                    <span className="max-w-[min(140px,calc(100vw-12rem))] truncate">
                      {HTTP_METHOD_OPTIONS.find((o) => o.value === methodFilter)?.label ?? 'Type d’action'}
                    </span>
                    <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className={cn('w-[min(calc(100vw-2rem),216px)]', AUDIT_TOOLBAR_MENU_CONTENT_CLASS)}>
                  <DropdownMenuRadioGroup
                    value={methodFilter}
                    onValueChange={(v) => setMethodFilter(v as HttpMethodFilter)}
                  >
                    {HTTP_METHOD_OPTIONS.map((o) => (
                      <DropdownMenuRadioItem
                        key={o.value}
                        value={o.value}
                        className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                      >
                        {o.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={auditToolbarFilterPillClass(moduleFilter !== 'all')}
                    aria-label="Filtrer par domaine fonctionnel"
                  >
                    <Layers className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                    <span className="max-w-[min(160px,calc(100vw-12rem))] truncate">{entityFilterLabel(moduleFilter)}</span>
                    <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className={cn('w-[min(calc(100vw-2rem),252px)]', AUDIT_TOOLBAR_MENU_CONTENT_CLASS)}>
                  <DropdownMenuRadioGroup value={moduleFilter} onValueChange={setModuleFilter}>
                    {AUDIT_ENTITY_FILTER_OPTIONS.map((o) => (
                      <DropdownMenuRadioItem
                        key={o.value}
                        value={o.value}
                        className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                      >
                        {o.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>

              {filtersActive ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-9 text-xs text-muted-foreground"
                  onClick={() => {
                    setSearchInput('')
                    setPeriodFrom('')
                    setPeriodTo('')
                    setMethodFilter('all')
                    setModuleFilter('all')
                    if (user?.isSuperAdmin) {
                      const next = new URLSearchParams(searchParams)
                      next.delete('userId')
                      setSearchParams(next, { replace: true })
                    }
                  }}
                >
                  Réinitialiser filtres
                </Button>
              ) : null}

              <div
                className="ml-auto flex flex-wrap items-center gap-2 pl-2 sm:justify-end"
                role="group"
                aria-label="Affichage et actualisation"
              >
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className={auditToolbarFilterPillClass(hiddenColumns.size > 0)}
                      aria-label="Choisir les colonnes affichées dans le tableau"
                    >
                      <Columns2 className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                      <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className={cn('w-[min(calc(100vw-2rem),260px)]', AUDIT_TOOLBAR_MENU_CONTENT_CLASS)}>
                    {AUDIT_COLUMN_ORDER.map((colId) => {
                      const checked = !hiddenColumns.has(colId)
                      const lockLast = visibleColumnIds.length <= 1 && checked
                      return (
                        <DropdownMenuCheckboxItem
                          key={colId}
                          className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm last:mb-0 focus:border-[#1F2937]/15 focus:bg-[#1F2937]/10 data-disabled:opacity-50"
                          checked={checked}
                          disabled={lockLast}
                          onCheckedChange={(on) => toggleColumn(colId, Boolean(on))}
                          onSelect={(e) => e.preventDefault()}
                        >
                          {AUDIT_COLUMN_META[colId].label}
                        </DropdownMenuCheckboxItem>
                      )
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>

                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="border-[#E5E7EB] bg-white shadow-xs hover:border-[#1F2937]/25 dark:border-border dark:bg-card"
                  onClick={() => void auditQuery.refetch()}
                  disabled={fetching}
                  aria-label="Actualiser"
                >
                  {fetching ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <RefreshCw className="size-4" aria-hidden />
                  )}
                </Button>
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="px-3 pt-2 sm:px-4">
          {errorMessage ? (
            <p className="mb-4 rounded-lg bg-destructive/10 px-4 py-3 text-sm text-destructive">{errorMessage}</p>
          ) : null}

          {loadingFetch && rows.length === 0 ? (
            <SkeletonTable
              rows={8}
              columns={Math.max(3, visibleColumnIds.length)}
              columnWidths={Array.from({ length: Math.max(3, visibleColumnIds.length) }, () => '1fr')}
              cellKinds={Array.from({ length: Math.max(3, visibleColumnIds.length) }, (_, i) =>
                i === 0 ? 'date' : 'long',
              )}
            />
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {filtersActive
                ? 'Aucune entrée ne correspond aux filtres.'
                : 'Aucune action journalisée.'}
            </p>
          ) : (
            <>
              <div className="overflow-x-auto rounded-lg ring-1 ring-slate-900/[0.06] dark:ring-border">
                <Table>
                  <TableHeader>
                    <TableRow className="group/cod-head border-b border-slate-200/90 bg-slate-50/90 hover:bg-slate-50/90 dark:border-border dark:bg-muted/35 dark:hover:bg-muted/35">
                      <TableHead className="w-10 text-center">
                        <input
                          type="checkbox"
                          aria-label="Selectionner toutes les lignes"
                          className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                          onChange={(e) => {
                            const table = e.currentTarget.closest('table')
                            if (!table) return
                            const boxes = table.querySelectorAll<HTMLInputElement>(
                              'tbody input[type="checkbox"][data-row-select="true"]',
                            )
                            boxes.forEach((box) => {
                              box.checked = e.currentTarget.checked
                            })
                          }}
                        />
                      </TableHead>
                      {visibleColumnIds.map((colId) => (
                        <TableHead
                          key={colId}
                          className="text-xs font-semibold text-[#1F2937] dark:text-foreground"
                        >
                          {AUDIT_COLUMN_META[colId].label}
                        </TableHead>
                      ))}
                      <TableHead className="w-24 text-right text-xs font-semibold text-[#1F2937] dark:text-foreground">
                        Détails
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id} title={row.path}>
                        <TableCell className="w-10 align-middle">
                          <input
                            type="checkbox"
                            aria-label={`Selectionner la ligne ${row.id}`}
                            data-row-select="true"
                            className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                          />
                        </TableCell>
                        {visibleColumnIds.map((colId) => renderCell(colId, row))}
                        <TableCell className="whitespace-nowrap text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 rounded-lg px-2 text-[11px]"
                            onClick={() => setDetailsRow(row)}
                          >
                            <Info className="size-3.5" aria-hidden />
                            Détails
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="mt-4 flex flex-col gap-3 border-t border-border/70 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
                <p className="text-xs tabular-nums text-muted-foreground">{rangeLabel}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="whitespace-nowrap">Par page</span>
                    <select
                      value={pageSize}
                      aria-label="Nombre d’entrées par page"
                      onChange={(e) => {
                        const n = normalizeAuditLogPageSize(Number(e.target.value), 25)
                        setPageSize(n)
                        setPage(0)
                        persistAuditLogPagePrefs({ pageSize: n })
                      }}
                      className={cn(
                        'h-8 rounded-lg border border-input bg-background px-2 py-1 text-xs font-medium text-foreground shadow-xs outline-none',
                        'focus-visible:ring-2 focus-visible:ring-ring/40',
                      )}
                    >
                      {AUDIT_LOG_PAGE_SIZE_OPTIONS.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <nav className="flex flex-wrap items-center gap-1" aria-label="Pagination">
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
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
      {detailsRow ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer les détails"
            onClick={() => setDetailsRow(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="audit-details-title"
            className="relative z-10 flex max-h-[min(90vh,760px)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] bg-[#FAFAFA] px-5 py-4 dark:border-border dark:bg-muted/20">
              <div className="min-w-0">
                <h2 id="audit-details-title" className="text-lg font-semibold text-[#1F2937] dark:text-foreground">
                  Détails de l’action
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {dtf.format(new Date(detailsRow.createdAt))} · {auditUserDisplayLabel(detailsRow)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="-mr-1 shrink-0"
                aria-label="Fermer"
                onClick={() => setDetailsRow(null)}
              >
                <X className="size-4" aria-hidden />
              </Button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-border dark:bg-card">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Description complète
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm font-medium leading-relaxed text-[#1F2937] dark:text-foreground">
                  {auditDescriptionDisplay(detailsRow)}
                </p>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <DetailField label="Date" value={dtf.format(new Date(detailsRow.createdAt))} />
                <DetailField label="Utilisateur" value={auditUserDisplayLabel(detailsRow)} />
                <DetailField label="E-mail" value={detailsRow.userEmail ?? '—'} />
                <DetailField label="Type d’action" value={auditHttpMethodFriendlyLabel(detailsRow.method)} />
                <DetailField label="Module" value={auditModuleLabel(detailsRow.path)} />
                <DetailField label="Contexte" value={auditContextLine(detailsRow)} />
                <DetailField label="Ressource" value={detailsRow.entityId ? shortEntityRef(detailsRow.entityId) : '—'} mono />
                <DetailField label="Chemin technique" value={detailsRow.path} mono />
                <DetailField label="Action interne" value={detailsRow.action} mono />
                <DetailField label="ID journal" value={detailsRow.id} mono />
              </div>

              <div className="mt-4 rounded-xl border border-[#E5E7EB] bg-[#0f172a] p-4 text-slate-100 shadow-inner dark:border-border">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-slate-300">
                  Données enregistrées
                </div>
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words text-xs leading-relaxed">
                  {formatAuditMetadata(detailsRow.metadata)}
                </pre>
              </div>
            </div>

            <div className="flex justify-end border-t border-[#E5E7EB] bg-[#FAFAFA] px-5 py-4 dark:border-border dark:bg-muted/20">
              <Button type="button" variant="outline" onClick={() => setDetailsRow(null)}>
                Fermer
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
