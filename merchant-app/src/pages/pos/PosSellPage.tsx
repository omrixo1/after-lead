import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import {
  Minus,
  Plus,
  ScanLine,
  Search,
  ShoppingBag,
  Star,
  Trash2,
  UserRound,
} from 'lucide-react'

import { useConfirm } from '@afterlead/ui'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { SearchResults } from '@/components/ui/search-results'
import { Dialog, ModalContent, ModalHeader } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useI18n } from '@/lib/i18n'
import { formatPosAmount, formatPosMoney } from '@/lib/pos-money'
import { resolveWmsBarcode } from '@/lib/inventory-api'
import {
  clearPosCart,
  getPosCatalog,
  getPosCategories,
  hydratePosCart,
  loadPosCart,
  loadPosFavorites,
  savePosCart,
  savePosFavorites,
  searchPosCustomers,
  type PosCartLine,
  type PosCatalogItem,
} from '@/lib/pos-api'
import { usePosCatalogQuery, usePosRegisterQuery } from '@/lib/pos-queries'
import { useMyAccess } from '@/lib/use-my-access'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { PosSellSkeleton } from '@/components/skeletons/page-skeletons'
import { usePosDeviceKey } from '@/pages/pos/pos-device'

function lineKey(item: { variantId?: string | null; custom?: boolean; title: string }) {
  if (item.custom || !item.variantId) return `custom:${item.title}`
  return `v:${item.variantId}`
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase()
}

function tintFromName(name: string) {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  const hue = h % 360
  return `hsl(${hue} 42% 92%)`
}

type ProductGroup = {
  productId: string
  name: string
  imageUrl: string | null
  variants: PosCatalogItem[]
  priceMin: number
  priceMax: number
  available: number
  stockBadge: 'ok' | 'low' | 'out'
  sellWithoutStock: boolean
  requiresShipping: boolean
}

function groupCatalog(items: PosCatalogItem[]): ProductGroup[] {
  const map = new Map<string, PosCatalogItem[]>()
  for (const item of items) {
    const list = map.get(item.productId) ?? []
    list.push(item)
    map.set(item.productId, list)
  }
  return [...map.entries()].map(([productId, variants]) => {
    const first = variants[0]!
    const available = variants.reduce((s, v) => s + v.available, 0)
    const anyOk = variants.some((v) => v.stockBadge === 'ok')
    const anyLow = variants.some((v) => v.stockBadge === 'low')
    const prices = variants.map((v) => v.price)
    return {
      productId,
      name: first.name,
      imageUrl: variants.find((v) => v.imageUrl)?.imageUrl ?? first.imageUrl,
      variants,
      priceMin: Math.min(...prices),
      priceMax: Math.max(...prices),
      available,
      stockBadge: anyOk ? 'ok' : anyLow ? 'low' : 'out',
      sellWithoutStock: variants.some((v) => v.sellWithoutStock),
      requiresShipping: variants.every((v) => v.requiresShipping !== false),
    }
  })
}

export function PosSellPage() {
  const { t } = useI18n()
  const confirm = useConfirm()
  const { token, user } = useAuth()
  const queryScope = useQueryScope()
  const { can } = useMyAccess(token)
  const navigate = useNavigate()
  const { online } = useOutletContext<{ online: boolean }>()
  const deviceKey = usePosDeviceKey()
  const searchRef = useRef<HTMLInputElement>(null)

  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([])
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [favorites, setFavorites] = useState<string[]>(() => loadPosFavorites())
  const [q, setQ] = useState('')

  const registerQ = usePosRegisterQuery(token, queryScope, deviceKey)
  const register = registerQ.data ?? null
  const catalogFilters = useMemo(
    () => ({
      q: q.trim() || undefined,
      categoryId: categoryId || undefined,
      limit: 80,
    }),
    [q, categoryId],
  )
  const catalogQ = usePosCatalogQuery(token, queryScope, deviceKey, catalogFilters)
  const items = catalogQ.data ?? []
  const catalogFetching = catalogQ.isFetching
  const [loading, setLoading] = useState(true)
  const [pulseId, setPulseId] = useState<string | null>(null)
  const [variantPicker, setVariantPicker] = useState<string | null>(null)
  const [customerOpen, setCustomerOpen] = useState(false)

  const cartScope =
    user?.id && user?.tenantId ? { userId: user.id, tenantId: user.tenantId } : null
  const saved = loadPosCart(cartScope)
  const [lines, setLines] = useState<PosCartLine[]>(saved?.lines ?? [])
  const [customerName, setCustomerName] = useState(saved?.customerName ?? '')
  const [customerPhone, setCustomerPhone] = useState(saved?.customerPhone ?? '')
  const [discountKind, setDiscountKind] = useState<'amount' | 'percent' | null>(
    saved?.discountKind ?? null,
  )
  const [discountValue, setDiscountValue] = useState<number | null>(saved?.discountValue ?? null)

  useEffect(() => {
    if (!cartScope) return
    let cancelled = false
    void hydratePosCart(cartScope).then((cart) => {
      if (cancelled || !cart) return
      setLines(cart.lines)
      setCustomerName(cart.customerName)
      setCustomerPhone(cart.customerPhone)
      setDiscountKind(cart.discountKind)
      setDiscountValue(cart.discountValue)
    })
    return () => {
      cancelled = true
    }
  }, [cartScope?.tenantId, cartScope?.userId])
  const [customerHits, setCustomerHits] = useState<Array<{ name: string; phone: string }>>([])
  const [customerSearchBusy, setCustomerSearchBusy] = useState(false)
  const [customerSearchFetched, setCustomerSearchFetched] = useState(false)
  const [customOpen, setCustomOpen] = useState(false)
  const [customName, setCustomName] = useState('')
  const [customPrice, setCustomPrice] = useState('')
  const [discountOpen, setDiscountOpen] = useState(false)

  const canPrice = can('pos.price_edit')
  const canDiscount = can('pos.discount')
  const walkIn = register?.defaultCustomerName || t('pos.customer.walkIn')
  const hasCustomer =
    Boolean(customerName.trim()) &&
    customerName.trim() !== walkIn &&
    Boolean(customerPhone.trim())

  useEffect(() => {
    if (!token) return
    let cancelled = false
    void getPosCategories(token)
      .then((cats) => {
        if (!cancelled) setCategories(cats.items)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  useEffect(() => {
    if (!register?.defaultCustomerName || customerName) return
    setCustomerName(register.defaultCustomerName)
  }, [register?.defaultCustomerName, customerName])

  useEffect(() => {
    savePosCart(cartScope, { lines, customerName, customerPhone, discountKind, discountValue })
  }, [cartScope, lines, customerName, customerPhone, discountKind, discountValue])

  useEffect(() => {
    savePosFavorites(favorites)
  }, [favorites])

  useEffect(() => {
    searchRef.current?.focus()
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'F2') {
        e.preventDefault()
        searchRef.current?.focus()
      }
      if (e.key === 'F9') {
        e.preventDefault()
        if (lines.length > 0) navigate('/app/pos/encaisser')
      }
      if (e.key === 'Enter' && document.activeElement === searchRef.current) {
        e.preventDefault()
        const raw = q.trim()
        void (async () => {
          if (token && raw) {
            try {
              const { variant } = await resolveWmsBarcode(token, raw)
              if (variant) {
                const hit =
                  items.find((i) => i.variantId === variant.id) ??
                  (await getPosCatalog(token, { deviceKey, q: variant.sku || variant.barcode || variant.id, limit: 20 }))
                    .items.find((i) => i.variantId === variant.id)
                if (hit) {
                  addItem(hit)
                  setQ('')
                  return
                }
              }
            } catch {
              /* fallback catalogue */
            }
          }
          if (items[0]) addItem(items[0])
        })()
      }
      if (e.key === '+' || e.key === '=') {
        const last = lines[lines.length - 1]
        if (last && document.activeElement?.tagName !== 'INPUT') {
          e.preventDefault()
          bumpQty(last.key, 1)
        }
      }
      if (e.key === '-') {
        const last = lines[lines.length - 1]
        if (last && document.activeElement?.tagName !== 'INPUT') {
          e.preventDefault()
          bumpQty(last.key, -1)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, lines, navigate, q, token, deviceKey])

  const customerNeedle = customerPhone.trim()
  const customerSearchReady = customerNeedle.replace(/\D/g, '').length >= 4

  useEffect(() => {
    if (!token || !customerSearchReady) {
      setCustomerHits([])
      setCustomerSearchBusy(false)
      setCustomerSearchFetched(false)
      return
    }
    setCustomerSearchBusy(true)
    setCustomerSearchFetched(false)
    const handle = window.setTimeout(() => {
      void searchPosCustomers(token, customerPhone)
        .then((res) => setCustomerHits(res.items))
        .catch(() => setCustomerHits([]))
        .finally(() => {
          setCustomerSearchBusy(false)
          setCustomerSearchFetched(true)
        })
    }, 250)
    return () => window.clearTimeout(handle)
  }, [token, customerPhone, customerSearchReady])

  function addItem(item: PosCatalogItem) {
    const allowOos = register?.allowSellWithoutStock || item.sellWithoutStock
    if (item.stockBadge === 'out' && !allowOos) return
    const key = lineKey({ variantId: item.variantId, title: item.name })
    setPulseId(item.productId)
    window.setTimeout(() => setPulseId((cur) => (cur === item.productId ? null : cur)), 420)
    setLines((prev) => {
      const existing = prev.find((l) => l.key === key)
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l))
      }
      return [
        ...prev,
        {
          key,
          title: item.name,
          variantId: item.variantId,
          variantTitle: item.variantTitle,
          sku: item.sku,
          imageUrl: item.imageUrl,
          quantity: 1,
          unitPrice: item.price,
          requiresShipping: item.requiresShipping !== false,
        },
      ]
    })
    setVariantPicker(null)
  }

  function bumpQty(key: string, delta: number) {
    setLines((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0),
    )
  }

  function removeLine(key: string) {
    setLines((prev) => prev.filter((l) => l.key !== key))
  }

  async function clearCart() {
    if (
      !(await confirm({
        title: t('pos.cart.clearConfirm'),
        tone: 'danger',
        confirmLabel: t('dialog.confirm'),
        cancelLabel: t('common.cancel'),
      }))
    )
      return
    setLines([])
    setDiscountKind(null)
    setDiscountValue(null)
    clearPosCart(cartScope)
  }

  function toggleFavorite(productId: string) {
    setFavorites((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId],
    )
  }

  const groups = useMemo(() => {
    const grouped = groupCatalog(items)
    if (!favoritesOnly) return grouped
    return grouped.filter((g) => favorites.includes(g.productId))
  }, [items, favoritesOnly, favorites])

  const qtyByVariant = useMemo(() => {
    const map = new Map<string, number>()
    for (const line of lines) {
      if (line.variantId) map.set(line.variantId, (map.get(line.variantId) ?? 0) + line.quantity)
    }
    return map
  }, [lines])

  const qtyByProduct = useMemo(() => {
    const map = new Map<string, number>()
    for (const item of items) {
      const qv = qtyByVariant.get(item.variantId) ?? 0
      if (qv > 0) map.set(item.productId, (map.get(item.productId) ?? 0) + qv)
    }
    return map
  }, [items, qtyByVariant])

  const articleCount = useMemo(() => lines.reduce((s, l) => s + l.quantity, 0), [lines])
  const subtotal = useMemo(
    () => lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0),
    [lines],
  )
  const discountAmount = useMemo(() => {
    if (!discountKind || discountValue == null || discountValue <= 0) return 0
    if (discountKind === 'percent') {
      return Math.round(((subtotal * Math.min(100, discountValue)) / 100) * 1000) / 1000
    }
    return Math.min(subtotal, discountValue)
  }, [subtotal, discountKind, discountValue])
  const total = Math.max(0, subtotal - discountAmount)

  const sellerLabel = user?.fullName?.trim() || user?.email || '—'
  const registerLabel = [
    register?.name?.trim() || register?.boutiqueName || t('pos.nav.sell'),
    register?.warehouseName,
  ]
    .filter(Boolean)
    .join(' · ')

  if (loading) {
    return (
      <div className="flex min-h-0 flex-1 flex-col [--skeleton-delay:0ms]">
        <PosSellSkeleton />
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1">
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="shrink-0 border-b border-neutral-200/90 bg-surface-2 px-3 py-2.5 dark:border-neutral-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/app/pos/reglages')}
              className="hidden h-11 max-w-[220px] shrink-0 items-center rounded-xl border border-neutral-200 bg-neutral-50 px-3 text-start transition hover:border-neutral-300 hover:bg-neutral-100 sm:flex dark:border-neutral-700 dark:bg-neutral-950 dark:hover:bg-neutral-800"
              title={t('pos.register.openSettings')}
            >
              <span className="truncate text-body-md text-neutral-900 dark:text-neutral-100">
                {registerLabel}
              </span>
            </button>

            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
              <input
                type="search"
                name="app-search"
                autoComplete="off"
                ref={searchRef}
                autoFocus
                className="h-11 w-full rounded-xl border border-neutral-200 bg-neutral-50 pe-12 ps-10 text-heading-lg outline-none transition focus:border-primary focus:bg-white dark:border-neutral-700 dark:bg-neutral-950 dark:focus:bg-neutral-900"
                placeholder={t('pos.searchPlaceholder')}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label={t('pos.searchPlaceholder')}
              />
              <button
                type="button"
                className="absolute end-1.5 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-800 dark:hover:bg-neutral-800"
                onClick={() => searchRef.current?.focus()}
                aria-label={t('pos.search.scan')}
                title={t('pos.search.scan')}
              >
                <ScanLine className="size-5" />
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <div className="relative">
                <div
                  className="flex size-11 items-center justify-center rounded-full bg-neutral-200 text-body-md text-neutral-700 dark:bg-neutral-700 dark:text-neutral-100"
                  title={sellerLabel}
                >
                  {initials(sellerLabel)}
                </div>
                <span
                  className={cn(
                    'absolute bottom-0 end-0 size-3 rounded-full ring-2 ring-white dark:ring-neutral-900',
                    online ? 'bg-emerald-500' : 'bg-neutral-400',
                  )}
                  title={online ? t('pos.online') : t('pos.offline')}
                />
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <Chip
              active={!favoritesOnly && !categoryId}
              onClick={() => {
                setFavoritesOnly(false)
                setCategoryId(null)
              }}
            >
              {t('pos.allCategories')}
            </Chip>
            <Chip
              active={favoritesOnly}
              onClick={() => {
                setFavoritesOnly(true)
                setCategoryId(null)
              }}
            >
              <Star className="size-3.5 fill-current opacity-80" />
              {t('pos.favorites')}
            </Chip>
            {categories.map((c) => (
              <Chip
                key={c.id}
                active={!favoritesOnly && categoryId === c.id}
                onClick={() => {
                  setFavoritesOnly(false)
                  setCategoryId(c.id)
                }}
              >
                {c.name}
              </Chip>
            ))}
          </div>
        </header>

        <div
          className={cn(
            'grid min-h-0 flex-1 auto-rows-max content-start gap-3 overflow-y-auto p-3',
            'grid-cols-3 min-[1280px]:grid-cols-4 min-[1440px]:grid-cols-5 min-[1600px]:grid-cols-6',
          )}
        >
          {q.trim() && groups.length === 0 ? (
            <SearchResults
              query={q}
              isPending={catalogFetching}
              isFetching={catalogFetching}
              isFetched={!catalogFetching}
              itemCount={0}
              rowKind="product"
              className="col-span-full rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950"
            />
          ) : null}
          {groups.map((group) => {
            const allowOos = register?.allowSellWithoutStock || group.sellWithoutStock
            const blocked = group.stockBadge === 'out' && !allowOos
            const inCart = qtyByProduct.get(group.productId) ?? 0
            const multi = group.variants.length > 1
            const priceLabel =
              group.priceMin === group.priceMax
                ? formatPosMoney(group.priceMin)
                : `${formatPosAmount(group.priceMin)} – ${formatPosMoney(group.priceMax)}`

            const cardInner = (
              <>
                <div className="relative aspect-square bg-white dark:bg-neutral-950">
                  {group.imageUrl ? (
                    <img
                      src={group.imageUrl}
                      alt=""
                      className="size-full object-contain p-2"
                      loading="lazy"
                    />
                  ) : (
                    <div
                      className="flex size-full items-center justify-center text-display-sm tracking-tight text-neutral-600/80 dark:text-neutral-300/80"
                      style={{ background: tintFromName(group.name) }}
                    >
                      {initials(group.name)}
                    </div>
                  )}
                  {group.stockBadge === 'out' ? (
                    <span className="absolute start-2 top-2 rounded-md bg-red-600 px-1.5 py-0.5 text-body-xs text-white">
                      {t('pos.stock.out')}
                    </span>
                  ) : null}
                  {inCart > 0 ? (
                    <span className="absolute end-2 top-2 flex min-w-6 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-body-xs text-primary-foreground shadow-sm">
                      {inCart}
                    </span>
                  ) : null}
                  {!blocked ? (
                    <span className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center opacity-0 transition group-hover:opacity-100">
                      <span className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg">
                        <Plus className="size-5" />
                      </span>
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-1 flex-col gap-0.5 p-2.5">
                  <p className="line-clamp-2 text-body-md text-neutral-900 dark:text-neutral-100">
                    {group.name}
                  </p>
                  {multi ? (
                    <p className="truncate text-body-sm text-neutral-500">
                      {t('pos.variants.count', { count: group.variants.length })}
                    </p>
                  ) : group.variants[0]?.variantTitle ? (
                    <p className="truncate text-body-sm text-neutral-500">
                      {group.variants[0].variantTitle}
                    </p>
                  ) : (
                    <p className="h-[16px]" />
                  )}
                  <p className="mt-1 text-body-md font-semibold tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50">
                    {priceLabel}
                  </p>
                  <p
                    className={cn(
                      'text-badge',
                      group.stockBadge === 'out' && allowOos
                        ? 'text-amber-600'
                        : group.stockBadge === 'low'
                          ? 'text-amber-600'
                          : group.stockBadge === 'out'
                            ? 'text-red-600'
                            : 'text-neutral-500',
                    )}
                  >
                    {group.stockBadge === 'out' && allowOos
                      ? t('pos.stock.preorder')
                      : group.stockBadge === 'out'
                        ? t('pos.stock.out')
                        : group.stockBadge === 'low'
                          ? t('pos.stock.low')
                          : t('pos.stock.count', { count: group.available })}
                  </p>
                </div>
              </>
            )

            const favoriteBtn = (
              <button
                type="button"
                className={cn(
                  'absolute end-2 bottom-2 z-10 flex size-8 items-center justify-center rounded-full bg-white/90 text-neutral-400 shadow-sm backdrop-blur transition hover:text-amber-500 dark:bg-neutral-900/90',
                  favorites.includes(group.productId) && 'text-amber-500',
                )}
                onClick={(e) => {
                  e.stopPropagation()
                  toggleFavorite(group.productId)
                }}
                aria-label={t('pos.favorites')}
              >
                <Star
                  className={cn('size-3.5', favorites.includes(group.productId) && 'fill-current')}
                />
              </button>
            )

            const cardClass = cn(
              'group relative flex min-w-[160px] flex-col overflow-hidden rounded-2xl border border-neutral-200/90 bg-surface-2 text-start shadow-card transition duration-200 dark:border-neutral-800',
              'hover:-translate-y-0.5 hover:shadow-md',
              blocked && 'pointer-events-none opacity-45 grayscale-[0.35]',
              pulseId === group.productId && 'animate-[posPulse_0.4s_ease]',
            )

            if (multi) {
              return (
                <Popover
                  key={group.productId}
                  open={variantPicker === group.productId}
                  onOpenChange={(open) => setVariantPicker(open ? group.productId : null)}
                >
                  <PopoverTrigger asChild>
                    <div
                      role="button"
                      tabIndex={blocked ? -1 : 0}
                      className={cardClass}
                      onKeyDown={(e) => {
                        if (blocked) return
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          setVariantPicker(group.productId)
                        }
                      }}
                    >
                      {cardInner}
                      {favoriteBtn}
                    </div>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-72 p-3">
                    <p className="mb-2 text-body-md">{t('pos.variants.pick')}</p>
                    <div className="flex flex-col gap-1.5">
                      {group.variants.map((v) => {
                        const vBlocked =
                          v.stockBadge === 'out' &&
                          !(register?.allowSellWithoutStock || v.sellWithoutStock)
                        return (
                          <button
                            key={v.variantId}
                            type="button"
                            disabled={vBlocked}
                            onClick={() => addItem(v)}
                            className={cn(
                              'flex min-h-11 items-center justify-between gap-2 rounded-xl border border-neutral-200 px-3 py-2 text-start transition hover:border-primary/40 hover:bg-primary/5 disabled:opacity-40 dark:border-neutral-700',
                            )}
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-heading-md">
                                {v.variantTitle || v.name}
                              </span>
                              <span className="text-badge text-neutral-500">
                                {v.stockBadge === 'out'
                                  ? t('pos.stock.out')
                                  : t('pos.stock.count', { count: v.available })}
                              </span>
                            </span>
                            <span className="shrink-0 text-body-md font-semibold tabular-nums">
                              {formatPosMoney(v.price)}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </PopoverContent>
                </Popover>
              )
            }

            return (
              <div
                key={group.productId}
                role="button"
                tabIndex={blocked ? -1 : 0}
                className={cardClass}
                onClick={() => !blocked && addItem(group.variants[0]!)}
                onKeyDown={(e) => {
                  if (blocked) return
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    addItem(group.variants[0]!)
                  }
                }}
              >
                {cardInner}
                {favoriteBtn}
              </div>
            )
          })}
        </div>
      </section>

      <aside className="flex w-[380px] shrink-0 flex-col border-s border-neutral-200 bg-surface-2 dark:border-neutral-800">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-neutral-200 px-4 dark:border-neutral-800">
          <h2 className="text-heading-lg tracking-tight">
            {t('pos.cart.titleCount', { count: articleCount })}
          </h2>
          <button
            type="button"
            className="min-h-11 px-2 text-button text-neutral-500 transition hover:text-red-600 disabled:opacity-40"
            onClick={clearCart}
            disabled={lines.length === 0}
          >
            {t('pos.cart.clear')}
          </button>
        </div>

        <div className="shrink-0 border-b border-neutral-200 px-4 py-3 dark:border-neutral-800">
          {hasCustomer ? (
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-neutral-100 dark:bg-neutral-800">
                <UserRound className="size-4 text-neutral-500" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-body-md">{customerName}</p>
                <p className="truncate text-body-sm text-neutral-500">{customerPhone}</p>
              </div>
              <button
                type="button"
                className="min-h-11 text-button text-primary"
                onClick={() => setCustomerOpen(true)}
              >
                {t('pos.customer.choose')}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-neutral-100 dark:bg-neutral-800">
                <UserRound className="size-4 text-neutral-500" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-body-md">{walkIn}</p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-11"
                onClick={() => setCustomerOpen(true)}
              >
                {t('pos.customer.choose')}
              </Button>
            </div>
          )}
        </div>

        <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-3">
          {lines.length === 0 ? (
            <li className="flex flex-col items-center justify-center gap-3 px-4 py-16 text-center">
              <div className="flex size-14 items-center justify-center rounded-2xl bg-neutral-100 text-neutral-400 dark:bg-neutral-800">
                <ShoppingBag className="size-7" />
              </div>
              <p className="max-w-[220px] text-body-md text-neutral-500">
                {t('pos.cart.emptyHint')}
              </p>
            </li>
          ) : (
            lines.map((line) => {
              const nonPhysical = line.custom || line.requiresShipping === false
              return (
                <li
                  key={line.key}
                  className="group/line animate-[posLineIn_0.28s_ease] rounded-xl border border-transparent px-2 py-2 transition hover:border-neutral-200 hover:bg-neutral-50 dark:hover:border-neutral-700 dark:hover:bg-neutral-800/60"
                >
                  <div className="flex gap-2.5">
                    <div className="relative size-10 shrink-0 overflow-hidden rounded-lg bg-neutral-100 dark:bg-neutral-800">
                      {line.imageUrl ? (
                        <img src={line.imageUrl} alt="" className="size-full object-contain p-0.5" />
                      ) : (
                        <div
                          className="flex size-full items-center justify-center text-body-xs text-neutral-600"
                          style={{ background: tintFromName(line.title) }}
                        >
                          {initials(line.title)}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-heading-md">{line.title}</p>
                          {line.variantTitle ? (
                            <p className="truncate text-body-xs text-neutral-500">{line.variantTitle}</p>
                          ) : null}
                          {nonPhysical ? (
                            <span className="mt-0.5 inline-flex rounded bg-neutral-100 px-1.5 py-0.5 text-body-xs text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                              {t('pos.cart.nonPhysical')}
                            </span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          className="flex size-9 shrink-0 items-center justify-center rounded-lg opacity-0 transition group-hover/line:opacity-100 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
                          onClick={() => removeLine(line.key)}
                          aria-label={t('pos.cart.remove')}
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            className="flex size-9 items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-700"
                            onClick={() => bumpQty(line.key, -1)}
                          >
                            <Minus className="size-3.5" />
                          </button>
                          <span className="w-8 text-center text-button tabular-nums">
                            {line.quantity}
                          </span>
                          <button
                            type="button"
                            className="flex size-9 items-center justify-center rounded-lg border border-neutral-200 dark:border-neutral-700"
                            onClick={() => bumpQty(line.key, 1)}
                          >
                            <Plus className="size-3.5" />
                          </button>
                        </div>
                        <div className="flex flex-col items-end gap-0.5">
                          {canPrice ? (
                            <input
                              className="h-9 w-[7.5rem] rounded-lg border border-neutral-200 bg-transparent px-2 text-end text-body-md tabular-nums dark:border-neutral-700"
                              type="number"
                              step="0.001"
                              min="0"
                              value={line.unitPrice}
                              onChange={(e) => {
                                const v = Number(e.target.value)
                                if (!Number.isFinite(v)) return
                                setLines((prev) =>
                                  prev.map((l) =>
                                    l.key === line.key ? { ...l, unitPrice: v } : l,
                                  ),
                                )
                              }}
                              aria-label={formatPosMoney(line.unitPrice)}
                            />
                          ) : (
                            <span className="text-body-sm tabular-nums text-neutral-500">
                              {formatPosMoney(line.unitPrice)}
                            </span>
                          )}
                          <span className="text-body-md font-semibold tabular-nums">
                            {formatPosMoney(line.quantity * line.unitPrice)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              )
            })
          )}
        </ul>

        <div className="sticky bottom-0 shrink-0 space-y-2.5 border-t border-neutral-200 bg-surface-2 p-4 dark:border-neutral-800">
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-11 flex-1"
              onClick={() => setCustomOpen(true)}
            >
              {t('pos.cart.customItem')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-11 flex-1"
              disabled={!canDiscount}
              onClick={() => setDiscountOpen(true)}
            >
              {t('pos.cart.discount')}
            </Button>
          </div>
          <div className="space-y-1 text-button">
            <div className="flex justify-between">
              <span className="text-neutral-500">{t('pos.cart.subtotal')}</span>
              <span className="tabular-nums">{formatPosMoney(subtotal)}</span>
            </div>
            {discountAmount > 0 ? (
              <div className="flex justify-between font-medium text-red-600 dark:text-red-400">
                <span>{t('pos.cart.discount')}</span>
                <span className="tabular-nums">−{formatPosMoney(discountAmount)}</span>
              </div>
            ) : null}
            <div className="flex items-baseline justify-between pt-1 text-heading-lg tracking-tight">
              <span>{t('pos.cart.total')}</span>
              <span className="tabular-nums">{formatPosMoney(total)}</span>
            </div>
          </div>
          <Button
            type="button"
            variant="primary"
            className="h-[52px] w-full text-heading-lg"
            disabled={lines.length === 0 || !online}
            onClick={() => navigate('/app/pos/encaisser')}
          >
            {t('pos.cart.checkoutWithTotal', { total: formatPosMoney(total) })}
          </Button>
        </div>
      </aside>

      <Modal open={customerOpen} title={t('pos.customer.choose')} description={t('pos.customer.chooseDesc')} onClose={() => setCustomerOpen(false)}>
        <input
          type="tel"
          autoComplete="tel"
          className="mb-2 h-11 w-full rounded-xl border border-neutral-200 px-3 text-body-md dark:border-neutral-700 dark:bg-neutral-950"
          placeholder={t('pos.customer.search')}
          value={customerPhone}
          onChange={(e) => setCustomerPhone(e.target.value)}
          inputMode="tel"
          autoFocus
        />
        <input
          type="text"
          autoComplete="name"
          className="mb-3 h-11 w-full rounded-xl border border-neutral-200 px-3 text-body-md dark:border-neutral-700 dark:bg-neutral-950"
          placeholder={t('pos.cart.customName')}
          value={customerName === walkIn ? '' : customerName}
          onChange={(e) => setCustomerName(e.target.value)}
        />
        {customerSearchReady ? (
          <div className="mb-3 overflow-hidden rounded-xl border border-neutral-200 dark:border-neutral-700">
            <SearchResults
              query={customerNeedle}
              isPending={customerSearchBusy}
              isFetching={customerSearchBusy}
              isFetched={customerSearchFetched}
              itemCount={customerHits.length}
              emptyGeneric
              rowKind="text"
              listProps={{ className: 'max-h-40 overflow-y-auto' }}
            >
              {customerHits.map((c) => (
                <li key={c.phone}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center justify-between px-3 py-2 text-start text-body-md hover:bg-neutral-50 dark:hover:bg-neutral-800"
                    onClick={() => {
                      setCustomerName(c.name)
                      setCustomerPhone(c.phone)
                      setCustomerHits([])
                      setCustomerSearchFetched(false)
                      setCustomerOpen(false)
                    }}
                  >
                    <span className="font-medium">{c.name}</span>
                    <span className="text-neutral-500">{c.phone}</span>
                  </button>
                </li>
              ))}
            </SearchResults>
          </div>
        ) : null}
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11 flex-1"
            onClick={() => {
              setCustomerName(walkIn)
              setCustomerPhone('')
              setCustomerHits([])
              setCustomerOpen(false)
            }}
          >
            {t('pos.customer.clear')}
          </Button>
          <Button
            type="button"
            variant="primary"
            className="min-h-11 flex-1"
            onClick={() => setCustomerOpen(false)}
          >
            {t('common.save')}
          </Button>
        </div>
      </Modal>

      <Modal open={customOpen} title={t('pos.cart.customItem')} description={t('pos.cart.customItemDesc')} onClose={() => setCustomOpen(false)}>
        <input
          className="mb-2 h-11 w-full rounded-xl border border-neutral-200 px-3 text-body-md dark:border-neutral-700 dark:bg-neutral-950"
          placeholder={t('pos.cart.customName')}
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
        />
        <input
          className="mb-3 h-11 w-full rounded-xl border border-neutral-200 px-3 text-body-md dark:border-neutral-700 dark:bg-neutral-950"
          placeholder={t('pos.cart.customPrice')}
          type="number"
          step="0.001"
          value={customPrice}
          onChange={(e) => setCustomPrice(e.target.value)}
        />
        <Button
          type="button"
          variant="primary"
          className="min-h-11 w-full"
          onClick={() => {
            const price = Number(customPrice)
            const title = customName.trim()
            if (!title || !Number.isFinite(price) || price < 0) return
            const key = lineKey({ custom: true, title })
            setLines((prev) => [
              ...prev,
              {
                key,
                title,
                quantity: 1,
                unitPrice: price,
                custom: true,
                requiresShipping: false,
              },
            ])
            setCustomName('')
            setCustomPrice('')
            setCustomOpen(false)
          }}
        >
          {t('pos.cart.add')}
        </Button>
      </Modal>

      <Modal open={discountOpen} title={t('pos.cart.discount')} description={t('pos.cart.discountDesc')} onClose={() => setDiscountOpen(false)}>
        <div className="mb-2 flex gap-2">
          <Button
            type="button"
            variant={discountKind === 'amount' ? 'primary' : 'secondary'}
            size="sm"
            className="min-h-11 flex-1"
            onClick={() => setDiscountKind('amount')}
          >
            {t('pos.discount.amount')}
          </Button>
          <Button
            type="button"
            variant={discountKind === 'percent' ? 'primary' : 'secondary'}
            size="sm"
            className="min-h-11 flex-1"
            onClick={() => setDiscountKind('percent')}
          >
            {t('pos.discount.percent')}
          </Button>
        </div>
        <input
          className="mb-3 h-11 w-full rounded-xl border border-neutral-200 px-3 text-body-md dark:border-neutral-700 dark:bg-neutral-950"
          type="number"
          step="0.001"
          value={discountValue ?? ''}
          onChange={(e) => setDiscountValue(e.target.value === '' ? null : Number(e.target.value))}
        />
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11 flex-1"
            onClick={() => {
              setDiscountKind(null)
              setDiscountValue(null)
              setDiscountOpen(false)
            }}
          >
            {t('pos.discount.clear')}
          </Button>
          <Button
            type="button"
            variant="primary"
            className="min-h-11 flex-1"
            onClick={() => setDiscountOpen(false)}
          >
            {t('common.save')}
          </Button>
        </div>
      </Modal>

      <style>{`
        @keyframes posPulse {
          0% { transform: scale(1); }
          40% { transform: scale(0.97); box-shadow: 0 0 0 3px color-mix(in oklab, var(--primary) 35%, transparent); }
          100% { transform: scale(1); }
        }
        @keyframes posLineIn {
          from { opacity: 0; transform: translateX(10px); }
          to { opacity: 1; transform: translateX(0); }
        }
      `}</style>
    </div>
  )
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-body-md transition',
        active
          ? 'bg-primary text-primary-foreground shadow-sm'
          : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700',
      )}
    >
      {children}
    </button>
  )
}

function Modal({
  open,
  title,
  description,
  children,
  onClose,
}: {
  open: boolean
  title: string
  description: string
  children: React.ReactNode
  onClose: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <ModalContent size="sm">
        <ModalHeader title={title} description={description} onClose={onClose} />
        {children}
      </ModalContent>
    </Dialog>
  )
}
