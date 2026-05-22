import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Boxes, Loader2, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { useLayoutEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { WarehouseFormDialog } from '@/components/warehouses/warehouse-form-dialog'
import { useFulfillmentNavigation } from '@/context/fulfillment-navigation-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import { SkeletonText } from '@/components/ui/Skeleton'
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
import { academyCard, academyPrimaryToolbarButtonClass, academySuccessOutlineBadge } from '@/lib/academy-ui'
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
      size={variant === 'embedded' ? 'sm' : 'lg'}
      className={cn(
        variant === 'page'
          ? cn(academyPrimaryToolbarButtonClass, 'h-9 shrink-0 gap-2 px-3 text-sm leading-none')
          : 'gap-1.5',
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

  const rows = warehousesQ.data ?? []
  const isLastWarehouse = rows.length <= 1

  return (
    <div className="space-y-6">
      {feedback ? (
        <p
          className={cn(
            'rounded-lg border px-3 py-2 text-sm',
            feedback.type === 'ok'
              ? 'border-[#86EFAC] bg-[#F0FDF4] text-[#166534] dark:border-[#166534] dark:bg-[#14532D]/30 dark:text-[#86EFAC]'
              : 'border-destructive/30 bg-destructive/10 text-destructive',
          )}
          role={feedback.type === 'err' ? 'alert' : 'status'}
        >
          {feedback.text}
        </p>
      ) : null}

      <Card className={cn(academyCard)}>
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
          <div className="flex items-center gap-2">
            <Boxes className="size-5 text-[#1F2937] dark:text-primary" aria-hidden />
            <p className="text-sm font-semibold text-[#1F2937] dark:text-foreground">
              {rows.length} entrepôt{rows.length !== 1 ? 's' : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {variant === 'embedded' ? addButton : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={warehousesQ.isFetching}
              onClick={() => void warehousesQ.refetch()}
            >
              {warehousesQ.isFetching ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Actualiser
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {warehousesQ.isPending && !warehousesQ.data ? (
            <div className="p-5">
              <SkeletonText lines={4} />
            </div>
          ) : rows.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-muted-foreground">
              Aucun entrepôt. Le premier créé sera défini par défaut automatiquement.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nom</TableHead>
                  <TableHead>Adresse</TableHead>
                  <TableHead>Articles</TableHead>
                  <TableHead>Mis à jour</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const addressSummary = formatAddressSummary(row)
                  return (
                    <TableRow key={row.id} className="cursor-pointer" onClick={() => openEdit(row)}>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{row.name}</span>
                          {row.isDefault ? (
                            <Badge variant="outline" className={academySuccessOutlineBadge}>
                              <Star className="mr-1 size-3 fill-current" aria-hidden />
                              Par défaut
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[14rem] truncate text-sm text-muted-foreground">
                        {addressSummary ?? '—'}
                      </TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">
                        {row.itemCount ?? 0}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDate(row.updatedAt)}
                      </TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end gap-1">
                          {!row.isDefault ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={updateMut.isPending}
                              title="Définir par défaut"
                              onClick={() => updateMut.mutate({ id: row.id, isDefault: true })}
                            >
                              <Star className="size-4" aria-hidden />
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => openEdit(row)}
                            aria-label={`Modifier ${row.name}`}
                          >
                            <Pencil className="size-4" aria-hidden />
                          </Button>
                          {!isLastWarehouse ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                              disabled={deleteMut.isPending || (row.itemCount ?? 0) > 0}
                              title={
                                (row.itemCount ?? 0) > 0
                                  ? 'Suppression impossible : articles liés'
                                  : 'Supprimer'
                              }
                              onClick={() => {
                                if (!window.confirm(`Supprimer l'entrepôt « ${row.name} » ?`)) return
                                deleteMut.mutate(row.id)
                              }}
                            >
                              <Trash2 className="size-4" aria-hidden />
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled
                              title="Au moins un entrepôt doit rester actif"
                              aria-label="Suppression impossible : au moins un entrepôt requis"
                            >
                              <Trash2 className="size-4 opacity-40" aria-hidden />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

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
