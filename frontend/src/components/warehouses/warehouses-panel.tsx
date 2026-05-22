import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Boxes,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from 'lucide-react'
import { useLayoutEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { WarehouseFormDialog } from '@/components/warehouses/warehouse-form-dialog'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import { SkeletonTable } from '@/components/ui/Skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ApiError } from '@/lib/api'
import {
  clearWarehousesLocalCache,
  getWarehousesSessionCache,
  INVENTORY_SESSION_CACHE_TTL_MS,
  invalidateInventoryLevelsSessionCache,
  invalidateWarehousesSessionCache,
  readWarehousesLocalCache,
  setWarehousesSessionCache,
  writeWarehousesLocalCache,
} from '@/lib/inventory-session-cache'
import {
  deleteWarehouse,
  listWarehouses,
  updateWarehouse,
  type WarehouseRow,
} from '@/lib/inventory-api'
import {
  academyCard,
  academyPrimarySolidButtonClass,
  academyPrimaryToolbarButtonClass,
  academySuccessOutlineBadge,
} from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

function formatDate(iso: string | undefined) {
  if (!iso) return '—'
  try {
    return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(iso),
    )
  } catch {
    return '—'
  }
}

const WAREHOUSE_FILTER_MENU_CLASS =
  'max-h-[min(420px,calc(100vh-8rem))] overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 shadow-xl backdrop-blur-sm dark:border-border dark:bg-card/95'

function warehouseFilterPillClass(active: boolean): string {
  return cn(
    'inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    active && 'border-[#1F2937]/30 bg-[#1F2937]/[0.06]',
  )
}

const WAREHOUSE_TABLE_HEAD =
  'h-8 px-2 py-1.5 align-middle text-xs font-medium whitespace-nowrap text-[#6B7280] dark:text-muted-foreground'

function formatAddressSummary(row: WarehouseRow) {
  const parts = [
    row.addressLine1,
    [row.zip, row.city].filter(Boolean).join(' '),
    row.province,
  ].filter((p) => p?.trim())
  return parts.length > 0 ? parts.join(' · ') : null
}

type WarehousesPanelProps = {
  /** `page` : bouton Ajouter dans l’en-tête global ; `embedded` : dans la carte */
  variant?: 'page' | 'embedded'
}

export function WarehousesPanel({ variant = 'page' }: WarehousesPanelProps) {
  const { token } = useAuth()
  const { setPageHeaderEnd } = useOutletContext<AppLayoutOutletContext>()
  const { isReady: fulfillmentNavReady, showInventoryPage, hasConnectedStore } = useFulfillmentNavigation()
  const queryClient = useQueryClient()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingWarehouseId, setEditingWarehouseId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  const inventoryEnabled = fulfillmentNavReady && hasConnectedStore && showInventoryPage

  const warehousesInitial = useMemo(() => {
    if (!token) return undefined
    return getWarehousesSessionCache() ?? readWarehousesLocalCache(token) ?? undefined
  }, [token])

  const warehousesQ = useQuery({
    queryKey: ['warehouses'],
    queryFn: async () => {
      const rows = await listWarehouses(token!)
      setWarehousesSessionCache(rows)
      writeWarehousesLocalCache(token!, rows)
      return rows
    },
    enabled: Boolean(token && inventoryEnabled),
    initialData: warehousesInitial,
    staleTime: INVENTORY_SESSION_CACHE_TTL_MS,
    refetchOnMount: 'always',
  })

  const invalidate = () => {
    invalidateInventoryLevelsSessionCache()
    if (token) clearWarehousesLocalCache(token)
    else invalidateWarehousesSessionCache()
    void queryClient.invalidateQueries({ queryKey: ['warehouses'] })
  }

  const updateMut = useMutation({
    mutationFn: (input: { id: string; isDefault?: boolean }) =>
      updateWarehouse(token!, input.id, { isDefault: input.isDefault }),
    onSuccess: () => {
      setFeedback({ type: 'ok', text: 'Entrepôt mis à jour.' })
      invalidate()
    },
    onError: (e) =>
      setFeedback({
        type: 'err',
        text: e instanceof ApiError ? e.message : 'Mise à jour impossible.',
      }),
  })

  const deleteMut = useMutation({
    mutationFn: (id: string) => deleteWarehouse(token!, id),
    onSuccess: () => {
      setFeedback({ type: 'ok', text: 'Entrepôt supprimé.' })
      invalidate()
    },
    onError: (e) =>
      setFeedback({
        type: 'err',
        text: e instanceof ApiError ? e.message : 'Suppression impossible.',
      }),
  })

  const openCreate = () => {
    setEditingWarehouseId(null)
    setDialogOpen(true)
  }

  const openEdit = (row: WarehouseRow) => {
    setEditingWarehouseId(row.id)
    setDialogOpen(true)
  }

  const addButton = (
    <Button
      type="button"
      size={variant === 'page' ? 'lg' : 'sm'}
      className={cn(
        variant === 'page'
          ? cn(academyPrimaryToolbarButtonClass, 'h-9 shrink-0 gap-2 px-3 text-sm leading-none')
          : cn(academyPrimarySolidButtonClass, 'h-7 shrink-0 gap-1.5 rounded-lg px-2.5 text-sm'),
      )}
      onClick={openCreate}
    >
      <Plus className="size-4 shrink-0" aria-hidden />
      Ajouter
    </Button>
  )

  useLayoutEffect(() => {
    if (variant !== 'page' || !inventoryEnabled) {
      setPageHeaderEnd(null)
      return () => setPageHeaderEnd(null)
    }
    setPageHeaderEnd(
      <Button
        type="button"
        size="lg"
        className={cn(academyPrimaryToolbarButtonClass, 'h-9 shrink-0 gap-2 px-3 text-sm leading-none')}
        onClick={openCreate}
      >
        <Plus className="size-4 shrink-0" aria-hidden />
        Ajouter
      </Button>,
    )
    return () => setPageHeaderEnd(null)
  }, [variant, inventoryEnabled, setPageHeaderEnd])

  const allRows = warehousesQ.data ?? []
  const isLastWarehouse = allRows.length <= 1
  const searchNorm = searchQuery.trim().toLowerCase()
  const filteredRows = useMemo(() => {
    if (!searchNorm) return allRows
    return allRows.filter((row) => {
      const hay = [
        row.name,
        row.addressLine1,
        row.addressLine2,
        row.city,
        row.zip,
        row.province,
        row.country,
        formatAddressSummary(row),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(searchNorm)
    })
  }, [allRows, searchNorm])

  const showInitialSkeleton = warehousesQ.isPending && allRows.length === 0
  const isRefreshing = warehousesQ.isFetching && allRows.length > 0

  if (!fulfillmentNavReady) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="size-7 animate-spin text-[#1F2937] dark:text-primary" aria-hidden />
      </div>
    )
  }

  if (!hasConnectedStore) {
    return (
      <div className="space-y-6">
        <StoreConnectionCallout />
      </div>
    )
  }

  if (!showInventoryPage) {
    return (
      <Card className={cn(academyCard, 'max-w-2xl')}>
        <CardContent className="px-6 py-8 text-sm text-muted-foreground">
          Le module inventaire n&apos;est pas activé pour cette boutique. Activez la livraison interne ou
          externe dans{' '}
          <Link to="/settings?section=fulfillment" className="font-medium text-[#1F2937] underline dark:text-primary">
            Paramètres → Fulfillment
          </Link>
          .
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <article className={cn(academyCard)}>
        <div className="px-5 py-3">
          <div
            className="mb-2 flex w-full min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-1.5 dark:border-border dark:bg-muted/20"
            role="group"
            aria-label="Filtres entrepôts"
          >
            <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un entrepôt ou une adresse"
                className="h-7 rounded-lg border-[#E5E7EB] bg-white pl-8 text-sm shadow-xs dark:border-border dark:bg-card"
              />
            </div>
            {searchNorm ? (
              <button
                type="button"
                className={warehouseFilterPillClass(true)}
                onClick={() => setSearchQuery('')}
              >
                Réinitialiser
              </button>
            ) : null}
            <div
              className="ml-auto flex flex-wrap items-center gap-2 pl-2 sm:justify-end"
              role="group"
              aria-label="Actions entrepôts"
            >
              <span className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-transparent px-2 text-xs font-medium text-muted-foreground">
                <Boxes className="size-3.5 shrink-0 opacity-80" aria-hidden />
                {allRows.length} entrepôt{allRows.length !== 1 ? 's' : ''}
              </span>
              {variant === 'embedded' ? addButton : null}
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-7 border-[#E5E7EB] bg-white px-2 shadow-xs hover:border-[#1F2937]/25 dark:border-border dark:bg-card"
                disabled={showInitialSkeleton || !inventoryEnabled}
                onClick={() => void warehousesQ.refetch()}
                aria-label="Actualiser les entrepôts"
              >
                {warehousesQ.isFetching ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <RefreshCw className="size-4" aria-hidden />
                )}
              </Button>
            </div>
          </div>

          {feedback ? (
            <p
              className={cn(
                'mb-3 rounded-lg border px-3 py-2 text-sm',
                feedback.type === 'ok'
                  ? 'border-[#86EFAC] bg-[#F0FDF4] text-[#166534] dark:border-[#166534] dark:bg-[#14532D]/30 dark:text-[#86EFAC]'
                  : 'border-destructive/30 bg-destructive/10 text-destructive',
              )}
              role={feedback.type === 'err' ? 'alert' : 'status'}
            >
              {feedback.text}
            </p>
          ) : null}

          {showInitialSkeleton ? (
            <div className="py-2">
              <SkeletonTable
                rows={4}
                columns={5}
                columnWidths={['1.4fr', '2fr', '80px', '120px', '140px']}
                cellKinds={['medium', 'long', 'short', 'date', 'icon']}
              />
            </div>
          ) : allRows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E5E7EB] px-6 py-12 text-center dark:border-border">
              <Boxes className="mx-auto size-10 text-[#9CA3AF]" aria-hidden />
              <p className="mt-3 text-sm font-medium text-[#1F2937] dark:text-foreground">
                Aucun entrepôt configuré
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Le premier entrepôt créé sera défini par défaut automatiquement.
              </p>
              {variant === 'embedded' ? (
                <div className="mt-4 flex justify-center">{addButton}</div>
              ) : null}
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#E5E7EB] px-6 py-10 text-center dark:border-border">
              <p className="text-sm font-medium text-foreground">Aucun résultat pour cette recherche.</p>
              <p className="mt-1 text-xs text-muted-foreground">Modifiez les termes ou réinitialisez les filtres.</p>
            </div>
          ) : (
            <div
              className={cn(
                'max-h-[min(70vh,760px)] overflow-auto rounded-lg ring-1 ring-[#E5E7EB]/80 transition-opacity duration-150 dark:ring-border',
                isRefreshing && 'opacity-70',
              )}
            >
              <Table className="w-full text-sm">
                <TableHeader>
                  <TableRow className="border-[#E5E7EB] hover:bg-transparent dark:border-border">
                    <TableHead className={WAREHOUSE_TABLE_HEAD}>Nom</TableHead>
                    <TableHead className={WAREHOUSE_TABLE_HEAD}>Adresse</TableHead>
                    <TableHead className={cn(WAREHOUSE_TABLE_HEAD, 'text-right')}>Articles</TableHead>
                    <TableHead className={WAREHOUSE_TABLE_HEAD}>Mis à jour</TableHead>
                    <TableHead className={cn(WAREHOUSE_TABLE_HEAD, 'min-w-[168px] text-right')}>
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.map((row) => {
                    const addressSummary = formatAddressSummary(row)
                    const itemCount = row.itemCount ?? 0
                    const canDelete = !isLastWarehouse && itemCount === 0
                    return (
                      <TableRow key={row.id} className="border-[#E5E7EB] dark:border-border">
                        <TableCell className="px-2 py-1.5 align-middle">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium">{row.name}</span>
                            {row.isDefault ? (
                              <Badge variant="outline" className={academySuccessOutlineBadge}>
                                <Star className="mr-1 size-3 fill-current" aria-hidden />
                                Par défaut
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-[280px] px-2 py-1.5 align-middle text-sm text-muted-foreground">
                          <span className="line-clamp-2">{addressSummary ?? '—'}</span>
                        </TableCell>
                        <TableCell className="px-2 py-1.5 text-right align-middle tabular-nums text-sm font-medium">
                          {itemCount}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-2 py-1.5 align-middle text-xs text-muted-foreground">
                          {formatDate(row.updatedAt)}
                        </TableCell>
                        <TableCell className="px-2 py-1.5 text-right align-middle">
                          <div className="flex flex-wrap items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 shrink-0 rounded-lg px-2 text-xs"
                              onClick={() => openEdit(row)}
                            >
                              <Pencil className="size-3.5" aria-hidden />
                              Modifier
                            </Button>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  className="size-8 shrink-0 rounded-lg"
                                  aria-label={`Plus d’actions — ${row.name}`}
                                >
                                  <MoreHorizontal className="size-4" aria-hidden />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent
                                align="end"
                                className={cn('min-w-[12rem]', WAREHOUSE_FILTER_MENU_CLASS)}
                              >
                                {!row.isDefault ? (
                                  <DropdownMenuItem
                                    className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm last:mb-0"
                                    disabled={updateMut.isPending}
                                    onSelect={() => updateMut.mutate({ id: row.id, isDefault: true })}
                                  >
                                    <Star className="size-4" aria-hidden />
                                    Définir par défaut
                                  </DropdownMenuItem>
                                ) : null}
                                <DropdownMenuItem
                                  className="rounded-lg border border-transparent px-2 py-2 text-sm text-destructive focus:bg-destructive/10 focus:text-destructive"
                                  disabled={!canDelete || deleteMut.isPending}
                                  onSelect={() => {
                                    if (!canDelete) return
                                    if (!window.confirm(`Supprimer l'entrepôt « ${row.name} » ?`)) return
                                    deleteMut.mutate(row.id)
                                  }}
                                >
                                  <Trash2 className="size-4" aria-hidden />
                                  {itemCount > 0
                                    ? 'Supprimer (articles liés)'
                                    : isLastWarehouse
                                      ? 'Supprimer (dernier entrepôt)'
                                      : 'Supprimer'}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </article>

      <WarehouseFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        token={token}
        warehouseId={editingWarehouseId}
        onSaved={() => {
          setFeedback({
            type: 'ok',
            text: editingWarehouseId ? 'Entrepôt mis à jour.' : 'Entrepôt créé.',
          })
          invalidate()
        }}
      />
    </div>
  )
}
