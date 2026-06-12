import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import {
  buildCollectionTree,
  resolveCategoryPickerPath,
} from '@/dashboard/lib/collection-tree'
import { ChevronDown, ChevronRight, Eye, EyeOff, ImagePlus, Loader2, Trash2 } from 'lucide-react'

import { StorefrontProductImage } from '@/components/storefront/StorefrontProductImage'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import type { Collection, Product } from '@/dashboard/data/types'
import {
  PRODUCT_IMAGE_ACCEPT,
  uploadProductImageFiles,
} from '@/dashboard/lib/product-image-upload'
import { parsePriceInput, priceToInput } from '@/dashboard/lib/formatPrice'
import {
  listInventoryItemsPage,
  type InventoryPickerItem,
} from '@/dashboard/data/catalogSource'
import { dashboardFetch } from '@/dashboard/lib/dashboard-fetch'
import {
  InventoryPickerSkeleton,
  StockInitialSkeleton,
} from '@/dashboard/components/ProductFormSheetSkeleton'
import { cn } from '@/lib/utils'

type WarehouseOption = {
  id: string
  name: string
  isDefault: boolean
}

const fieldSelectClass =
  'h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm'

function FormSection({
  title,
  children,
  className,
}: {
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('space-y-3 rounded-xl border border-border/80 bg-muted/15 p-4', className)}>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

function FieldLabel({
  children,
  htmlFor,
  className,
}: {
  children: ReactNode
  htmlFor?: string
  className?: string
}) {
  return (
    <span className={cn('text-sm font-medium text-foreground', className)} {...(htmlFor ? { id: `${htmlFor}-label` } : {})}>
      {children}
    </span>
  )
}

export type ProductCreationMode = 'native' | 'link'

export type ProductFormValues = {
  creationMode: ProductCreationMode
  title: string
  price: number
  compareAtPrice?: number
  inventoryItemId?: string
  designation?: string
  sku?: string
  images: string[]
  inStock?: boolean
  stockQty?: number
  warehouseId?: string
  openingStockByWarehouse?: Array<{ warehouseId: string; qty: number }>
  collectionIds: string[]
  status: Product['status']
}

type ProductFormSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  collections: Collection[]
  websiteId?: string
  initial?: Product | null
  onSubmit: (values: ProductFormValues) => Promise<void>
}

export function ProductFormSheet({
  open,
  onOpenChange,
  collections,
  websiteId,
  initial,
  onSubmit,
}: ProductFormSheetProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState('')
  const [priceInput, setPriceInput] = useState('')
  const [compareInput, setCompareInput] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [stockQty, setStockQty] = useState('')
  const [status, setStatus] = useState<Product['status']>('active')
  const [creationMode, setCreationMode] = useState<ProductCreationMode>('native')
  const [designation, setDesignation] = useState('')
  const [sku, setSku] = useState('')
  const [inventoryItemId, setInventoryItemId] = useState('')
  const [inventoryItems, setInventoryItems] = useState<InventoryPickerItem[]>([])
  const [inventoryLoading, setInventoryLoading] = useState(false)
  const [inventoryQuery, setInventoryQuery] = useState('')
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([])
  const [warehousesLoading, setWarehousesLoading] = useState(false)
  const [warehouseId, setWarehouseId] = useState('')
  const [splitStock, setSplitStock] = useState(false)
  const [stockByWarehouse, setStockByWarehouse] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [pickerRootId, setPickerRootId] = useState('')
  const [pickerSubId, setPickerSubId] = useState('')
  const [pickerGammeId, setPickerGammeId] = useState('')

  useEffect(() => {
    if (!open) return
    if (initial) {
      setTitle(initial.title)
      setPriceInput(priceToInput(initial.price))
      setCompareInput(initial.compareAtPrice ? priceToInput(initial.compareAtPrice) : '')
      setInventoryItemId('')
      setImages([...initial.images])
      setStockQty('')
      setStatus(initial.status)
    } else {
      setTitle('')
      setPriceInput('')
      setCompareInput('')
      setImages([])
      setStockQty('')
      setStatus('active')
      setInventoryItemId('')
      setCreationMode('native')
      setDesignation('')
      setSku('')
      setWarehouseId('')
      setSplitStock(false)
      setStockByWarehouse({})
      setAdvancedOpen(false)
    }
    setInventoryItems([])
    setInventoryQuery('')
    setWarehouses([])
    setAdvancedOpen(false)
    const assigned = initial?.collectionIds?.[0] ?? ''
    if (assigned && collections.length > 0) {
      const path = resolveCategoryPickerPath(collections, assigned)
      setPickerRootId(path.rootId)
      setPickerSubId(path.subId)
      setPickerGammeId(path.gammeId)
    } else {
      setPickerRootId('')
      setPickerSubId('')
      setPickerGammeId('')
    }
    setError(null)
  }, [open, initial, collections])

  useEffect(() => {
    if (!open || initial || creationMode !== 'native') return
    let cancelled = false
    setWarehousesLoading(true)
    void dashboardFetch<WarehouseOption[]>('/inventory/warehouses')
      .then((rows) => {
        if (cancelled) return
        setWarehouses(rows)
        const def = rows.find((w) => w.isDefault) ?? rows[0]
        if (def) {
          setWarehouseId(def.id)
          setStockByWarehouse(
            Object.fromEntries(rows.map((w) => [w.id, w.id === def.id ? stockQty : ''])),
          )
        }
      })
      .catch(() => {
        if (!cancelled) setWarehouses([])
      })
      .finally(() => {
        if (!cancelled) setWarehousesLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, initial, creationMode])

  useEffect(() => {
    if (!open || initial || creationMode !== 'link') return
    let cancelled = false
    setInventoryLoading(true)
    void listInventoryItemsPage({
      websiteId: websiteId || undefined,
      q: inventoryQuery.trim() || undefined,
      limit: 50,
    })
      .then((page) => {
        if (!cancelled) setInventoryItems(page.data)
      })
      .catch(() => {
        if (!cancelled) setInventoryItems([])
      })
      .finally(() => {
        if (!cancelled) setInventoryLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [open, initial, inventoryQuery, creationMode, websiteId])

  const categoryTree = useMemo(() => buildCollectionTree(collections), [collections])

  const pickerSubNodes = useMemo(() => {
    if (!pickerRootId) return []
    return categoryTree.find((n) => n.col.id === pickerRootId)?.children ?? []
  }, [categoryTree, pickerRootId])

  const pickerGammeNodes = useMemo(() => {
    if (!pickerSubId) return []
    return pickerSubNodes.find((n) => n.col.id === pickerSubId)?.children ?? []
  }, [pickerSubNodes, pickerSubId])

  const selectedCategoryId = pickerGammeId || pickerSubId || pickerRootId

  const handleImageFiles = async (files: FileList | null) => {
    if (!files?.length) return
    setUploading(true)
    setError(null)
    try {
      const urls = await uploadProductImageFiles(files)
      setImages((prev) => [...prev, ...urls])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import image impossible.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const removeImage = (index: number) => {
    setImages((prev) => prev.filter((_, i) => i !== index))
  }

  const selectInventoryItem = (item: InventoryPickerItem) => {
    if (item.alreadyListed) return
    setInventoryItemId(item.id)
    setTitle(item.designation.trim())
    if (item.suggestedSalePrice != null && item.suggestedSalePrice > 0) {
      setPriceInput(priceToInput(item.suggestedSalePrice))
    }
  }

  const handleSave = async () => {
    const price = parsePriceInput(priceInput)
    if (!title.trim()) {
      setError('Le titre est requis.')
      return
    }
    if (!initial && creationMode === 'link' && !inventoryItemId) {
      setError('Sélectionnez un article inventaire.')
      return
    }
    let openingQty: number | undefined
    if (!initial && creationMode === 'native') {
      const rawQty = stockQty.trim()
      openingQty = rawQty === '' ? 0 : Number(rawQty)
      if (!Number.isInteger(openingQty) || openingQty < 0) {
        setError('La quantité initiale doit être un entier positif ou zéro.')
        return
      }
      if (warehouses.length > 1) {
        if (splitStock) {
          const rows = warehouses
            .map((w) => ({
              warehouseId: w.id,
              qty: Number(stockByWarehouse[w.id]?.trim() || '0'),
            }))
            .filter((r) => r.qty > 0)
          if (rows.some((r) => !Number.isInteger(r.qty) || r.qty < 0)) {
            setError('Les quantités par entrepôt doivent être des entiers positifs.')
            return
          }
        } else if (!warehouseId.trim()) {
          setError('Sélectionnez un entrepôt pour le stock initial.')
          return
        }
      }
    }
    if (price == null) {
      setError('Prix invalide — décimal TND positif (ex. 39,000 DT).')
      return
    }
    const compareAtPrice = compareInput.trim()
      ? parsePriceInput(compareInput) ?? undefined
      : undefined
    if (compareInput.trim() && compareAtPrice == null) {
      setError('Prix barré invalide.')
      return
    }

    let openingStockByWarehouse: Array<{ warehouseId: string; qty: number }> | undefined
    let resolvedOpeningQty = openingQty ?? (stockQty.trim() ? Number(stockQty) : undefined)
    let resolvedWarehouseId: string | undefined

    if (!initial && creationMode === 'native' && warehouses.length > 1) {
      if (splitStock) {
        openingStockByWarehouse = warehouses
          .map((w) => ({
            warehouseId: w.id,
            qty: Number(stockByWarehouse[w.id]?.trim() || '0'),
          }))
          .filter((r) => r.qty > 0)
        resolvedOpeningQty = openingStockByWarehouse.reduce((sum, r) => sum + r.qty, 0)
      } else {
        resolvedWarehouseId = warehouseId.trim() || undefined
      }
    }

    setSaving(true)
    setError(null)
    try {
      await onSubmit({
        creationMode: initial ? 'link' : creationMode,
        title: title.trim(),
        price,
        compareAtPrice,
        inventoryItemId:
          initial || creationMode === 'link' ? inventoryItemId || undefined : undefined,
        designation:
          !initial && creationMode === 'native'
            ? designation.trim() || title.trim()
            : undefined,
        sku: !initial && creationMode === 'native' && sku.trim() ? sku.trim() : undefined,
        images,
        inStock:
          !initial && creationMode === 'native'
            ? (resolvedOpeningQty ?? 0) > 0
            : undefined,
        stockQty:
          !initial && creationMode === 'native' ? resolvedOpeningQty : undefined,
        warehouseId: resolvedWarehouseId,
        openingStockByWarehouse,
        collectionIds: selectedCategoryId ? [selectedCategoryId] : [],
        status,
      })
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur lors de l’enregistrement.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full max-h-svh w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
      >
        <SheetHeader className="shrink-0 space-y-1 border-b px-5 py-4 text-left">
          <SheetTitle>{initial ? 'Modifier le produit' : 'Nouveau produit'}</SheetTitle>
          <SheetDescription>
            {initial
              ? 'Mettez à jour la fiche vitrine et sa visibilité.'
              : 'Créez une fiche vitrine liée à l\u2019inventaire ERP.'}
          </SheetDescription>
        </SheetHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {!initial ? (
            <FormSection title="Source inventaire">
              <div className="grid grid-cols-2 gap-1 rounded-lg border bg-muted/40 p-1">
                <button
                  type="button"
                  onClick={() => setCreationMode('native')}
                  className={cn(
                    'rounded-md px-2 py-2 text-xs font-medium transition-colors',
                    creationMode === 'native'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  Nouveau produit
                </button>
                <button
                  type="button"
                  onClick={() => setCreationMode('link')}
                  className={cn(
                    'rounded-md px-2 py-2 text-xs font-medium transition-colors',
                    creationMode === 'link'
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  Lier l&apos;inventaire
                </button>
              </div>

              {creationMode === 'link' ? (
                <div className="space-y-2">
                  <Input
                    placeholder="Rechercher par désignation ou SKU…"
                    value={inventoryQuery}
                    onChange={(e) => setInventoryQuery(e.target.value)}
                  />
                  {inventoryLoading && inventoryItems.length === 0 ? (
                    <InventoryPickerSkeleton />
                  ) : (
                    <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border bg-background p-1.5">
                      {inventoryItems.length === 0 ? (
                        <p className="px-2 py-3 text-xs text-muted-foreground">
                          {inventoryQuery.trim()
                            ? `Aucun article ne correspond à « ${inventoryQuery.trim()} ».`
                            : 'Aucun article inventaire pour cette organisation.'}
                        </p>
                      ) : (
                        inventoryItems.map((item) => (
                          <label
                            key={item.id}
                            className={cn(
                              'flex cursor-pointer items-start gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors',
                              item.alreadyListed && 'cursor-not-allowed opacity-50',
                              inventoryItemId === item.id
                                ? 'bg-[var(--brand-orange)]/10 ring-1 ring-[var(--brand-orange)]/30'
                                : 'hover:bg-muted/60',
                            )}
                          >
                            <input
                              type="radio"
                              name="inventoryItem"
                              disabled={item.alreadyListed}
                              checked={inventoryItemId === item.id}
                              onChange={() => selectInventoryItem(item)}
                              className="mt-0.5 size-4 accent-[var(--brand-orange)]"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="font-medium">{item.designation}</span>
                              {item.sku ? (
                                <span className="text-muted-foreground"> — {item.sku}</span>
                              ) : null}
                              <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                <span>
                                  {item.inStock ? `${item.stockQty} en stock` : 'Rupture'}
                                  {item.alreadyListed ? ' · déjà listé' : ''}
                                </span>
                                {(item.externalChannelLabels ?? []).map((label) => (
                                  <span
                                    key={label}
                                    className="rounded-full border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium"
                                  >
                                    Aussi sur {label}
                                  </span>
                                ))}
                              </span>
                            </span>
                          </label>
                        ))
                      )}
                    </div>
                  )}
                </div>
              ) : null}
            </FormSection>
          ) : null}

          <FormSection title="Informations">
            <label className="block space-y-1.5">
              <FieldLabel>Titre</FieldLabel>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nom affiché sur la vitrine"
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <FieldLabel>Prix (DT)</FieldLabel>
                <Input
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  placeholder="24,500"
                  inputMode="decimal"
                />
              </label>
              <label className="block space-y-1.5">
                <FieldLabel>Prix barré</FieldLabel>
                <Input
                  value={compareInput}
                  onChange={(e) => setCompareInput(e.target.value)}
                  placeholder="Optionnel"
                  inputMode="decimal"
                />
              </label>
            </div>
          </FormSection>

          {!initial && creationMode === 'native' ? (
            <FormSection title="Stock initial">
              {warehousesLoading && warehouses.length === 0 ? (
                <StockInitialSkeleton />
              ) : (
                <>
                  {!(warehouses.length > 1 && splitStock) ? (
                    <label className="block space-y-1.5">
                      <FieldLabel>Quantité</FieldLabel>
                      <Input
                        className="max-w-[8rem]"
                        type="number"
                        min={0}
                        value={stockQty}
                        onChange={(e) => setStockQty(e.target.value)}
                        placeholder="0"
                      />
                    </label>
                  ) : null}
                  {warehouses.length > 1 ? (
                    <div className="space-y-3 rounded-lg border border-dashed bg-background/60 p-3">
                      <label className="flex items-center gap-2.5 text-sm">
                        <input
                          type="checkbox"
                          checked={splitStock}
                          onChange={(e) => setSplitStock(e.target.checked)}
                          className="size-4 rounded border accent-[var(--brand-orange)]"
                        />
                        <span>Répartir sur plusieurs entrepôts</span>
                      </label>
                      {splitStock ? (
                        <div className="space-y-2">
                          {warehouses.map((w) => (
                            <label
                              key={w.id}
                              className="flex items-center justify-between gap-3 text-sm"
                            >
                              <span className="text-muted-foreground">
                                {w.name}
                                {w.isDefault ? ' · défaut' : ''}
                              </span>
                              <Input
                                className="w-24"
                                type="number"
                                min={0}
                                value={stockByWarehouse[w.id] ?? ''}
                                onChange={(e) =>
                                  setStockByWarehouse((prev) => ({
                                    ...prev,
                                    [w.id]: e.target.value,
                                  }))
                                }
                              />
                            </label>
                          ))}
                        </div>
                      ) : (
                        <label className="block space-y-1.5">
                          <FieldLabel>Entrepôt</FieldLabel>
                          <select
                            className={fieldSelectClass}
                            value={warehouseId}
                            onChange={(e) => setWarehouseId(e.target.value)}
                          >
                            {warehouses.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                                {w.isDefault ? ' (défaut)' : ''}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  ) : null}
                </>
              )}
            </FormSection>
          ) : null}

          {!initial && creationMode === 'link' && inventoryItemId ? (
            <p className="rounded-lg border border-dashed bg-muted/25 px-3 py-2.5 text-xs text-muted-foreground">
              {(() => {
                const item = inventoryItems.find((i) => i.id === inventoryItemId)
                if (!item) return 'Stock lu depuis le pool inventaire partagé.'
                return item.inStock
                  ? `Stock pool : ${item.stockQty} unité${item.stockQty !== 1 ? 's' : ''} — lecture seule.`
                  : 'Stock pool : rupture — lecture seule.'
              })()}
            </p>
          ) : null}

          <FormSection title="Médias">
            <input
              ref={fileInputRef}
              type="file"
              accept={PRODUCT_IMAGE_ACCEPT}
              multiple
              className="sr-only"
              disabled={uploading || saving}
              onChange={(e) => void handleImageFiles(e.target.files)}
            />
            <button
              type="button"
              disabled={uploading || saving}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                'flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors',
                'border-border/80 bg-background hover:border-[var(--brand-orange)]/40 hover:bg-muted/30',
                (uploading || saving) && 'pointer-events-none opacity-60',
              )}
            >
              {uploading ? (
                <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
              ) : (
                <ImagePlus className="size-6 text-muted-foreground" aria-hidden />
              )}
              <span className="text-sm font-medium">
                {uploading ? 'Import en cours…' : 'Glisser ou cliquer pour ajouter'}
              </span>
              <span className="text-xs text-muted-foreground">WebP recommandé</span>
            </button>

            {images.length > 0 ? (
              <ul className="grid grid-cols-3 gap-2">
                {images.map((src, i) => (
                  <li
                    key={`${src.slice(0, 32)}-${i}`}
                    className="group relative aspect-square overflow-hidden rounded-lg border bg-muted"
                  >
                    <StorefrontProductImage src={src} alt="" className="size-full object-cover" />
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon"
                      className="absolute right-1 top-1 size-7 opacity-0 shadow-sm transition-opacity group-hover:opacity-100"
                      onClick={() => removeImage(i)}
                      aria-label="Supprimer l'image"
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </FormSection>

          <FormSection title="Publication">
            <div className="space-y-2">
              <FieldLabel>Statut</FieldLabel>
              <div
                className="grid grid-cols-2 gap-1 rounded-lg border bg-muted/40 p-1"
                role="group"
                aria-label="Statut de publication"
              >
                <button
                  type="button"
                  onClick={() => setStatus('active')}
                  aria-pressed={status === 'active'}
                  className={cn(
                    'flex flex-col items-start gap-0.5 rounded-md px-3 py-2.5 text-left transition-all',
                    status === 'active'
                      ? 'bg-background text-foreground shadow-sm ring-1 ring-[var(--brand-orange)]/35'
                      : 'text-muted-foreground hover:bg-background/60 hover:text-foreground',
                  )}
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold">
                    <Eye className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                    Actif
                  </span>
                  <span className="text-[10px] leading-snug text-muted-foreground">
                    Visible sur la vitrine
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatus('draft')}
                  aria-pressed={status === 'draft'}
                  className={cn(
                    'flex flex-col items-start gap-0.5 rounded-md px-3 py-2.5 text-left transition-all',
                    status === 'draft'
                      ? 'bg-background text-foreground shadow-sm ring-1 ring-border'
                      : 'text-muted-foreground hover:bg-background/60 hover:text-foreground',
                  )}
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold">
                    <EyeOff className="size-3.5 shrink-0" aria-hidden />
                    Brouillon
                  </span>
                  <span className="text-[10px] leading-snug text-muted-foreground">
                    Masqué des visiteurs
                  </span>
                </button>
              </div>
            </div>

            {collections.length > 0 ? (
              <div className="space-y-2.5 rounded-lg border border-dashed bg-background/50 p-3">
                <FieldLabel>Catégorie vitrine</FieldLabel>
                <label className="block space-y-1">
                  <span className="text-xs text-muted-foreground">Catégorie</span>
                  <select
                    className={fieldSelectClass}
                    value={pickerRootId}
                    onChange={(e) => {
                      setPickerRootId(e.target.value)
                      setPickerSubId('')
                      setPickerGammeId('')
                    }}
                  >
                    <option value="">Aucune</option>
                    {categoryTree.map((node) => (
                      <option key={node.col.id} value={node.col.id}>
                        {node.col.title}
                      </option>
                    ))}
                  </select>
                </label>
                {pickerRootId && pickerSubNodes.length > 0 ? (
                  <label className="block space-y-1">
                    <span className="text-xs text-muted-foreground">Sous-catégorie</span>
                    <select
                      className={fieldSelectClass}
                      value={pickerSubId}
                      onChange={(e) => {
                        setPickerSubId(e.target.value)
                        setPickerGammeId('')
                      }}
                    >
                      <option value="">— niveau catégorie —</option>
                      {pickerSubNodes.map((node) => (
                        <option key={node.col.id} value={node.col.id}>
                          {node.col.title}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {pickerSubId && pickerGammeNodes.length > 0 ? (
                  <label className="block space-y-1">
                    <span className="text-xs text-muted-foreground">Gamme</span>
                    <select
                      className={fieldSelectClass}
                      value={pickerGammeId}
                      onChange={(e) => setPickerGammeId(e.target.value)}
                    >
                      <option value="">— niveau sous-catégorie —</option>
                      {pickerGammeNodes.map((node) => (
                        <option key={node.col.id} value={node.col.id}>
                          {node.col.title}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
            ) : null}
          </FormSection>

          {!initial && creationMode === 'native' ? (
            <div className="overflow-hidden rounded-xl border border-border/80">
              <button
                type="button"
                onClick={() => setAdvancedOpen((v) => !v)}
                className="flex w-full items-center gap-2 bg-muted/15 px-4 py-3 text-left text-sm font-semibold hover:bg-muted/30"
                aria-expanded={advancedOpen}
              >
                {advancedOpen ? (
                  <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                ) : (
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                )}
                Options avancées
              </button>
              {advancedOpen ? (
                <div className="space-y-3 border-t bg-background/50 px-4 py-4">
                  <label className="block space-y-1.5">
                    <FieldLabel>Désignation inventaire</FieldLabel>
                    <Input
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      placeholder="Par défaut : le titre"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <FieldLabel>SKU</FieldLabel>
                    <Input
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                      placeholder="Généré automatiquement"
                    />
                  </label>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {error ? (
          <p className="shrink-0 border-t bg-destructive/5 px-5 py-2.5 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <SheetFooter className="mt-0 shrink-0 flex-row gap-2 border-t bg-background px-5 py-4">
          <Button
            type="button"
            variant="outline"
            className="flex-1"
            disabled={saving || uploading}
            onClick={() => onOpenChange(false)}
          >
            Annuler
          </Button>
          <Button
            type="button"
            className="flex-1 bg-[var(--brand-orange)] text-white hover:bg-[var(--brand-orange)]/90"
            disabled={saving || uploading}
            onClick={() => void handleSave()}
          >
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {initial ? 'Enregistrer' : 'Créer le produit'}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
