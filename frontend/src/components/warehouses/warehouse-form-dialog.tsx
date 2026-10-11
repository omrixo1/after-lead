import { Boxes, Loader2, Plus, Star, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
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
  createWarehouse,
  getWarehouse,
  listInventoryChannelIntegrations,
  listWarehouseAssignableItems,
  setWarehouseStock,
  updateWarehouse,
  type ChannelIntegrationSummary,
  type WarehouseAssignableItem,
  type WarehouseInput,
  type WarehouseRow,
} from '@/lib/inventory-api'
import { academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

type WarehouseFormDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  token: string | null
  warehouseId: string | null
  onSaved: () => void
}

type StockLine = {
  itemId: string
  sku: string | null
  designation: string
  channelName: string | null
  quantity: string
  quantityReserved: number
  quantityDamaged: number
  quantityAvailable: number
}

function warehouseReservedBlockMessage(designation: string, quantityReserved: number): string {
  const units =
    quantityReserved === 1
      ? '1 unité est réservée'
      : `${quantityReserved} unités sont réservées`
  return (
    `Impossible de retirer « ${designation} » : ${units} pour des commandes en cours ` +
    `(confirmation, préparation ou expédition). Traitez ou annulez ces commandes avant de retirer le produit de l'entrepôt.`
  )
}

function findBlockedWarehouseStockChange(lines: StockLine[]): string | null {
  for (const line of lines) {
    const qty = Math.max(0, Math.trunc(Number.parseInt(line.quantity, 10) || 0))
    if (qty === 0 && line.quantityReserved > 0) {
      return warehouseReservedBlockMessage(line.designation, line.quantityReserved)
    }
  }
  return null
}

const emptyForm: WarehouseInput = {
  name: '',
  isDefault: false,
  addressLine1: '',
  addressLine2: '',
  city: '',
  zip: '',
  province: '',
  country: '',
}

function formFromRow(row: WarehouseRow): WarehouseInput {
  return {
    name: row.name,
    isDefault: row.isDefault,
    addressLine1: row.addressLine1 ?? '',
    addressLine2: row.addressLine2 ?? '',
    city: row.city ?? '',
    zip: row.zip ?? '',
    province: row.province ?? '',
    country: row.country ?? '',
  }
}

function linesFromWarehouseProducts(
  products: Awaited<ReturnType<typeof getWarehouse>>['products'],
  catalog: WarehouseAssignableItem[],
): StockLine[] {
  return products.map((p) => {
    const meta = catalog.find((c) => c.id === p.id)
    const available =
      p.quantityAvailable ?? Math.max(0, p.quantityInternal - p.quantityReserved)
    return {
      itemId: p.id,
      sku: p.sku,
      designation: p.designation,
      channelName: meta?.channelName ?? null,
      quantity: String(p.quantityInternal),
      quantityReserved: p.quantityReserved,
      quantityDamaged: p.quantityDamaged ?? 0,
      quantityAvailable: available,
    }
  })
}

export function WarehouseFormDialog({
  open,
  onOpenChange,
  token,
  warehouseId,
  onSaved,
}: WarehouseFormDialogProps) {
  const isEdit = Boolean(warehouseId)
  const [form, setForm] = useState<WarehouseInput>(emptyForm)
  const [shops, setShops] = useState<ChannelIntegrationSummary[]>([])
  const [shopFilter, setShopFilter] = useState<string>('all')
  const [catalog, setCatalog] = useState<WarehouseAssignableItem[]>([])
  const [stockLines, setStockLines] = useState<StockLine[]>([])
  const [initialStockIds, setInitialStockIds] = useState<string[]>([])
  const [pickId, setPickId] = useState('')
  /** Création : faux tout de suite pour afficher nom/adresse ; édition : vrai jusqu’à GET entrepôt + intégrations. */
  const [bootstrapping, setBootstrapping] = useState(false)
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Incrémenté à chaque chargement catalogue pour ignorer les réponses obsolètes (changement de boutique). */
  const catalogReqSeq = useRef(0)

  const resetStockState = useCallback(() => {
    setStockLines([])
    setInitialStockIds([])
    setPickId('')
    setCatalog([])
  }, [])

  const loadCatalog = useCallback(
    async (whId: string | null, channelIntegrationId: string) => {
      if (!token) return []
      return listWarehouseAssignableItems(token, {
        warehouseId: whId ?? undefined,
        channelIntegrationId: channelIntegrationId === 'all' ? undefined : channelIntegrationId,
      })
    },
    [token],
  )

  useEffect(() => {
    if (!open) {
      setBootstrapping(false)
      setCatalogLoading(false)
      return
    }
    setError(null)
    if (!token) {
      setForm(emptyForm)
      resetStockState()
      setShops([])
      setBootstrapping(false)
      setCatalogLoading(false)
      return
    }

    let cancelled = false
    const authToken = token

    if (!isEdit) {
      setForm(emptyForm)
      resetStockState()
      setBootstrapping(false)
    } else {
      setBootstrapping(true)
    }

    async function load() {
      const catalogReqId = ++catalogReqSeq.current
      setCatalogLoading(true)
      try {
        const [integrations, detail] = await Promise.all([
          listInventoryChannelIntegrations(authToken),
          isEdit && warehouseId ? getWarehouse(authToken, warehouseId) : Promise.resolve(null),
        ])
        if (cancelled) return

        const shopify = integrations.filter((i) => i.type === 'SHOPIFY')
        setShops(shopify)
        const defaultShop = shopify[0]?.id ?? 'all'
        setShopFilter(defaultShop)

        if (isEdit && detail) {
          setForm(formFromRow(detail))
        }
        setBootstrapping(false)

        const items = await loadCatalog(warehouseId, defaultShop)
        if (cancelled || catalogReqId !== catalogReqSeq.current) return
        setCatalog(items)

        if (isEdit && detail) {
          const lines = linesFromWarehouseProducts(detail.products, items)
          setStockLines(lines)
          setInitialStockIds(lines.map((l) => l.itemId))
        }
      } catch (e) {
        if (cancelled) return
        setError(e instanceof ApiError ? e.message : 'Chargement impossible.')
        setForm(emptyForm)
        resetStockState()
        setBootstrapping(false)
      } finally {
        if (!cancelled && catalogReqId === catalogReqSeq.current) setCatalogLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [open, token, warehouseId, loadCatalog, resetStockState])

  const onShopFilterChange = useCallback(
    (next: string) => {
      setShopFilter(next)
      if (!token || !open) return
      const catalogReqId = ++catalogReqSeq.current
      setCatalogLoading(true)
      void loadCatalog(warehouseId, next)
        .then((items) => {
          if (catalogReqId !== catalogReqSeq.current) return
          setCatalog(items)
        })
        .catch(() => {
          if (catalogReqId !== catalogReqSeq.current) return
          setCatalog([])
        })
        .finally(() => {
          if (catalogReqId === catalogReqSeq.current) setCatalogLoading(false)
        })
    },
    [token, open, warehouseId, loadCatalog],
  )

  const availableToAdd = useMemo(
    () => catalog.filter((item) => !stockLines.some((line) => line.itemId === item.id)),
    [catalog, stockLines],
  )

  function addProduct(itemId: string) {
    const item = catalog.find((c) => c.id === itemId)
    if (!item) return
    setStockLines((prev) => [
      ...prev,
      {
        itemId: item.id,
        sku: item.sku,
        designation: item.designation,
        channelName: item.channelName,
        quantity: item.inCurrentWarehouse ? String(item.quantityInternal) : '0',
        quantityReserved: item.inCurrentWarehouse ? item.quantityReserved : 0,
        quantityDamaged: 0,
        quantityAvailable: item.inCurrentWarehouse ? item.quantityAvailable : 0,
      },
    ])
    setPickId('')
  }

  function removeLine(itemId: string) {
    const line = stockLines.find((l) => l.itemId === itemId)
    if (line && line.quantityReserved > 0) {
      setError(warehouseReservedBlockMessage(line.designation, line.quantityReserved))
      return
    }
    setError(null)
    setStockLines((prev) => prev.filter((l) => l.itemId !== itemId))
  }

  function buildAssignments() {
    const fromLines = stockLines.map((line) => ({
      inventoryItemId: line.itemId,
      quantity: Math.max(0, Math.trunc(Number.parseInt(line.quantity, 10) || 0)),
    }))
    const currentIds = new Set(fromLines.map((a) => a.inventoryItemId))
    const cleared = initialStockIds
      .filter((id) => !currentIds.has(id))
      .map((inventoryItemId) => ({ inventoryItemId, quantity: 0 }))
    return [...fromLines, ...cleared]
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!token || !form.name.trim() || saving) return
    setSaving(true)
    setError(null)
    const body: WarehouseInput = {
      name: form.name.trim(),
      isDefault: form.isDefault,
      addressLine1: form.addressLine1?.trim() || undefined,
      addressLine2: form.addressLine2?.trim() || undefined,
      city: form.city?.trim() || undefined,
      zip: form.zip?.trim() || undefined,
      province: form.province?.trim() || undefined,
      country: form.country?.trim() || undefined,
    }
    try {
      let targetId = warehouseId
      if (isEdit && warehouseId) {
        await updateWarehouse(token, warehouseId, body)
      } else {
        const created = await createWarehouse(token, body)
        targetId = created.id
      }
      if (targetId) {
        const stockBlock = findBlockedWarehouseStockChange(stockLines)
        if (stockBlock) {
          setError(stockBlock)
          return
        }
        const assignments = buildAssignments()
        if (assignments.length > 0) {
          await setWarehouseStock(token, targetId, assignments)
        }
      }
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Enregistrement impossible.')
    } finally {
      setSaving(false)
    }
  }

  const shopLabel =
    shopFilter === 'all'
      ? 'Toutes les boutiques'
      : shops.find((s) => s.id === shopFilter)?.name?.trim() ||
        shops.find((s) => s.id === shopFilter)?.shopDomain ||
        'Boutique'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-6 py-5">
              <div className="flex min-w-0 items-start gap-3">
                <div
                  className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-[#1F2937] dark:text-primary"
                  aria-hidden
                >
                  <Boxes className="size-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <DialogTitle>
                    {isEdit ? 'Modifier l’entrepôt' : 'Nouvel entrepôt'}
                  </DialogTitle>
                  <p className="text-sm text-muted-foreground">
                    Nom, adresse, puis produits de la boutique et quantités stockées.
                  </p>
                </div>
              </div>
              <DialogClose
                type="button"
                className="rounded-lg p-2 text-muted-foreground hover:bg-muted"
                aria-label="Fermer"
              >
                <X className="size-4" />
              </DialogClose>
            </div>

            <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => void onSubmit(e)}>
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
                {error ? (
                  <p
                    className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                    role="alert"
                  >
                    {error}
                  </p>
                ) : null}

                {isEdit && bootstrapping ? (
                  <SkeletonText lines={8} />
                ) : (
                  <>
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <label className="text-xs font-medium" htmlFor="wh-dialog-name">
                          Nom *
                        </label>
                        <Input
                          id="wh-dialog-name"
                          value={form.name}
                          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                          placeholder="Ex. Entrepôt Tunis, Dépôt Sfax…"
                          className="h-10"
                          disabled={saving}
                          required
                        />
                      </div>
                      <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                        <input
                          type="checkbox"
                          className="size-4 rounded border-input"
                          checked={Boolean(form.isDefault)}
                          onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
                          disabled={saving}
                        />
                        <Star className="size-3.5" aria-hidden />
                        Définir comme entrepôt par défaut
                      </label>
                    </div>

                    <div className="space-y-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Adresse
                      </p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5 sm:col-span-2">
                          <label className="text-xs font-medium" htmlFor="wh-line1">
                            Ligne 1
                          </label>
                          <Input
                            id="wh-line1"
                            value={form.addressLine1 ?? ''}
                            onChange={(e) => setForm((f) => ({ ...f, addressLine1: e.target.value }))}
                            className="h-10"
                            disabled={saving}
                          />
                        </div>
                        <div className="space-y-1.5 sm:col-span-2">
                          <label className="text-xs font-medium" htmlFor="wh-line2">
                            Ligne 2
                          </label>
                          <Input
                            id="wh-line2"
                            value={form.addressLine2 ?? ''}
                            onChange={(e) => setForm((f) => ({ ...f, addressLine2: e.target.value }))}
                            className="h-10"
                            disabled={saving}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium" htmlFor="wh-city">
                            Ville
                          </label>
                          <Input
                            id="wh-city"
                            value={form.city ?? ''}
                            onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                            className="h-10"
                            disabled={saving}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium" htmlFor="wh-zip">
                            Code postal
                          </label>
                          <Input
                            id="wh-zip"
                            value={form.zip ?? ''}
                            onChange={(e) => setForm((f) => ({ ...f, zip: e.target.value }))}
                            className="h-10"
                            disabled={saving}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium" htmlFor="wh-province">
                            Gouvernorat / région
                          </label>
                          <Input
                            id="wh-province"
                            value={form.province ?? ''}
                            onChange={(e) => setForm((f) => ({ ...f, province: e.target.value }))}
                            className="h-10"
                            disabled={saving}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-medium" htmlFor="wh-country">
                            Pays
                          </label>
                          <Input
                            id="wh-country"
                            value={form.country ?? ''}
                            onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
                            className="h-10"
                            disabled={saving}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex flex-wrap items-end justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Stock boutique
                          </p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Produits synchronisés depuis {shopLabel}.
                          </p>
                        </div>
                        {shops.length > 1 ? (
                          <div className="space-y-1">
                            <label className="sr-only" htmlFor="wh-shop-filter">
                              Boutique
                            </label>
                            <Select
                              value={shopFilter}
                              onValueChange={onShopFilterChange}
                              disabled={saving || catalogLoading}
                            >
                              <SelectTrigger id="wh-shop-filter" size="sm" className="min-w-[10rem]">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">Toutes les boutiques</SelectItem>
                                {shops.map((s) => (
                                  <SelectItem key={s.id} value={s.id}>
                                    {s.name?.trim() || s.shopDomain || s.id}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        ) : null}
                      </div>

                      {catalogLoading ? (
                        <div className="space-y-2 rounded-lg border border-dashed border-border px-3 py-4">
                          <SkeletonText lines={4} />
                          <p className="text-center text-xs text-muted-foreground">Chargement du catalogue…</p>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <Select
                              value={pickId || undefined}
                              onValueChange={(id) => addProduct(id)}
                              disabled={saving || availableToAdd.length === 0}
                            >
                              <SelectTrigger className="min-w-0 flex-1">
                                <SelectValue
                                  placeholder={
                                    availableToAdd.length === 0
                                      ? 'Aucun autre produit disponible'
                                      : 'Ajouter un produit de la boutique…'
                                  }
                                />
                              </SelectTrigger>
                              <SelectContent>
                                {availableToAdd.map((item) => (
                                  <SelectItem key={item.id} value={item.id}>
                                    {(item.sku?.trim() || 'Sans SKU') + ' — ' + item.designation}
                                    {item.warehouseName && !item.inCurrentWarehouse
                                      ? ` (déjà dans ${item.warehouseName})`
                                      : ''}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button
                              type="button"
                              variant="outline"
                              className="h-10 shrink-0 gap-1.5"
                              disabled={saving || availableToAdd.length === 0 || !pickId}
                              onClick={() => pickId && addProduct(pickId)}
                            >
                              <Plus className="size-4" aria-hidden />
                              Ajouter
                            </Button>
                          </div>

                          {catalog.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">
                              Aucun produit boutique trouvé. Synchronisez le catalogue depuis{' '}
                              <span className="font-medium">Inventaire</span> puis réessayez.
                            </p>
                          ) : stockLines.length === 0 ? (
                            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">
                              Ajoutez les produits à stocker dans cet entrepôt et indiquez la quantité pour
                              chacun.
                            </p>
                          ) : (
                            <div className="max-h-56 overflow-auto rounded-lg border border-border">
                              <Table>
                                <TableHeader>
                                  <TableRow>
                                    <TableHead>Produit</TableHead>
                                    <TableHead className="w-12 text-right">Rés.</TableHead>
                                    <TableHead className="w-12 text-right">Endom.</TableHead>
                                    <TableHead className="w-12 text-right">Dispo.</TableHead>
                                    <TableHead className="w-[7rem] text-right">Stock ERP</TableHead>
                                    <TableHead className="w-10" />
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {stockLines.map((line) => (
                                    <TableRow key={line.itemId}>
                                      <TableCell>
                                        <p className="font-medium leading-snug">{line.designation}</p>
                                        <p className="font-mono text-xs text-muted-foreground">
                                          {line.sku?.trim() || 'Sans SKU'}
                                          {line.channelName ? ` · ${line.channelName}` : ''}
                                        </p>
                                      </TableCell>
                                      <TableCell
                                        className={cn(
                                          'text-right tabular-nums',
                                          line.quantityReserved > 0
                                            ? 'font-semibold text-amber-700 dark:text-amber-300'
                                            : 'text-muted-foreground',
                                        )}
                                        title={
                                          line.quantityReserved > 0
                                            ? 'Réservé pour des commandes en cours'
                                            : undefined
                                        }
                                      >
                                        {line.quantityReserved}
                                      </TableCell>
                                      <TableCell
                                        className={cn(
                                          'text-right tabular-nums',
                                          line.quantityDamaged > 0
                                            ? 'font-semibold text-orange-700 dark:text-orange-300'
                                            : 'text-muted-foreground',
                                        )}
                                      >
                                        {line.quantityDamaged}
                                      </TableCell>
                                      <TableCell className="text-right tabular-nums font-medium">
                                        {line.quantityAvailable}
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          type="number"
                                          min={line.quantityReserved > 0 ? line.quantityReserved : 0}
                                          step={1}
                                          inputMode="numeric"
                                          className="h-9 text-right tabular-nums"
                                          value={line.quantity}
                                          onChange={(e) => {
                                            setError(null)
                                            setStockLines((prev) =>
                                              prev.map((l) =>
                                                l.itemId === line.itemId
                                                  ? { ...l, quantity: e.target.value }
                                                  : l,
                                              ),
                                            )
                                          }}
                                          onBlur={() => {
                                            const qty = Math.max(
                                              0,
                                              Math.trunc(Number.parseInt(line.quantity, 10) || 0),
                                            )
                                            if (qty === 0 && line.quantityReserved > 0) {
                                              setError(
                                                warehouseReservedBlockMessage(
                                                  line.designation,
                                                  line.quantityReserved,
                                                ),
                                              )
                                            }
                                          }}
                                          disabled={saving}
                                          aria-label={`Quantité pour ${line.designation}`}
                                          title={
                                            line.quantityReserved > 0
                                              ? `Minimum ${line.quantityReserved} (réservations en cours)`
                                              : undefined
                                          }
                                        />
                                      </TableCell>
                                      <TableCell>
                                        {line.quantityReserved > 0 ? (
                                          <Tooltip>
                                            <TooltipTrigger asChild>
                                              <span className="inline-flex">
                                                <Button
                                                  type="button"
                                                  size="icon"
                                                  variant="ghost"
                                                  className="size-8 text-muted-foreground"
                                                  aria-label={`Retirer ${line.designation} (bloqué — réservations en cours)`}
                                                  disabled
                                                >
                                                  <Trash2 className="size-4" />
                                                </Button>
                                              </span>
                                            </TooltipTrigger>
                                            <TooltipContent side="left" className="max-w-xs">
                                              {warehouseReservedBlockMessage(
                                                line.designation,
                                                line.quantityReserved,
                                              )}
                                            </TooltipContent>
                                          </Tooltip>
                                        ) : (
                                          <Button
                                            type="button"
                                            size="icon"
                                            variant="ghost"
                                            className="size-8 text-destructive hover:bg-destructive/10"
                                            aria-label={`Retirer ${line.designation}`}
                                            disabled={saving}
                                            onClick={() => removeLine(line.itemId)}
                                          >
                                            <Trash2 className="size-4" />
                                          </Button>
                                        )}
                                      </TableCell>
                                    </TableRow>
                                  ))}
                                </TableBody>
                              </Table>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>

              <div className="flex shrink-0 justify-end gap-2 border-t border-border bg-muted/30 px-6 py-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={() => onOpenChange(false)}
                >
                  Annuler
                </Button>
                <Button
                  type="submit"
                  className={cn(academyPrimarySolidButtonClass, 'min-w-[7rem]')}
                  disabled={saving || (isEdit && bootstrapping) || !form.name.trim()}
                >
                  {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
                  {isEdit ? 'Enregistrer' : 'Ajouter'}
                </Button>
              </div>
            </form>
          </div>
      </DialogContent>
    </Dialog>
  )
}
