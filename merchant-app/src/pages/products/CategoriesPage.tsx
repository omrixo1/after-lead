import { useEffect, useMemo, useState } from 'react'
import { FolderTree, Pencil, Plus, RotateCcw, Trash2, Upload } from 'lucide-react'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalFieldLabel,
  ModalFooter,
  ModalHeader,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DropdownMenuItem, RowActions } from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import {
  archiveCategory,
  createCategory,
  fetchCategories,
  importCategoriesFromShopify,
  restoreCategory,
  updateCategory,
  type CategoryRow,
} from '@/lib/inventory-api'
import { IndexTable as DataTable, DataTableIdentity, type DataTableColumn } from '@afterlead/ui'
import { cn } from '@/lib/utils'
import {
  ProductsKpis,
  ProductsPageHeader,
  ProductsToast,
} from '@/pages/products/products-new-ui'
import { px, useProductsToast } from '@/pages/products/products-shared'

type FormState = {
  id: string | null
  name: string
  parentId: string
  imageUrl: string
}

const EMPTY_FORM: FormState = { id: null, name: '', parentId: '', imageUrl: '' }

export function CategoriesPage() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { toast, showSuccess, showError, dismiss } = useProductsToast()
  const [rows, setRows] = useState<CategoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [form, setForm] = useState<FormState | null>(null)
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)

  useEffect(() => {
    if (!token) return
    let cancelled = false
    fetchCategories(token)
      .then((data) => {
        if (!cancelled) setRows(data)
      })
      .catch((e: Error) => {
        if (!cancelled) showError(e.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token, showError])

  const reload = async () => {
    if (!token) return
    try {
      setRows(await fetchCategories(token))
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    }
  }

  const kpis = useMemo(
    () => ({
      total: rows.length,
      active: rows.filter((r) => !r.archivedAt).length,
      archived: rows.filter((r) => r.archivedAt).length,
    }),
    [rows],
  )

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return rows.filter((r) => {
      if (!showArchived && r.archivedAt) return false
      if (needle && !r.name.toLowerCase().includes(needle)) return false
      return true
    })
  }, [rows, q, showArchived])

  const parentOptions = useMemo(
    () =>
      rows.filter(
        (r) => !r.archivedAt && r.id !== form?.id,
      ),
    [rows, form?.id],
  )

  async function submitForm() {
    if (!token || !form || !form.name.trim()) return
    setSaving(true)
    try {
      const payload = {
        name: form.name.trim(),
        parentId: form.parentId || null,
        imageUrl: form.imageUrl.trim() || null,
      }
      if (form.id) {
        await updateCategory(token, form.id, payload)
      } else {
        await createCategory(token, payload)
      }
      showSuccess(t('products.categories.saved'))
      setForm(null)
      await reload()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setSaving(false)
    }
  }

  async function toggleArchive(row: CategoryRow) {
    if (!token) return
    setBusyId(row.id)
    try {
      if (row.archivedAt) {
        await restoreCategory(token, row.id)
        showSuccess(t('products.categories.restoredMsg'))
      } else {
        await archiveCategory(token, row.id)
        showSuccess(t('products.categories.archivedMsg'))
      }
      await reload()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setBusyId(null)
    }
  }

  const columns = useMemo<Array<DataTableColumn<CategoryRow>>>(
    () => [
      {
        id: 'name',
        header: t('products.categories.col.name'),
        primary: true,
        sortValue: (r) => r.name,
        cell: (r) => (
          <DataTableIdentity
            name={
              <span className={cn(r.archivedAt && 'text-neutral-400 line-through dark:text-neutral-500')}>
                {r.name}
              </span>
            }
            imageUrl={r.imageUrl}
            avatar={
              !r.imageUrl ? (
                <span className="size-full rounded-md bg-neutral-100 dark:bg-neutral-800" />
              ) : undefined
            }
          />
        ),
      },
      {
        id: 'parent',
        header: t('products.categories.col.parent'),
        sortValue: (r) => r.parentName ?? '',
        cell: (r) => r.parentName ?? '—',
      },
      {
        id: 'products',
        header: t('products.categories.col.products'),
        align: 'end',
        sortValue: (r) => r.productsCount,
        cell: (r) => r.productsCount,
      },
      {
        id: 'status',
        header: t('products.categories.col.status'),
        cell: (r) => (
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-body-xs',
              r.archivedAt
                ? 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300'
                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
            )}
          >
            {r.archivedAt
              ? t('products.categories.status.archived')
              : t('products.categories.status.active')}
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        secondary: false,
        className: 'w-12',
        cell: (r) => (
          <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <RowActions label={r.name} disabled={busyId === r.id}>
              <DropdownMenuItem
                onSelect={() =>
                  setForm({
                    id: r.id,
                    name: r.name,
                    parentId: r.parentId ?? '',
                    imageUrl: r.imageUrl ?? '',
                  })
                }
              >
                <Pencil className="size-3.5" />
                {t('products.categories.action.edit')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void toggleArchive(r)}>
                {r.archivedAt ? <RotateCcw className="size-3.5" /> : <Trash2 className="size-3.5" />}
                {r.archivedAt
                  ? t('products.categories.action.restore')
                  : t('products.categories.action.archive')}
              </DropdownMenuItem>
            </RowActions>
          </span>
        ),
      },
    ],
    [t, busyId],
  )

  async function runShopifyImport() {
    if (!token) return
    setImporting(true)
    try {
      const res = await importCategoriesFromShopify(token)
      showSuccess(
        t('products.categories.imported', {
          created: res.totalCreated,
          existing: res.totalExisting,
        }),
      )
      await reload()
    } catch (e) {
      showError(e instanceof Error ? e.message : t('common.error'))
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className={px.page}>
      <ProductsPageHeader
        title={t('products.categories.title')}
        description={t('products.categories.subtitle')}
        action={
          <>
            <Button type="button" variant="secondary" size="sm" onClick={() => void runShopifyImport()} loading={importing}>
              <Upload className="size-3.5" />
              {t('products.categories.importShopify')}
            </Button>
            <Button type="button" size="sm" onClick={() => setForm(EMPTY_FORM)}>
              <Plus className="size-3.5" />
              {t('products.categories.new')}
            </Button>
          </>
        }
      />

      <ProductsKpis
        items={[
          { key: 'total', label: t('products.categories.kpi.total'), value: kpis.total },
          { key: 'active', label: t('products.categories.kpi.active'), value: kpis.active },
          { key: 'archived', label: t('products.categories.kpi.archived'), value: kpis.archived },
        ]}
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="search"
          name="app-search"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('products.categories.search')}
          className={cn(px.input, 'max-w-xs')}
          aria-label={t('products.categories.search')}
        />
        <label className="flex items-center gap-2 text-label text-neutral-600 dark:text-neutral-300">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="size-4 accent-neutral-900 dark:accent-white"
          />
          {t('products.categories.kpi.archived')}
        </label>
      </div>

      <DataTable
        rows={visible}
        columns={columns}
        rowKey={(r) => r.id}
        loading={loading}
        pageSize={50}
        emptyTitle={t('products.categories.empty')}
        aria-label={t('products.categories.title')}
      />

      <Modal open={form !== null} onOpenChange={(open) => { if (!open) setForm(null) }}>
        <ModalContent size="md">
          <ModalHeader
            icon={<FolderTree className="size-4" strokeWidth={2} />}
            title={form?.id ? t('products.categories.action.edit') : t('products.categories.new')}
            description={t('products.categories.formDesc')}
            onClose={() => setForm(null)}
          />
          <ModalBody>
            <div>
              <ModalFieldLabel htmlFor="cat-name">{t('products.categories.form.name')}</ModalFieldLabel>
              <input
                id="cat-name"
                value={form?.name ?? ''}
                onChange={(e) => setForm((f) => (f ? { ...f, name: e.target.value } : f))}
                className={px.input}
              />
            </div>
            <div>
              <ModalFieldLabel>{t('products.categories.form.parent')}</ModalFieldLabel>
              <Select
                value={form?.parentId || '__none__'}
                onValueChange={(v) => setForm((f) => (f ? { ...f, parentId: v === '__none__' ? '' : v } : f))}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t('products.categories.form.noParent')}</SelectItem>
                  {parentOptions.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <ModalFieldLabel htmlFor="cat-image">{t('products.categories.form.image')}</ModalFieldLabel>
              <input
                id="cat-image"
                value={form?.imageUrl ?? ''}
                onChange={(e) => setForm((f) => (f ? { ...f, imageUrl: e.target.value } : f))}
                className={px.input}
                dir="ltr"
              />
            </div>
          </ModalBody>
          <ModalFooter
            cancelLabel={t('common.cancel')}
            onCancel={() => setForm(null)}
            confirmLabel={form?.id ? t('products.categories.save') : t('products.categories.createAction')}
            confirmDisabled={saving || !form?.name.trim()}
            confirmLoading={saving}
            onConfirm={() => void submitForm()}
          />
        </ModalContent>
      </Modal>

      <ProductsToast toast={toast} onDismiss={dismiss} />
    </div>
  )
}
