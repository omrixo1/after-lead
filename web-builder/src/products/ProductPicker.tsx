import { useEffect, useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DEFAULT_PRODUCT_QUERY } from '@/products/defaults'
import {
  getCollections,
  getProductsByCollection,
  searchProducts,
} from '@/products/productSource'
import type { Collection, Product, ProductQuery } from '@/products/types'

type ProductPickerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: ProductQuery
  onChange: (value: ProductQuery) => void
}

type CollectionRow = { collection: Collection; depth: number }

function buildCollectionRows(collections: Collection[]): CollectionRow[] {
  const byId = new Map(collections.map((c) => [c.id, c]))
  const childrenOf = new Map<string, Collection[]>()
  const roots: Collection[] = []

  for (const col of collections) {
    if (col.parentId && byId.has(col.parentId)) {
      const list = childrenOf.get(col.parentId) ?? []
      list.push(col)
      childrenOf.set(col.parentId, list)
    } else if (!col.parentId) {
      roots.push(col)
    } else {
      roots.push(col)
    }
  }

  const rows: CollectionRow[] = []
  const walk = (col: Collection, depth: number) => {
    rows.push({ collection: col, depth })
    for (const child of (childrenOf.get(col.id) ?? []).sort((a, b) =>
      a.title.localeCompare(b.title, 'fr'),
    )) {
      walk(child, depth + 1)
    }
  }
  for (const root of roots.sort((a, b) => a.title.localeCompare(b.title, 'fr'))) {
    walk(root, 0)
  }
  return rows
}

function hasDescendantCollections(collections: Collection[], collectionId: string): boolean {
  const walk = (parentId: string): boolean => {
    const children = collections.filter((c) => c.parentId === parentId)
    if (children.length > 0) return true
    return children.some((c) => walk(c.id))
  }
  return walk(collectionId)
}

export function ProductPicker({ open, onOpenChange, value, onChange }: ProductPickerProps) {
  const [draft, setDraft] = useState<ProductQuery>(value)
  const [collections, setCollections] = useState<Collection[]>([])
  const [preview, setPreview] = useState<Product[]>([])
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<Product[]>([])

  const collectionRows = useMemo(() => buildCollectionRows(collections), [collections])

  const selectedCollection = draft.collectionId
    ? collections.find((c) => c.id === draft.collectionId)
    : undefined

  const canIncludeSubcollections = Boolean(
    selectedCollection && hasDescendantCollections(collections, selectedCollection.id),
  )

  useEffect(() => {
    if (open) setDraft(value)
  }, [open, value])

  useEffect(() => {
    if (!open) return
    void getCollections().then(setCollections)
  }, [open])

  useEffect(() => {
    if (!open || draft.source !== 'collection' || !draft.collectionId) {
      setPreview([])
      return
    }
    void getProductsByCollection(
      draft.collectionId,
      draft.limit,
      draft.includeSubcollections === true,
    ).then(setPreview)
  }, [
    open,
    draft.source,
    draft.collectionId,
    draft.limit,
    draft.includeSubcollections,
  ])

  useEffect(() => {
    if (!open || draft.source !== 'manual') return
    const timer = setTimeout(() => {
      void searchProducts(searchQuery).then(setSearchResults)
    }, 200)
    return () => clearTimeout(timer)
  }, [open, draft.source, searchQuery])

  const selectedIds = new Set(draft.productIds ?? [])

  const toggleProduct = (id: string) => {
    const current = draft.productIds ?? []
    const next = current.includes(id)
      ? current.filter((x) => x !== id)
      : [...current, id]
    setDraft({ ...draft, productIds: next })
  }

  const apply = () => {
    onChange(draft)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-hidden">
        <DialogHeader>
          <DialogTitle>Produits à afficher</DialogTitle>
          <DialogDescription>
            Choisissez une catégorie ou des produits à afficher.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={draft.source}
          onValueChange={(v) =>
            setDraft({
              ...draft,
              source: v as ProductQuery['source'],
              collectionId:
                v === 'collection'
                  ? draft.collectionId ?? DEFAULT_PRODUCT_QUERY.collectionId
                  : undefined,
              productIds: v === 'manual' ? draft.productIds ?? [] : undefined,
            })
          }
        >
          <TabsList className="w-full">
            <TabsTrigger value="collection" className="flex-1">
              Collection
            </TabsTrigger>
            <TabsTrigger value="manual" className="flex-1">
              Manuel
            </TabsTrigger>
          </TabsList>

          <TabsContent value="collection" className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Catégorie</Label>
              <ScrollArea className="h-40 rounded-lg border">
                <div className="space-y-0.5 p-2">
                  {collectionRows.map(({ collection: col, depth }) => (
                    <label
                      key={col.id}
                      className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 hover:bg-muted"
                      style={{ paddingLeft: `${8 + depth * 16}px` }}
                    >
                      <input
                        type="radio"
                        name="collection"
                        checked={draft.collectionId === col.id}
                        onChange={() =>
                          setDraft({
                            ...draft,
                            collectionId: col.id,
                            source: 'collection',
                            includeSubcollections: hasDescendantCollections(collections, col.id)
                              ? draft.includeSubcollections
                              : false,
                          })
                        }
                        className="accent-primary"
                      />
                      <span className="text-sm">
                        {depth > 0 ? '↳ ' : ''}
                        {col.title}
                      </span>
                      <span className="ml-auto text-xs text-muted-foreground">
                        {col.productIds.length} prod.
                      </span>
                    </label>
                  ))}
                </div>
              </ScrollArea>
            </div>

            {canIncludeSubcollections ? (
              <div className="flex items-center justify-between gap-3 rounded-md border px-3 py-2">
                <div className="space-y-0.5">
                  <Label className="text-xs">Inclure les sous-catégories</Label>
                  <p className="text-[11px] text-muted-foreground">
                    Par défaut : produits assignés directement à cette catégorie.
                  </p>
                </div>
                <Switch
                  checked={draft.includeSubcollections === true}
                  onCheckedChange={(checked) =>
                    setDraft({ ...draft, includeSubcollections: checked })
                  }
                />
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label className="text-xs">Limite — {draft.limit}</Label>
              <input
                type="range"
                min={1}
                max={12}
                value={draft.limit}
                onChange={(e) =>
                  setDraft({ ...draft, limit: Number(e.target.value) })
                }
                className="w-full accent-primary"
              />
            </div>

            {preview.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                Aperçu : {preview.map((p) => p.title).join(', ')}
              </p>
            ) : null}
          </TabsContent>

          <TabsContent value="manual" className="space-y-3">
            <Input
              placeholder="Rechercher un produit…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <ScrollArea className="h-48 rounded-lg border">
              <div className="space-y-0.5 p-2">
                {searchResults.map((product) => (
                  <label
                    key={product.id}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-2 hover:bg-muted"
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.has(product.id)}
                      onChange={() => toggleProduct(product.id)}
                      className="accent-primary"
                    />
                    <span className="truncate text-sm">{product.title}</span>
                  </label>
                ))}
              </div>
            </ScrollArea>
            <p className="text-xs text-muted-foreground">
              {selectedIds.size} produit{selectedIds.size > 1 ? 's' : ''} sélectionné
              {selectedIds.size > 1 ? 's' : ''}
            </p>
            <div className="space-y-1.5">
              <Label className="text-xs">Limite — {draft.limit}</Label>
              <input
                type="range"
                min={1}
                max={12}
                value={draft.limit}
                onChange={(e) =>
                  setDraft({ ...draft, limit: Number(e.target.value) })
                }
                className="w-full accent-primary"
              />
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button onClick={apply}>Appliquer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
