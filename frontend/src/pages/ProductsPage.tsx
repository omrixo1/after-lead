import { ChevronDown, Download, Eye, FileSpreadsheet, FileText, Loader2, Package2, Printer, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/auth/auth-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { StoreConnectionCallout } from '@/components/ui/store-connection-callout'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton, SkeletonText } from '@/components/ui/Skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ApiError } from '@/lib/api'
import { getActiveShopifyShopDomain, setActiveShopifyShopDomain } from '@/lib/active-shopify-shop'
import {
  listShopifyProductsCatalog,
  listShopifyStores,
  type ShopifyCatalogProduct,
  type ShopifyStore,
} from '@/lib/shopify-api'
import { getShopifyStoresSessionCache, setShopifyStoresSessionCache } from '@/lib/shopify-stores-session-cache'
import { academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

type ProductColumnId = 'index' | 'title' | 'source' | 'handle' | 'shopifyId' | 'price' | 'status' | 'details'

type ExportRow = Record<string, string | number>

const PRODUCTS_TOOLBAR_MENU_CONTENT_CLASS =
  'max-h-[min(420px,calc(100vh-8rem))] overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 shadow-xl backdrop-blur-sm dark:border-border dark:bg-card/95'

function toCsvCell(v: string | number): string {
  const s = String(v ?? '')
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

function downloadTextFile(filename: string, mime: string, content: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function exportRowsCsv(rows: ExportRow[], filename: string) {
  if (rows.length === 0) return
  const headers = Object.keys(rows[0])
  const body = rows.map((r) => headers.map((h) => toCsvCell(r[h] ?? '')).join(',')).join('\n')
  downloadTextFile(filename, 'text/csv;charset=utf-8', `\uFEFF${headers.join(',')}\n${body}\n`)
}

async function exportRowsXlsx(rows: ExportRow[], filename: string) {
  if (rows.length === 0) return
  const XLSX = await import('xlsx')
  const ws = XLSX.utils.json_to_sheet(rows)
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Products')
  XLSX.writeFile(wb, filename)
}

async function exportRowsPdf(rows: ExportRow[], filename: string, title: string) {
  if (rows.length === 0) return
  const jsPDF = (await import('jspdf')).default
  const autoTable = (await import('jspdf-autotable')).default
  const headers = Object.keys(rows[0])
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  doc.setFontSize(12)
  doc.text(title, 40, 36)
  autoTable(doc, {
    startY: 48,
    head: [headers],
    body: rows.map((r) => headers.map((h) => String(r[h] ?? ''))),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [58, 82, 38] },
  })
  doc.save(filename)
}

function shopTriggerClass(disabled: boolean): string {
  return cn(
    'inline-flex h-9 min-w-[162px] max-w-[252px] items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-[#E5E7EB] bg-white text-[#1F2937] hover:border-[#1F2937]/25 hover:shadow-sm',
    'focus-visible:border-[#1F2937]/35 focus-visible:ring-2 focus-visible:ring-[#1F2937]/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    disabled && 'pointer-events-none opacity-50',
  )
}

function shopDisplayLabel(domain: string | null, list: ShopifyStore[]): string {
  if (!domain) return 'Choisir une boutique...'
  const row = list.find((s) => s.shopDomain === domain)
  if (!row) return 'Choisir une boutique...'
  return row.storeName?.trim() || row.shopDomain.split('.')[0]
}

function formatTnd(unitPrice: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'TND',
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(unitPrice)
}

export function ProductsPage() {
  const { token } = useAuth()
  const [stores, setStores] = useState<ShopifyStore[]>([])
  const [shopDomain, setShopDomain] = useState<string | null>(getActiveShopifyShopDomain())
  const [products, setProducts] = useState<ShopifyCatalogProduct[]>([])
  const [search, setSearch] = useState('')
  const [loadingStores, setLoadingStores] = useState(true)
  const [loadingProducts, setLoadingProducts] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [detailsProduct, setDetailsProduct] = useState<ShopifyCatalogProduct | null>(null)
  const [visibleColumns, setVisibleColumns] = useState<ProductColumnId[]>([
    'index',
    'title',
    'source',
    'handle',
    'shopifyId',
    'price',
    'status',
    'details',
  ])

  const loadStores = useCallback(
    async (force = false) => {
      if (!token) return
      if (!force) {
        const hit = getShopifyStoresSessionCache()
        if (hit) {
          setStores(hit)
          setShopDomain((prev) => {
            if (prev && hit.some((s) => s.shopDomain === prev)) return prev
            return hit.length === 1 ? hit[0].shopDomain : null
          })
          setLoadingStores(false)
          return
        }
      }
      setLoadingStores(true)
      try {
        const rows = await listShopifyStores(token)
        setShopifyStoresSessionCache(rows)
        setStores(rows)
        setShopDomain((prev) => {
          if (prev && rows.some((s) => s.shopDomain === prev)) return prev
          return rows.length === 1 ? rows[0].shopDomain : null
        })
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Chargement des boutiques impossible.')
        setStores([])
      } finally {
        setLoadingStores(false)
      }
    },
    [token],
  )

  const loadProducts = useCallback(
    async (force = false) => {
      if (!token || !shopDomain) return
      setLoadingProducts(true)
      if (force) setError(null)
      try {
        const rows = await listShopifyProductsCatalog(token, shopDomain)
        setProducts(rows)
      } catch (e) {
        setProducts([])
        setError(e instanceof ApiError ? e.message : 'Chargement des produits impossible.')
      } finally {
        setLoadingProducts(false)
      }
    },
    [token, shopDomain],
  )

  useEffect(() => {
    void loadStores()
  }, [loadStores])

  useEffect(() => {
    if (!shopDomain) return
    setActiveShopifyShopDomain(shopDomain)
    void loadProducts()
  }, [shopDomain, loadProducts])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return products
    return products.filter((p) => p.title.toLowerCase().includes(q) || String(p.id).includes(q))
  }, [products, search])

  const isStoreConnectionError =
    !!error &&
    (error.includes('n’est pas disponible pour cet espace') ||
      error.includes("n'est pas disponible pour cet espace") ||
      error.includes('n’est pas encore connectée à l’ERP') ||
      error.includes("n'est pas encore connectée à l'ERP"))

  function productHandle(title: string): string {
    return title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  }

  const exportRows = useMemo<ExportRow[]>(
    () =>
      filtered.map((product, index) => ({
        '#': index + 1,
        Produit: product.title,
        Source: 'Shopify',
        Handle: productHandle(product.title) || '-',
        'ID Shopify': product.id,
        'Prix unitaire': formatTnd(product.unitPrice),
        Statut: 'Actif',
      })),
    [filtered],
  )

  function hasCol(col: ProductColumnId): boolean {
    return visibleColumns.includes(col)
  }

  function toggleColumn(col: ProductColumnId) {
    setVisibleColumns((current) => {
      if (current.includes(col)) {
        const next = current.filter((c) => c !== col)
        return next.length === 0 ? current : next
      }
      return [...current, col]
    })
  }

  const columnsConfig: Array<{ id: ProductColumnId; label: string; canHide?: boolean }> = [
    { id: 'index', label: '#', canHide: true },
    { id: 'title', label: 'Produit' },
    { id: 'source', label: 'Source', canHide: true },
    { id: 'handle', label: 'Handle', canHide: true },
    { id: 'shopifyId', label: 'ID Shopify', canHide: true },
    { id: 'price', label: 'Prix unitaire' },
    { id: 'status', label: 'Statut', canHide: true },
    { id: 'details', label: 'Details', canHide: true },
  ]

  return (
    <div className="space-y-6">
      {loadingStores ? (
        <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
          <CardContent className="space-y-3 pt-2">
            <Skeleton className="h-10 w-64 rounded-lg" />
            <SkeletonText lines={6} />
          </CardContent>
        </Card>
      ) : stores.length === 0 ? (
        <StoreConnectionCallout />
      ) : (
      <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
        <CardHeader className="flex flex-col gap-2 border-b border-[#E5E7EB] pb-2 sm:flex-row sm:items-center sm:justify-between dark:border-border">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Package2 className="size-4 text-[#1F2937]" />
              <h2 className="text-base font-semibold text-[#1F2937] dark:text-foreground">Products</h2>
            </div>
            <p className="text-sm text-muted-foreground">
              Tous les produits actifs de votre boutique Shopify.
            </p>
          </div>
          {stores.length > 0 ? (
            <div
              className="grid gap-2"
              role="toolbar"
              aria-label="Produits Shopify — boutique, filtres et actions"
            >
              <div className="flex w-full min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-1.5 dark:border-border dark:bg-muted/20">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className={shopTriggerClass(loadingStores || stores.length === 0)}>
                      <span className="truncate">{shopDisplayLabel(shopDomain, stores)}</span>
                      <ChevronDown className="size-4 shrink-0 opacity-70" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className={cn('w-[220px]', PRODUCTS_TOOLBAR_MENU_CONTENT_CLASS)}>
                    <DropdownMenuRadioGroup
                      value={shopDomain ?? ''}
                      onValueChange={(value) => {
                        setShopDomain(value || null)
                      }}
                    >
                      {stores.map((s) => (
                        <DropdownMenuRadioItem key={s.id} value={s.shopDomain}>
                          {s.storeName?.trim() || s.shopDomain.split('.')[0]}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
                <div className="ml-auto flex flex-wrap items-center gap-2 sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void loadProducts(true)}
                    disabled={!shopDomain || loadingProducts}
                    className="h-9"
                  >
                    {loadingProducts ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <RefreshCw className="size-4" />
                    )}
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="outline" size="sm" className="h-9">
                        <ChevronDown className="size-4 opacity-70" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className={cn('w-[min(calc(100vw-2rem),260px)]', PRODUCTS_TOOLBAR_MENU_CONTENT_CLASS)}
                    >
                      {columnsConfig.map((column) => (
                        <DropdownMenuCheckboxItem
                          key={column.id}
                          checked={hasCol(column.id)}
                          disabled={column.canHide === false}
                          onCheckedChange={() => {
                            if (column.canHide === false) return
                            toggleColumn(column.id)
                          }}
                        >
                          {column.label}
                        </DropdownMenuCheckboxItem>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" size="sm" className={cn(academyPrimarySolidButtonClass, 'h-9')}>
                        <Download className="size-4" />
                        <ChevronDown className="size-4 opacity-70" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className={cn('w-[220px]', PRODUCTS_TOOLBAR_MENU_CONTENT_CLASS)}>
                      <DropdownMenuItem onSelect={() => exportRowsCsv(exportRows, 'products.csv')}>
                        <FileText className="size-4" />
                        CSV
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void exportRowsXlsx(exportRows, 'products.xlsx')}>
                        <FileSpreadsheet className="size-4" />
                        Excel
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void exportRowsPdf(exportRows, 'products.pdf', 'Produits Shopify')}>
                        <FileText className="size-4" />
                        PDF
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => window.print()}>
                        <Printer className="size-4" />
                        Imprimer
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </div>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4 pt-2">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par nom ou ID produit..."
                className="h-10 pl-9"
              />
            </div>
            <Badge variant="secondary" className="w-fit">
              {filtered.length} produit(s)
            </Badge>
          </div>

          {error && stores.length > 0 ? (
            isStoreConnectionError ? (
              <StoreConnectionCallout title="Boutique indisponible" description={error} className="mx-0" />
            ) : (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-200">
                {error}
              </div>
            )
          ) : null}

          {!shopDomain ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
              Aucune boutique sélectionnée. Choisissez une boutique pour afficher vos produits.
            </div>
          ) : loadingProducts ? (
            <SkeletonText lines={8} />
          ) : filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-sm text-muted-foreground">
              Aucun produit trouve pour cette recherche.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg ring-1 ring-slate-900/[0.06] dark:ring-border">
              <Table>
                <TableHeader>
                  <TableRow className="border-b border-slate-200/90 bg-slate-50/90 hover:bg-slate-50/90 dark:border-border dark:bg-muted/35 dark:hover:bg-muted/35">
                    {hasCol('index') ? <TableHead className="whitespace-nowrap">#</TableHead> : null}
                    {hasCol('title') ? <TableHead className="whitespace-nowrap">Produit</TableHead> : null}
                    {hasCol('source') ? <TableHead className="whitespace-nowrap">Source</TableHead> : null}
                    {hasCol('handle') ? <TableHead className="whitespace-nowrap">Handle</TableHead> : null}
                    {hasCol('shopifyId') ? <TableHead className="whitespace-nowrap">ID Shopify</TableHead> : null}
                    {hasCol('price') ? <TableHead className="whitespace-nowrap text-right">Prix unitaire</TableHead> : null}
                    {hasCol('status') ? <TableHead className="whitespace-nowrap text-center">Statut</TableHead> : null}
                    {hasCol('details') ? <TableHead className="whitespace-nowrap text-right">Details</TableHead> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((product, index) => (
                    <TableRow key={product.id}>
                      {hasCol('index') ? <TableCell className="text-muted-foreground">{index + 1}</TableCell> : null}
                      {hasCol('title') ? <TableCell className="font-medium">{product.title}</TableCell> : null}
                      {hasCol('source') ? (
                        <TableCell>
                          <Badge variant="secondary">Shopify</Badge>
                        </TableCell>
                      ) : null}
                      {hasCol('handle') ? (
                        <TableCell className="text-muted-foreground">{productHandle(product.title) || '-'}</TableCell>
                      ) : null}
                      {hasCol('shopifyId') ? <TableCell className="text-muted-foreground">#{product.id}</TableCell> : null}
                      {hasCol('price') ? <TableCell className="text-right">{formatTnd(product.unitPrice)}</TableCell> : null}
                      {hasCol('status') ? (
                        <TableCell className="text-center">
                          <Badge variant="secondary">Actif</Badge>
                        </TableCell>
                      ) : null}
                      {hasCol('details') ? (
                        <TableCell className="text-right">
                          <Button type="button" variant="outline" size="sm" onClick={() => setDetailsProduct(product)}>
                            <Eye className="mr-1.5 size-4" />
                            Details
                          </Button>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
      )}
      {detailsProduct ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer la fenêtre"
            onClick={() => setDetailsProduct(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            className="relative z-10 w-full max-w-lg rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h3 className="text-base font-semibold text-[#1F2937] dark:text-foreground">Details produit</h3>
              <p className="mt-1 text-sm text-[#6B7280] dark:text-muted-foreground">{detailsProduct.title}</p>
            </div>
            <div className="space-y-3 px-5 py-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Source</span>
                <span className="font-medium">Shopify</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">ID Shopify</span>
                <span className="font-medium">#{detailsProduct.id}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Handle</span>
                <span className="font-medium">
                  {detailsProduct.handle?.trim() || productHandle(detailsProduct.title) || '-'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Statut</span>
                <span className="font-medium">{detailsProduct.status || 'active'}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Marque (vendor)</span>
                <span className="font-medium">{detailsProduct.vendor || '-'}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Type produit</span>
                <span className="font-medium">{detailsProduct.productType || '-'}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Variants</span>
                <span className="font-medium">{detailsProduct.variantCount}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">SKUs variants</span>
                <span className="font-medium text-right">{detailsProduct.variantSkus.join(', ') || '-'}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Stock total variants</span>
                <span className="font-medium">
                  {detailsProduct.inventoryTotal == null ? '-' : detailsProduct.inventoryTotal}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Prix unitaire (HT)</span>
                <span className="font-medium">{formatTnd(detailsProduct.unitPrice)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Tags</span>
                <span className="font-medium text-right">{detailsProduct.tags.join(', ') || '-'}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Publie le</span>
                <span className="font-medium">
                  {detailsProduct.publishedAt
                    ? new Date(detailsProduct.publishedAt).toLocaleString('fr-FR')
                    : '-'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Cree le</span>
                <span className="font-medium">
                  {detailsProduct.createdAt ? new Date(detailsProduct.createdAt).toLocaleString('fr-FR') : '-'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Mis a jour le</span>
                <span className="font-medium">
                  {detailsProduct.updatedAt ? new Date(detailsProduct.updatedAt).toLocaleString('fr-FR') : '-'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Image</span>
                <span className="font-medium text-right break-all">{detailsProduct.imageUrl || '-'}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Boutique</span>
                <span className="font-medium">{shopDisplayLabel(shopDomain, stores)}</span>
              </div>
            </div>
            <div className="flex justify-end px-5 py-4">
              <Button type="button" variant="outline" onClick={() => setDetailsProduct(null)}>
                Fermer
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
