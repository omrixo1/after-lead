import { useEffect, useState } from 'react'
import { Package, Plus, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dropzone,
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldHelp,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
  type DropzoneValue,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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
  stock: string
}

const NEW_VARIANT: VariantDraft = { title: '', sku: '', barcode: '', price: '', cost: '', stock: '0' }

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
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent size="md">
        <ModalHeader
          icon={<Package className="size-4" strokeWidth={2} />}
          title={t('products.create.title')}
          description={t('products.create.desc')}
          onClose={() => onOpenChange(false)}
        />
        {open ? (
          <CreateProductForm
            token={token}
            initial={initial}
            onCreated={onCreated}
            onError={onError}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </ModalContent>
    </Modal>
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
  const [image, setImage] = useState<DropzoneValue | null>(
    null,
  )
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

  async function resolveImageUrl(): Promise<string | undefined> {
    if (!image) return undefined
    if (image.kind === 'url') return image.url.trim() || undefined
    return await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : undefined)
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(image.file)
    })
  }

  async function submit() {
    if (!token) return
    const defaultWh = warehouses[0]?.id
    const payloadVariants = variants
      .filter((v) => v.sku.trim())
      .map((v) => {
        const qty = Math.max(0, Math.floor(Number(v.stock) || 0))
        return {
          title: v.title.trim() || MANUAL_DEFAULT_VARIANT_TITLE,
          sku: v.sku.trim(),
          barcode: v.barcode.trim() || undefined,
          price: v.price.trim() ? Number(v.price.replace(',', '.')) : undefined,
          cost: v.cost.trim() ? Number(v.cost.replace(',', '.')) : undefined,
          stock:
            defaultWh && qty > 0
              ? [{ warehouseId: defaultWh, qty }]
              : [],
        }
      })
    if (!title.trim() || payloadVariants.length === 0) return
    setBusy(true)
    setError(null)
    try {
      const imageUrl = await resolveImageUrl()
      const res = await createProduct(token, {
        title: title.trim(),
        description: description.trim() || undefined,
        imageUrl,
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
      <ModalBody>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <ModalFieldLabel htmlFor="cp-name">{t('products.create.name')}</ModalFieldLabel>
            <input
              id="cp-name"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={px.input}
            />
          </div>
          <div>
            <ModalFieldLabel>{t('products.create.category')}</ModalFieldLabel>
            <Select
              value={categoryId || '__none__'}
              onValueChange={(v) => setCategoryId(v === '__none__' ? '' : v)}
            >
              <SelectTrigger className="h-9 w-full">
                <SelectValue placeholder={t('products.create.noCategory')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">{t('products.create.noCategory')}</SelectItem>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div>
          <ModalFieldLabel optional optionalLabel={`(${t('address.optional')})`}>
            {t('products.create.image')}
          </ModalFieldLabel>
          <Dropzone
            value={image}
            onChange={setImage}
            title={t('products.create.addImage')}
            hint={t('products.create.imageHint')}
            pasteUrlLabel={t('products.create.pasteUrl')}
          />
        </div>

        <div>
          <ModalFieldLabel optional optionalLabel={`(${t('address.optional')})`} htmlFor="cp-desc">
            {t('products.create.description')}
          </ModalFieldLabel>
          <textarea
            id="cp-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={cn(px.input, 'h-auto py-2')}
            rows={2}
          />
        </div>

        <div className="space-y-2.5 border-t border-neutral-200 pt-3.5 dark:border-[#222227]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-50">
              {t('products.create.variants')}
            </h3>
            <Button
              type="button"
              variant="ghost"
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
              className="space-y-2.5 rounded-[10px] border border-neutral-200 p-3 dark:border-[#222227]"
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <ModalFieldLabel>{t('products.create.variantTitle')}</ModalFieldLabel>
                  <input
                    value={v.title}
                    onChange={(e) =>
                      setVariants((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)),
                      )
                    }
                    placeholder={t('products.create.defaultVariant')}
                    className={px.input}
                  />
                </div>
                {variants.length > 1 ? (
                  <button
                    type="button"
                    className="mt-6 rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-white/10"
                    aria-label={t('common.delete')}
                    onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <X className="size-4" />
                  </button>
                ) : null}
              </div>
              {/* 2 rows so labels fit at 1024 / md modal (~600px) without overlapping. */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="min-w-0">
                    <ModalFieldLabel>{t('products.create.sku')}</ModalFieldLabel>
                    <input
                      value={v.sku}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)),
                        )
                      }
                      className={px.input}
                      dir="ltr"
                    />
                  </div>
                  <div className="min-w-0">
                    <ModalFieldLabel optional optionalLabel={`(${t('address.optional')})`}>
                      {t('products.create.barcode')}
                    </ModalFieldLabel>
                    <input
                      value={v.barcode}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, barcode: e.target.value } : x)),
                        )
                      }
                      className={px.input}
                      dir="ltr"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="min-w-0">
                    <ModalFieldLabel>{t('products.create.price')}</ModalFieldLabel>
                    <input
                      value={v.price}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, price: e.target.value } : x)),
                        )
                      }
                      className={px.input}
                      inputMode="decimal"
                    />
                  </div>
                  <div className="min-w-0">
                    <ModalFieldLabel optional optionalLabel={`(${t('address.optional')})`}>
                      {t('products.create.cost')}
                    </ModalFieldLabel>
                    <input
                      value={v.cost}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, cost: e.target.value } : x)),
                        )
                      }
                      className={px.input}
                      inputMode="decimal"
                    />
                  </div>
                  <div className="min-w-0">
                    <ModalFieldLabel>{t('products.create.stock')}</ModalFieldLabel>
                    <input
                      type="number"
                      min={0}
                      value={v.stock}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, stock: e.target.value } : x)),
                        )
                      }
                      className={px.input}
                    />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {error ? <ModalFieldHelp error>{error}</ModalFieldHelp> : null}
      </ModalBody>
      <ModalFooter
        hint={t('products.create.requiredHint')}
        cancelLabel={t('common.cancel')}
        onCancel={onClose}
        confirmLabel={t('products.create.submit')}
        confirmDisabled={busy || !title.trim() || variants.every((v) => !v.sku.trim())}
        confirmLoading={busy}
        onConfirm={() => void submit()}
      />
    </>
  )
}
