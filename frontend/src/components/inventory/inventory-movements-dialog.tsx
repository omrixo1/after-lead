import { History, RefreshCw, Search, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/Skeleton'
import {
  listInventoryMovements,
  type InventoryLevelRow,
  type InventoryMovementRow,
} from '@/lib/inventory-api'
import { cn } from '@/lib/utils'

const MOVEMENT_FETCH_LIMIT = 100

const MOVEMENT_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'all', label: 'Tous les types' },
  { value: 'RESERVE', label: 'Réservation' },
  { value: 'RELEASE', label: 'Libération' },
  { value: 'OUTBOUND', label: 'Sortie' },
  { value: 'INBOUND', label: 'Entrée' },
  { value: 'RETURN', label: 'Retour' },
  { value: 'RETURN_DAMAGED', label: 'Retour endommagé' },
  { value: 'ADJUSTMENT', label: 'Ajustement' },
  { value: 'TRANSFER_OUT', label: 'Transfert sortant' },
  { value: 'TRANSFER_IN', label: 'Transfert entrant' },
  { value: 'IMPORT', label: 'Import' },
  { value: 'SYNC_ADJUSTMENT', label: 'Sync canal' },
  { value: 'PO_RESERVED', label: 'Réservation achat' },
  { value: 'PO_RECEIVED', label: 'Réception achat' },
]

const PERIOD_OPTIONS = [
  { value: 'all', label: 'Toute la période' },
  { value: '7d', label: '7 derniers jours' },
  { value: '30d', label: '30 derniers jours' },
  { value: '90d', label: '90 derniers jours' },
] as const

type PeriodFilter = (typeof PERIOD_OPTIONS)[number]['value']

function formatMovementDate(iso: string) {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

function displaySku(s: string | null | undefined): string {
  const t = s?.trim()
  return t || 'Sans SKU'
}

function movementTypeLabel(type: string): string {
  return MOVEMENT_TYPE_OPTIONS.find((o) => o.value === type)?.label ?? type
}

function movementTypeBadgeClass(type: string): string {
  switch (type) {
    case 'RESERVE':
    case 'PO_RESERVED':
      return 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
    case 'OUTBOUND':
    case 'TRANSFER_OUT':
      return 'bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-200'
    case 'RETURN':
    case 'RETURN_DAMAGED':
      return 'bg-orange-100 text-orange-900 dark:bg-orange-950/60 dark:text-orange-200'
    case 'INBOUND':
    case 'TRANSFER_IN':
    case 'PO_RECEIVED':
    case 'IMPORT':
      return 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
    case 'RELEASE':
      return 'bg-violet-100 text-violet-900 dark:bg-violet-950/60 dark:text-violet-200'
    default:
      return 'bg-muted text-muted-foreground'
  }
}

function periodStart(period: PeriodFilter): Date | null {
  if (period === 'all') return null
  const days = period === '7d' ? 7 : period === '30d' ? 30 : 90
  const d = new Date()
  d.setDate(d.getDate() - days)
  return d
}

function MovementListSkeleton() {
  return (
    <div className="space-y-2" aria-busy aria-label="Chargement des mouvements">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="rounded-lg border border-border px-3 py-2.5"
          aria-hidden
        >
          <div className="flex items-start justify-between gap-2">
            <Skeleton className="h-5 w-28 rounded-md" />
            <Skeleton className="h-4 w-14 shrink-0 rounded-md" />
          </div>
          <Skeleton className="mt-2 h-3 w-full max-w-[95%] rounded-md" />
          <Skeleton className="mt-1.5 h-3 w-2/3 rounded-md" />
        </div>
      ))}
    </div>
  )
}

type InventoryMovementsDialogProps = {
  row: Pick<InventoryLevelRow, 'id' | 'sku' | 'designation'> | null
  token: string | null
  onClose: () => void
}

export function InventoryMovementsDialog({
  row,
  token,
  onClose,
}: InventoryMovementsDialogProps) {
  const [rows, setRows] = useState<InventoryMovementRow[]>([])
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('all')

  const load = useCallback(async () => {
    if (!row || !token) return
    setLoading(true)
    try {
      setRows(await listInventoryMovements(token, row.id, MOVEMENT_FETCH_LIMIT))
    } catch {
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [row, token])

  useEffect(() => {
    if (!row) {
      setRows([])
      setSearch('')
      setTypeFilter('all')
      setPeriodFilter('all')
      return
    }
    void load()
  }, [row, load])

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase()
    const start = periodStart(periodFilter)
    return rows.filter((m) => {
      if (typeFilter !== 'all' && m.type !== typeFilter) return false
      if (start && new Date(m.date) < start) return false
      if (!q) return true
      const hay = `${m.type} ${movementTypeLabel(m.type)} ${m.reason} ${m.quantity} ${formatMovementDate(m.date)}`.toLowerCase()
      return hay.includes(q)
    })
  }, [rows, search, typeFilter, periodFilter])

  const typesInData = useMemo(() => {
    const set = new Set(rows.map((r) => r.type))
    return MOVEMENT_TYPE_OPTIONS.filter((o) => o.value === 'all' || set.has(o.value))
  }, [rows])

  const hasActiveFilters =
    search.trim() !== '' || typeFilter !== 'all' || periodFilter !== 'all'

  if (!row) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="dialog" aria-modal aria-labelledby="inventory-movements-title">
      <button
        type="button"
        className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
        aria-label="Fermer"
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[min(90vh,640px)] w-full max-w-lg flex-col rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card">
        <div className="shrink-0 border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
              <History className="size-4 text-muted-foreground" aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <h3 id="inventory-movements-title" className="text-base font-semibold leading-snug">
                Historique mouvements
              </h3>
              <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                {displaySku(row.sku)}
                {row.designation ? ` · ${row.designation}` : ''}
              </p>
            </div>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8 shrink-0"
              aria-label="Fermer"
              onClick={onClose}
            >
              <X className="size-4" />
            </Button>
          </div>

          <div className="mt-4 space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                className="h-9 rounded-lg pl-9 pr-8 text-sm"
                placeholder="Rechercher motif, type, quantité…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                disabled={loading}
                aria-label="Rechercher dans l'historique"
              />
              {search ? (
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  aria-label="Effacer la recherche"
                  onClick={() => setSearch('')}
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-card px-2 text-sm"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                disabled={loading}
                aria-label="Filtrer par type de mouvement"
              >
                {typesInData.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <select
                className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-card px-2 text-sm"
                value={periodFilter}
                onChange={(e) => setPeriodFilter(e.target.value as PeriodFilter)}
                disabled={loading}
                aria-label="Filtrer par période"
              >
                {PERIOD_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="size-9 shrink-0"
                aria-label="Actualiser"
                disabled={loading}
                onClick={() => void load()}
              >
                <RefreshCw className={cn('size-4', loading && 'animate-spin')} />
              </Button>
            </div>
            {!loading ? (
              <p className="text-xs text-muted-foreground">
                {filteredRows.length === rows.length
                  ? `${rows.length} mouvement${rows.length !== 1 ? 's' : ''}`
                  : `${filteredRows.length} sur ${rows.length} mouvement${rows.length !== 1 ? 's' : ''}`}
                {rows.length >= MOVEMENT_FETCH_LIMIT
                  ? ` (max. ${MOVEMENT_FETCH_LIMIT} affichés)`
                  : ''}
                {hasActiveFilters ? (
                  <>
                    {' · '}
                    <button
                      type="button"
                      className="font-medium text-foreground underline-offset-2 hover:underline"
                      onClick={() => {
                        setSearch('')
                        setTypeFilter('all')
                        setPeriodFilter('all')
                      }}
                    >
                      Réinitialiser les filtres
                    </button>
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {loading ? (
            <MovementListSkeleton />
          ) : rows.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Aucun mouvement enregistré pour cet article.
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Aucun mouvement ne correspond aux filtres.
            </div>
          ) : (
            <ul className="space-y-2 text-sm">
              {filteredRows.map((m) => (
                <li
                  key={m.id}
                  className="rounded-lg border border-border px-3 py-2.5 transition-colors hover:bg-muted/30"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={cn(
                        'inline-flex max-w-[min(100%,14rem)] shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold',
                        movementTypeBadgeClass(m.type),
                      )}
                    >
                      {movementTypeLabel(m.type)}
                    </span>
                    <span
                      className={cn(
                        'shrink-0 tabular-nums text-sm font-semibold',
                        m.quantity > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : m.quantity < 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-muted-foreground',
                      )}
                    >
                      {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                    </span>
                  </div>
                  {m.reason ? (
                    <p className="mt-1.5 text-xs leading-snug text-foreground">{m.reason}</p>
                  ) : null}
                  <p className="mt-1 text-xs text-muted-foreground">{formatMovementDate(m.date)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="shrink-0 border-t border-[#E5E7EB] px-5 py-3 dark:border-border">
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={onClose}>
              Fermer
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
