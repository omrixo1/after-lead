import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { Minus, Plus, Search, Trash2, UserRound, X } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import {
  clearPosCart,
  getPosCatalog,
  getPosCategories,
  getPosRegister,
  loadPosCart,
  savePosCart,
  searchPosCustomers,
  type PosCartLine,
  type PosCatalogItem,
  type PosRegister,
} from '@/lib/pos-api'
import { useMyAccess } from '@/lib/use-my-access'
import { cn } from '@/lib/utils'
import { usePosDeviceKey } from '@/pages/pos/pos-device'

function money(n: number) {
  return n.toFixed(3)
}

function lineKey(item: { variantId?: string | null; custom?: boolean; title: string }) {
  if (item.custom || !item.variantId) return `custom:${item.title}`
  return `v:${item.variantId}`
}

export function PosSellPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { can } = useMyAccess(token)
  const navigate = useNavigate()
  const { online } = useOutletContext<{ online: boolean }>()
  const deviceKey = usePosDeviceKey()
  const searchRef = useRef<HTMLInputElement>(null)

  const [register, setRegister] = useState<PosRegister | null>(null)
  const [items, setItems] = useState<PosCatalogItem[]>([])
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([])
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(true)

  const saved = loadPosCart()
  const [lines, setLines] = useState<PosCartLine[]>(saved?.lines ?? [])
  const [customerName, setCustomerName] = useState(saved?.customerName ?? '')
  const [customerPhone, setCustomerPhone] = useState(saved?.customerPhone ?? '')
  const [discountKind, setDiscountKind] = useState<'amount' | 'percent' | null>(
    saved?.discountKind ?? null,
  )
  const [discountValue, setDiscountValue] = useState<number | null>(saved?.discountValue ?? null)
  const [customerHits, setCustomerHits] = useState<Array<{ name: string; phone: string }>>([])
  const [customOpen, setCustomOpen] = useState(false)
  const [customName, setCustomName] = useState('')
  const [customPrice, setCustomPrice] = useState('')
  const [discountOpen, setDiscountOpen] = useState(false)

  const canPrice = can('pos.price_edit')
  const canDiscount = can('pos.discount')

  useEffect(() => {
    if (!token) return
    let cancelled = false
    ;(async () => {
      try {
        const [reg, cats] = await Promise.all([
          getPosRegister(token, deviceKey),
          getPosCategories(token),
        ])
        if (cancelled) return
        setRegister(reg)
        setCategories(cats.items)
        if (!customerName) setCustomerName(reg.defaultCustomerName)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, deviceKey])

  const refreshCatalog = useCallback(async () => {
    if (!token) return
    const res = await getPosCatalog(token, {
      deviceKey,
      q: q.trim() || undefined,
      categoryId: categoryId || undefined,
      limit: 60,
    })
    setItems(res.items)
  }, [token, deviceKey, q, categoryId])

  useEffect(() => {
    void refreshCatalog()
  }, [refreshCatalog])

  useEffect(() => {
    savePosCart({ lines, customerName, customerPhone, discountKind, discountValue })
  }, [lines, customerName, customerPhone, discountKind, discountValue])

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
      if (e.key === 'Enter' && document.activeElement === searchRef.current && items[0]) {
        e.preventDefault()
        addItem(items[0]!)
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
  }, [items, lines, navigate])

  useEffect(() => {
    if (!token || customerPhone.replace(/\D/g, '').length < 4) {
      setCustomerHits([])
      return
    }
    const handle = window.setTimeout(() => {
      void searchPosCustomers(token, customerPhone).then((res) => setCustomerHits(res.items))
    }, 250)
    return () => window.clearTimeout(handle)
  }, [token, customerPhone])

  function addItem(item: PosCatalogItem) {
    const allowOos = register?.allowSellWithoutStock || item.sellWithoutStock
    if (item.stockBadge === 'out' && !allowOos) return
    const key = lineKey({ variantId: item.variantId, title: item.name })
    setLines((prev) => {
      const existing = prev.find((l) => l.key === key)
      if (existing) {
        return prev.map((l) =>
          l.key === key ? { ...l, quantity: l.quantity + 1 } : l,
        )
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
        },
      ]
    })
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

  function clearCart() {
    if (!window.confirm(t('pos.cart.clearConfirm'))) return
    setLines([])
    setDiscountKind(null)
    setDiscountValue(null)
    clearPosCart()
  }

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

  if (loading) {
    return <div className="flex flex-1 items-center justify-center text-sm">{t('common.loading')}</div>
  }

  return (
    <div className="flex min-h-0 flex-1">
      <section className="flex min-w-0 flex-1 flex-col p-3">
        <div className="mb-3 flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
            <input
              ref={searchRef}
              className="h-11 w-full rounded-xl border border-neutral-200 bg-white pe-3 ps-10 text-[14px] outline-none focus:border-primary dark:border-neutral-700 dark:bg-neutral-900"
              placeholder={t('pos.searchPlaceholder')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label={t('pos.searchPlaceholder')}
            />
          </div>
        </div>

        <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryId(null)}
            className={cn(
              'h-8 shrink-0 rounded-full px-3 text-[12px] font-medium',
              !categoryId
                ? 'bg-primary text-primary-foreground'
                : 'bg-white text-neutral-700 dark:bg-neutral-900 dark:text-neutral-200',
            )}
          >
            {t('pos.allCategories')}
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategoryId(c.id)}
              className={cn(
                'h-8 shrink-0 rounded-full px-3 text-[12px] font-medium',
                categoryId === c.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-white text-neutral-700 dark:bg-neutral-900 dark:text-neutral-200',
              )}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-2 gap-2 overflow-y-auto sm:grid-cols-3 xl:grid-cols-4">
          {items.map((item) => {
            const blocked = item.stockBadge === 'out' && !(register?.allowSellWithoutStock || item.sellWithoutStock)
            return (
              <button
                key={item.variantId}
                type="button"
                disabled={blocked}
                onClick={() => addItem(item)}
                className={cn(
                  'flex flex-col overflow-hidden rounded-xl border border-neutral-200 bg-white text-start dark:border-neutral-700 dark:bg-neutral-900',
                  blocked && 'opacity-50',
                )}
              >
                <div className="relative aspect-[4/3] bg-neutral-100 dark:bg-neutral-800">
                  {item.imageUrl ? (
                    <img src={item.imageUrl} alt="" className="size-full object-cover" />
                  ) : null}
                  {item.stockBadge !== 'ok' ? (
                    <span
                      className={cn(
                        'absolute end-1.5 top-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold',
                        item.stockBadge === 'out'
                          ? 'bg-red-600 text-white'
                          : 'bg-amber-500 text-amber-950',
                      )}
                    >
                      {item.stockBadge === 'out' ? t('pos.stock.out') : t('pos.stock.low')}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-1 flex-col gap-0.5 p-2.5">
                  <p className="line-clamp-2 text-[13px] font-medium leading-4">{item.name}</p>
                  {item.variantTitle ? (
                    <p className="truncate text-[11px] text-neutral-500">{item.variantTitle}</p>
                  ) : null}
                  <p className="mt-auto pt-1 text-[13px] font-semibold tabular-nums">
                    {money(item.price)}
                  </p>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      <aside className="flex w-[360px] shrink-0 flex-col border-s border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <div className="flex items-center justify-between border-b border-neutral-200 px-3 py-2.5 dark:border-neutral-800">
          <h2 className="text-[15px] font-semibold">{t('pos.cart.title')}</h2>
          <button
            type="button"
            className="text-[12px] text-neutral-500 hover:text-red-600"
            onClick={clearCart}
            disabled={lines.length === 0}
          >
            {t('pos.cart.clear')}
          </button>
        </div>

        <div className="border-b border-neutral-200 px-3 py-2 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <UserRound className="size-4 text-neutral-400" />
            <input
              className="h-8 min-w-0 flex-1 rounded-lg border border-neutral-200 bg-transparent px-2 text-[13px] dark:border-neutral-700"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder={register?.defaultCustomerName}
            />
          </div>
          <input
            className="mt-1.5 h-8 w-full rounded-lg border border-neutral-200 bg-transparent px-2 text-[13px] dark:border-neutral-700"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder={t('pos.customer.phone')}
            inputMode="tel"
          />
          {customerHits.length > 0 ? (
            <ul className="mt-1 max-h-28 overflow-y-auto rounded-lg border border-neutral-200 dark:border-neutral-700">
              {customerHits.map((c) => (
                <li key={c.phone}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between px-2 py-1.5 text-start text-[12px] hover:bg-neutral-50 dark:hover:bg-neutral-800"
                    onClick={() => {
                      setCustomerName(c.name)
                      setCustomerPhone(c.phone)
                      setCustomerHits([])
                    }}
                  >
                    <span>{c.name}</span>
                    <span className="text-neutral-500">{c.phone}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <ul className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {lines.length === 0 ? (
            <li className="px-2 py-8 text-center text-[13px] text-neutral-500">{t('pos.cart.empty')}</li>
          ) : (
            lines.map((line) => (
              <li
                key={line.key}
                className="mb-1.5 rounded-lg border border-neutral-100 px-2 py-2 dark:border-neutral-800"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">{line.title}</p>
                    {line.variantTitle ? (
                      <p className="truncate text-[11px] text-neutral-500">{line.variantTitle}</p>
                    ) : null}
                  </div>
                  <button type="button" onClick={() => removeLine(line.key)} aria-label={t('pos.cart.remove')}>
                    <Trash2 className="size-3.5 text-neutral-400 hover:text-red-600" />
                  </button>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="flex size-7 items-center justify-center rounded-md border border-neutral-200 dark:border-neutral-700"
                      onClick={() => bumpQty(line.key, -1)}
                    >
                      <Minus className="size-3.5" />
                    </button>
                    <span className="w-7 text-center text-[13px] tabular-nums">{line.quantity}</span>
                    <button
                      type="button"
                      className="flex size-7 items-center justify-center rounded-md border border-neutral-200 dark:border-neutral-700"
                      onClick={() => bumpQty(line.key, 1)}
                    >
                      <Plus className="size-3.5" />
                    </button>
                  </div>
                  <input
                    className="h-7 w-24 rounded-md border border-neutral-200 bg-transparent px-1.5 text-end text-[13px] tabular-nums disabled:opacity-60 dark:border-neutral-700"
                    type="number"
                    step="0.001"
                    min="0"
                    disabled={!canPrice}
                    value={line.unitPrice}
                    onChange={(e) => {
                      const v = Number(e.target.value)
                      if (!Number.isFinite(v)) return
                      setLines((prev) =>
                        prev.map((l) => (l.key === line.key ? { ...l, unitPrice: v } : l)),
                      )
                    }}
                  />
                </div>
              </li>
            ))
          )}
        </ul>

        <div className="space-y-2 border-t border-neutral-200 p-3 dark:border-neutral-800">
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="flex-1"
              onClick={() => setCustomOpen(true)}
            >
              {t('pos.cart.customItem')}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="flex-1"
              disabled={!canDiscount}
              onClick={() => setDiscountOpen(true)}
            >
              {t('pos.cart.discount')}
            </Button>
          </div>
          <div className="space-y-1 text-[13px]">
            <div className="flex justify-between">
              <span className="text-neutral-500">{t('pos.cart.subtotal')}</span>
              <span className="tabular-nums">{money(subtotal)}</span>
            </div>
            {discountAmount > 0 ? (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>{t('pos.cart.discount')}</span>
                <span className="tabular-nums">-{money(discountAmount)}</span>
              </div>
            ) : null}
            <div className="flex justify-between text-[16px] font-semibold">
              <span>{t('pos.cart.total')}</span>
              <span className="tabular-nums">{money(total)} TND</span>
            </div>
          </div>
          <Button
            type="button"
            variant="primary"
            className="h-11 w-full"
            disabled={lines.length === 0 || !online}
            onClick={() => navigate('/app/pos/encaisser')}
          >
            {t('pos.cart.checkout')} (F9)
          </Button>
        </div>
      </aside>

      {customOpen ? (
        <Modal title={t('pos.cart.customItem')} onClose={() => setCustomOpen(false)}>
          <input
            className="mb-2 h-10 w-full rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-950"
            placeholder={t('pos.cart.customName')}
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
          />
          <input
            className="mb-3 h-10 w-full rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-950"
            placeholder={t('pos.cart.customPrice')}
            type="number"
            step="0.001"
            value={customPrice}
            onChange={(e) => setCustomPrice(e.target.value)}
          />
          <Button
            type="button"
            variant="primary"
            className="w-full"
            onClick={() => {
              const price = Number(customPrice)
              const title = customName.trim()
              if (!title || !Number.isFinite(price) || price < 0) return
              const key = lineKey({ custom: true, title })
              setLines((prev) => [
                ...prev,
                { key, title, quantity: 1, unitPrice: price, custom: true },
              ])
              setCustomName('')
              setCustomPrice('')
              setCustomOpen(false)
            }}
          >
            {t('pos.cart.add')}
          </Button>
        </Modal>
      ) : null}

      {discountOpen ? (
        <Modal title={t('pos.cart.discount')} onClose={() => setDiscountOpen(false)}>
          <div className="mb-2 flex gap-2">
            <Button
              type="button"
              variant={discountKind === 'amount' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setDiscountKind('amount')}
            >
              {t('pos.discount.amount')}
            </Button>
            <Button
              type="button"
              variant={discountKind === 'percent' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setDiscountKind('percent')}
            >
              {t('pos.discount.percent')}
            </Button>
          </div>
          <input
            className="mb-3 h-10 w-full rounded-lg border border-neutral-200 px-3 text-[13px] dark:border-neutral-700 dark:bg-neutral-950"
            type="number"
            step="0.001"
            value={discountValue ?? ''}
            onChange={(e) => setDiscountValue(e.target.value === '' ? null : Number(e.target.value))}
          />
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={() => {
                setDiscountKind(null)
                setDiscountValue(null)
                setDiscountOpen(false)
              }}
            >
              {t('pos.discount.clear')}
            </Button>
            <Button type="button" variant="primary" className="flex-1" onClick={() => setDiscountOpen(false)}>
              {t('common.save')}
            </Button>
          </div>
        </Modal>
      ) : null}
    </div>
  )
}

function Modal({
  title,
  children,
  onClose,
}: {
  title: string
  children: React.ReactNode
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-xl dark:bg-neutral-900">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[15px] font-semibold">{title}</h3>
          <button type="button" onClick={onClose}>
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
