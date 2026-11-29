import { useEffect, useState } from 'react'
import { Plus, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import { MANUAL_DEFAULT_VARIANT_TITLE } from '@/lib/variant-display'
import {
  createProduct,
  fetchCategories,
  fetchWarehouses,
  type CategoryRow,
  type WarehouseRow,
} from '@/lib/inventory-api'
import { operationalWarehouses } from '@/lib/wms-warehouse'
import { cn } from '@/lib/utils'
import { px } from '@/pages/products/products-shared'

type VariantDraft = {
  title: string
  sku: string
  barcode: string
  price: string
  cost: string
  stock: Record<string, string>
}

const NEW_VARIANT: VariantDraft = { title: '', sku: '', barcode: '', price: '', cost: '', stock: {} }

export function CreateProductDialog({
  open,
  onOpenChange,
  token,
  initial,
  onCreated,
  onError,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  token: string | null
  initial?: { title?: string; sku?: string }
  onCreated: (productId: string) => void
  onError: (message: string) => void
}) {
  const { t } = useI18n()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-4 max-w-2xl">
        <DialogHeader className="px-5 pt-5">
          <DialogTitle>{t('products.create.title')}</DialogTitle>
          <DialogDescription>{t('products.create.desc')}</DialogDescription>
        </DialogHeader>
        {open ? (
          <CreateProductForm
            token={token}
            initial={initial}
            onCreated={onCreated}
            onError={onError}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function CreateProductForm({
  token,
  initial,
  onCreated,
  onError,
  onClose,
}: {
  token: string | null
  initial?: { title?: string; sku?: string }
  onCreated: (productId: string) => void
  onError: (message: string) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const [title, setTitle] = useState(initial?.title ?? '')
  const [description, setDescription] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [variants, setVariants] = useState<VariantDraft[]>([
    { ...NEW_VARIANT, sku: initial?.sku ?? '' },
  ])
  const [categories, setCategories] = useState<CategoryRow[]>([])
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetchCategories(token)
      .then((rows) => {
        if (!cancelled) setCategories(rows.filter((c) => !c.archivedAt))
      })
      .catch(() => undefined)
    fetchWarehouses(token)
      .then((rows) => {
        if (!cancelled) setWarehouses(operationalWarehouses(rows).filter((w) => !w.archivedAt))
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [token])

  async function submit() {
    if (!token) return
    const payloadVariants = variants
      .filter((v) => v.sku.trim())
      .map((v) => ({
        title: v.title.trim() || MANUAL_DEFAULT_VARIANT_TITLE,
        sku: v.sku.trim(),
        barcode: v.barcode.trim() || undefined,
        price: v.price.trim() ? Number(v.price.replace(',', '.')) : undefined,
        cost: v.cost.trim() ? Number(v.cost.replace(',', '.')) : undefined,
        stock: Object.entries(v.stock)
          .map(([warehouseId, qty]) => ({ warehouseId, qty: Math.max(0, Math.floor(Number(qty) || 0)) }))
          .filter((s) => s.qty > 0),
      }))
    if (!title.trim() || payloadVariants.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const res = await createProduct(token, {
        title: title.trim(),
        description: description.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
        categoryId: categoryId || null,
        variants: payloadVariants,
      })
      onCreated(res.id)
      onClose()
    } catch (e) {
      const msg = e instanceof Error ? e.message : t('common.error')
      setError(msg)
      onError(msg)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="max-h-[62vh] space-y-4 overflow-y-auto px-5 py-2">
        <div>
          <label className={px.label} htmlFor="cp-name">{t('products.create.name')}</label>
          <input
            id="cp-name"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={px.input}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className={px.label} htmlFor="cp-image">{t('products.create.image')}</label>
            <input
              id="cp-image"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              className={px.input}
              dir="ltr"
            />
          </div>
          <div>
            <label className={px.label} htmlFor="cp-category">{t('products.create.category')}</label>
            <select
              id="cp-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={cn(px.select, 'w-full')}
            >
              <option value="">{t('products.create.noCategory')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className={px.label} htmlFor="cp-desc">{t('products.create.description')}</label>
          <textarea
            id="cp-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={cn(px.input, 'h-auto py-2')}
            rows={2}
          />
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-50">
              {t('products.create.variants')}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setVariants((prev) => [...prev, { ...NEW_VARIANT }])}
            >
              <Plus className="size-3.5" />
              {t('products.create.addVariant')}
            </Button>
          </div>
          {variants.map((v, idx) => (
            <div
              key={idx}
              className="space-y-3 rounded-lg border border-neutral-200 p-3 dark:border-neutral-700"
            >
              <div className="flex items-center gap-2">
                <input
                  value={v.title}
                  onChange={(e) =>
                    setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)))
                  }
                  placeholder={t('products.create.variantTitle')}
                  className={cn(px.input, 'flex-1')}
                  aria-label={t('products.create.variantTitle')}
                />
                {variants.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={t('common.delete')}
                    onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <X className="size-4" />
                  </Button>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <input
                  value={v.sku}
                  onChange={(e) =>
                    setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)))
                  }
                  placeholder={t('products.create.sku')}
                  className={px.input}
                  aria-label={t('products.create.sku')}
                  dir="ltr"
                />
                <input
                  value={v.barcode}
                  onChange={(e) =>
                    setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, barcode: e.target.value } : x)))
                  }
                  placeholder={t('products.create.barcode')}
                  className={px.input}
                  aria-label={t('products.create.barcode')}
                  dir="ltr"
                />
                <input
                  value={v.price}
                  onChange={(e) =>
                    setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, price: e.target.value } : x)))
                  }
                  placeholder={t('products.create.price')}
                  className={px.input}
                  inputMode="decimal"
                  aria-label={t('products.create.price')}
                />
                <input
                  value={v.cost}
                  onChange={(e) =>
                    setVariants((prev) => prev.map((x, i) => (i === idx ? { ...x, cost: e.target.value } : x)))
                  }
                  placeholder={t('products.create.cost')}
                  className={px.input}
                  inputMode="decimal"
                  aria-label={t('products.create.cost')}
                />
              </div>
              {warehouses.length ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  {warehouses.map((w) => (
                    <label
                      key={w.id}
                      className="flex items-center justify-between gap-2 text-[12px] text-neutral-600 dark:text-neutral-300"
                    >
                      <span className="truncate">
                        {t('products.create.stock')} · {w.name}
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={v.stock[w.id] ?? ''}
                        onChange={(e) =>
                          setVariants((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, stock: { ...x.stock, [w.id]: e.target.value } } : x,
                            ),
                          )
                        }
                        className={cn(px.input, 'w-20')}
                        aria-label={`${t('products.create.stock')} ${w.name}`}
                      />
                    </label>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>

        {error ? <p className="text-[12px] text-red-600 dark:text-red-300">{error}</p> : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onClose}>
          {t('common.cancel')}
        </Button>
        <Button
          type="button"
          disabled={busy || !title.trim() || variants.every((v) => !v.sku.trim())}
          onClick={() => void submit()}
          loading={busy}
        >
          {t('products.create.submit')}
        </Button>
      </DialogFooter>
    </>
  )
}
