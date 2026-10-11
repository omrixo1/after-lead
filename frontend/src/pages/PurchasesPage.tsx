import {
  ChevronDown,
  Columns2,
  Download,
  FileSpreadsheet,
  FileText,
  ListFilter,
  Loader2,
  MoreHorizontal,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  UserRound,
  X,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useOutletContext } from 'react-router-dom'

import { useAuth } from '@/auth/auth-context'
import type { AppLayoutOutletContext } from '@/components/layout/AppLayout'
import { CodPeriodRangePicker } from '@/components/cod-period-range-picker'
import { ErpPageToolbar } from '@/components/erp/ErpPageToolbar'
import { PurchaseExpenseFormFields } from '@/components/purchases/purchase-expense-form-fields'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { PageLogoLoader } from '@/components/shared/after-lead-loading'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { ApiError } from '@/lib/api'
import { academyPrimaryToolbarButtonClass } from '@/lib/academy-ui'
import {
  TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS,
  TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS,
  TOOLBAR_FILTER_PILL_ICON_CLASS,
  toolbarFilterPillClass,
} from '@/lib/toolbar-dropdown-ui'
import {
  createWorkPurchase,
  deleteWorkPurchase,
  fetchWorkPurchaseReceiptBlob,
  updateWorkPurchase,
  type WorkPurchaseRow,
} from '@/lib/work-purchases-api'
import {
  flattenWorkPurchasesPages,
  patchWorkPurchaseInCache,
  prependWorkPurchaseInCache,
  removeWorkPurchaseFromCache,
  useWorkPurchases,
} from '@/lib/work-purchases-queries'
import { cn } from '@/lib/utils'

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

function toDatetimeLocalValue(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function formatSpent(iso: string) {
  try {
    return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(
      new Date(iso),
    )
  } catch {
    return iso
  }
}

function formatTnd(n: number) {
  return `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(n)} TND`
}

function escHtml(s: string) {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function toLocalYmd(iso: string): string {
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
  } catch {
    return ''
  }
}

function spentAtInPeriod(iso: string, fromYmd: string, toYmd: string): boolean {
  const f = fromYmd.trim()
  const t = toYmd.trim()
  if (!f && !t) return true
  const ymd = toLocalYmd(iso)
  if (!ymd) return true
  if (f && ymd < f) return false
  if (t && ymd > t) return false
  return true
}

type ReceiptFilter = 'all' | 'with' | 'without'

type PurColId = 'employee' | 'motive' | 'description' | 'spent' | 'amount' | 'receipt' | 'actions'

const PUR_COL_META: Record<PurColId, { label: string }> = {
  employee: { label: 'Employé' },
  motive: { label: 'Motif' },
  description: { label: 'Description' },
  spent: { label: 'Date & heure' },
  amount: { label: 'Montant' },
  receipt: { label: 'Reçu' },
  actions: { label: 'Actions' },
}

const PURCHASES_TOOLBAR_LABEL = 'Achats — filtres et actions'

function receiptFilterTriggerLabel(value: ReceiptFilter): string {
  if (value === 'all') return 'Reçu'
  if (value === 'with') return 'Avec reçu'
  return 'Sans reçu'
}

const EMPLOYEE_FILTER_ALL = '__all__'

type EmployeeFilterOption = { userId: string; label: string; email: string }

function employeeFilterTriggerLabel(selectedUserId: string, options: EmployeeFilterOption[]): string {
  if (selectedUserId === EMPLOYEE_FILTER_ALL) return 'Employé'
  const o = options.find((x) => x.userId === selectedUserId)
  if (!o) return 'Employé'
  const short = o.label.length > 22 ? `${o.label.slice(0, 22)}…` : o.label
  return short
}

function rowMatchesSearch(r: WorkPurchaseRow, query: string, superUser: boolean): boolean {
  const raw = query.trim().toLowerCase()
  if (!raw) return true
  const tokens = raw.split(/\s+/).filter(Boolean)
  const chunks: string[] = [
    r.motive,
    r.description ?? '',
    formatSpent(r.spentAt),
    String(r.amountTnd),
    formatTnd(r.amountTnd),
  ]
  if (superUser) {
    chunks.push(r.employeeEmail ?? '', r.employeeFullName ?? '')
  }
  const hay = chunks.join('\n').toLowerCase()
  return tokens.every((tok) => hay.includes(tok))
}

function printPurchase(row: WorkPurchaseRow, isSuper: boolean) {
  const w = window.open('', '_blank', 'noopener,noreferrer')
  if (!w) return
  const empBlock =
    isSuper && (row.employeeEmail || row.employeeFullName)
      ? `<p><strong>Employé :</strong> ${escHtml(row.employeeFullName?.trim() || '—')}<br/><span style="font-size:12px;color:#444">${escHtml(row.employeeEmail ?? '')}</span></p>`
      : ''
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"/><title>Dépense</title>
<style>body{font-family:system-ui,sans-serif;padding:24px;max-width:640px;margin:0 auto;color:#111}h1{font-size:18px}dl{display:grid;grid-template-columns:140px 1fr;gap:6px 12px;font-size:14px}dt{font-weight:600;color:#555}dd{margin:0}</style></head><body>
<h1>Dépense professionnelle</h1>
${empBlock}
<dl><dt>Motif</dt><dd>${escHtml(row.motive)}</dd>
<dt>Description</dt><dd>${escHtml(row.description?.trim() || '—')}</dd>
<dt>Date</dt><dd>${escHtml(formatSpent(row.spentAt))}</dd>
<dt>Montant</dt><dd>${escHtml(formatTnd(row.amountTnd))}</dd>
<dt>Reçu</dt><dd>${row.receiptAvailable ? 'Oui' : 'Non'}</dd></dl>
<p style="margin-top:32px;font-size:12px;color:#666">Imprimé le ${escHtml(new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date()))}</p>
</body></html>`
  w.document.write(html)
  w.document.close()
  w.focus()
  setTimeout(() => {
    w.print()
    w.close()
  }, 200)
}

function printPurchasesList(list: WorkPurchaseRow[], isSuper: boolean): boolean {
  if (list.length === 0) return false
  const w = window.open('', '_blank', 'noopener,noreferrer')
  if (!w) return false
  const headCols = isSuper
    ? '<th>Employé</th><th>Email</th><th>Motif</th><th>Description</th><th>Date</th><th>Montant</th><th>Reçu</th>'
    : '<th>Motif</th><th>Description</th><th>Date</th><th>Montant</th><th>Reçu</th>'
  const rowsHtml = list
    .map((r) => {
      const rec = r.receiptAvailable ? 'Oui' : 'Non'
      if (isSuper) {
        return `<tr><td>${escHtml(r.employeeFullName?.trim() || '—')}</td><td>${escHtml(r.employeeEmail ?? '')}</td><td>${escHtml(r.motive)}</td><td>${escHtml(r.description?.trim() || '—')}</td><td>${escHtml(formatSpent(r.spentAt))}</td><td>${escHtml(formatTnd(Number.isFinite(Number(r.amountTnd)) ? Number(r.amountTnd) : 0))}</td><td>${rec}</td></tr>`
      }
      return `<tr><td>${escHtml(r.motive)}</td><td>${escHtml(r.description?.trim() || '—')}</td><td>${escHtml(formatSpent(r.spentAt))}</td><td>${escHtml(formatTnd(Number.isFinite(Number(r.amountTnd)) ? Number(r.amountTnd) : 0))}</td><td>${rec}</td></tr>`
    })
    .join('')
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"/><title>Liste des dépenses</title>
<style>body{font-family:system-ui,sans-serif;padding:24px;color:#111}h1{font-size:18px}table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid #ccc;padding:8px;text-align:left}th{background:#f4f4f5}</style></head><body>
<h1>Dépenses (${list.length})</h1>
<table><thead><tr>${headCols}</tr></thead><tbody>${rowsHtml}</tbody></table>
<p style="margin-top:24px;font-size:12px;color:#666">Imprimé le ${escHtml(new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date()))}</p>
</body></html>`
  w.document.write(html)
  w.document.close()
  w.focus()
  setTimeout(() => {
    w.print()
    w.close()
  }, 200)
  return true
}

type PurchasesTableRowProps = {
  row: WorkPurchaseRow
  isSuper: boolean
  hiddenCols: Set<PurColId>
  busy: boolean
  selected: boolean
  onToggleSelect: (id: string) => void
  onOpenReceipt: (row: WorkPurchaseRow) => void
  onEdit: (row: WorkPurchaseRow) => void
  onDelete: (id: string) => void
  onPrint: (row: WorkPurchaseRow) => void
}

const PurchasesTableRow = memo(function PurchasesTableRow({
  row: r,
  isSuper,
  hiddenCols,
  busy,
  selected,
  onToggleSelect,
  onOpenReceipt,
  onEdit,
  onDelete,
  onPrint,
}: PurchasesTableRowProps) {
  return (
    <TableRow>
      <TableCell className="w-10 align-middle">
        <input
          type="checkbox"
          aria-label={`Selectionner la depense ${r.id}`}
          data-row-select="true"
          className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
          checked={selected}
          onChange={() => onToggleSelect(r.id)}
        />
      </TableCell>
      {isSuper && !hiddenCols.has('employee') ? (
        <TableCell className="whitespace-nowrap text-sm">
          <span className="font-medium">{r.employeeFullName?.trim() || '—'}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">{r.employeeEmail ?? ''}</span>
        </TableCell>
      ) : null}
      {!hiddenCols.has('motive') ? (
        <TableCell className="max-w-[200px] text-sm font-medium">{r.motive}</TableCell>
      ) : null}
      {!hiddenCols.has('description') ? (
        <TableCell className="max-w-[216px] truncate text-xs text-muted-foreground">
          {r.description?.trim() || '—'}
        </TableCell>
      ) : null}
      {!hiddenCols.has('spent') ? (
        <TableCell className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
          {formatSpent(r.spentAt)}
        </TableCell>
      ) : null}
      {!hiddenCols.has('amount') ? (
        <TableCell className="text-right text-sm tabular-nums">{formatTnd(r.amountTnd)}</TableCell>
      ) : null}
      {!hiddenCols.has('receipt') ? (
        <TableCell>
          {r.receiptAvailable ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 rounded-md text-xs"
              disabled={busy}
              onClick={() => onOpenReceipt(r)}
            >
              <Receipt className="size-3.5" aria-hidden />
              Voir
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
        </TableCell>
      ) : null}
      {isSuper && !hiddenCols.has('actions') ? (
        <TableCell className="text-right">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 rounded-md"
                disabled={busy}
                aria-label="Actions"
              >
                <MoreHorizontal className="size-4" aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[160px]">
              <DropdownMenuItem onSelect={() => onEdit(r)}>Modifier</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onPrint(r)}>
                <Printer className="size-4 opacity-70" aria-hidden />
                Imprimer
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => void onDelete(r.id)}>
                Supprimer
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </TableCell>
      ) : null}
    </TableRow>
  )
})

export function PurchasesPage() {
  const { token, user } = useAuth()
  const queryClient = useQueryClient()
  const { setPageHeaderEnd } = useOutletContext<AppLayoutOutletContext>()
  const isSuper = Boolean(user?.isSuperAdmin)
  const modalId = useId()
  const printModalId = useId()
  const purchasesQuery = useWorkPurchases(token)
  const rows = flattenWorkPurchasesPages(purchasesQuery.data)
  const purchasesTotal = purchasesQuery.data?.pages[0]?.total ?? rows.length
  const loading = purchasesQuery.isPending
  const isRefreshing = purchasesQuery.isFetching && !purchasesQuery.isPending
  const canLoadMore = Boolean(purchasesQuery.hasNextPage)
  const [error, setError] = useState<string | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create')
  const [editId, setEditId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [motive, setMotive] = useState('')
  const [description, setDescription] = useState('')
  const [spentLocal, setSpentLocal] = useState(() => toDatetimeLocalValue(new Date()))
  const [amount, setAmount] = useState('')
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptPreview, setReceiptPreview] = useState<{ url: string } | null>(null)
  const receiptInputRef = useRef<HTMLInputElement>(null)

  const receiptThumbUrl = useMemo(() => {
    if (!receiptFile?.type.startsWith('image/')) return null
    return URL.createObjectURL(receiptFile)
  }, [receiptFile])

  useEffect(() => {
    return () => {
      if (receiptThumbUrl) URL.revokeObjectURL(receiptThumbUrl)
    }
  }, [receiptThumbUrl])
  const [searchQuery, setSearchQuery] = useState('')
  const [periodFrom, setPeriodFrom] = useState('')
  const [periodTo, setPeriodTo] = useState('')
  const [receiptFilter, setReceiptFilter] = useState<ReceiptFilter>('all')
  const [employeeUserId, setEmployeeUserId] = useState<string>(EMPLOYEE_FILTER_ALL)
  const [hiddenCols, setHiddenCols] = useState<Set<PurColId>>(() => new Set())
  const [printModalOpen, setPrintModalOpen] = useState(false)
  const [printScope, setPrintScope] = useState<'all' | 'period'>('all')
  const [printModalFrom, setPrintModalFrom] = useState('')
  const [printModalTo, setPrintModalTo] = useState('')
  const [printModalError, setPrintModalError] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
  const purchasesTableScrollRef = useRef<HTMLDivElement | null>(null)

  const listError = purchasesQuery.isError
    ? purchasesQuery.error instanceof ApiError
      ? purchasesQuery.error.message
      : 'Impossible de charger les achats.'
    : null
  const displayError = error ?? listError

  const columnMenuOrder = useMemo((): PurColId[] => {
    const base: PurColId[] = ['motive', 'description', 'spent', 'amount', 'receipt']
    if (isSuper) return ['employee', ...base, 'actions']
    return base
  }, [isSuper])

  const employeeFilterOptions = useMemo((): EmployeeFilterOption[] => {
    const m = new Map<string, EmployeeFilterOption>()
    for (const r of rows) {
      const email = (r.employeeEmail ?? '').trim()
      const name = (r.employeeFullName ?? '').trim()
      const label = name || email || r.userId
      if (!m.has(r.userId)) {
        m.set(r.userId, { userId: r.userId, label, email })
      }
    }
    return [...m.values()].sort((a, b) => a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' }))
  }, [rows])

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (!rowMatchesSearch(r, searchQuery, isSuper)) return false
      if (!spentAtInPeriod(r.spentAt, periodFrom, periodTo)) return false
      if (receiptFilter === 'with' && !r.receiptAvailable) return false
      if (receiptFilter === 'without' && r.receiptAvailable) return false
      if (isSuper && employeeUserId !== EMPLOYEE_FILTER_ALL && r.userId !== employeeUserId) return false
      return true
    })
  }, [rows, searchQuery, periodFrom, periodTo, receiptFilter, employeeUserId, isSuper])

  const visibleDataColCount = useMemo(() => {
    const dataIds: PurColId[] = isSuper
      ? ['employee', 'motive', 'description', 'spent', 'amount', 'receipt']
      : ['motive', 'description', 'spent', 'amount', 'receipt']
    return dataIds.filter((id) => !hiddenCols.has(id)).length
  }, [hiddenCols, isSuper])

  const purchasesColSpan = 1 + visibleDataColCount + (isSuper && !hiddenCols.has('actions') ? 1 : 0)

  const purchasesVirtualizer = useVirtualizer({
    count: filteredRows.length,
    getScrollElement: () => purchasesTableScrollRef.current,
    estimateSize: () => 49,
    overscan: 10,
  })
  const purchasesVirtualRows = purchasesVirtualizer.getVirtualItems()
  const purchasesPaddingTop = purchasesVirtualRows[0]?.start ?? 0
  const purchasesPaddingBottom =
    purchasesVirtualRows.length > 0
      ? Math.max(
          0,
          purchasesVirtualizer.getTotalSize() - purchasesVirtualRows[purchasesVirtualRows.length - 1]!.end,
        )
      : 0

  const allFilteredSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selectedIds.has(r.id))
  const selectedCount = selectedIds.size

  useEffect(() => {
    const el = purchasesTableScrollRef.current
    if (!el || !canLoadMore || purchasesQuery.isFetchingNextPage) return
    const onScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = el
      if (scrollTop + clientHeight < scrollHeight - 120) return
      if (purchasesQuery.isFetchingNextPage || !purchasesQuery.hasNextPage) return
      void purchasesQuery.fetchNextPage()
    }
    onScroll()
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [
    canLoadMore,
    filteredRows.length,
    purchasesQuery.fetchNextPage,
    purchasesQuery.hasNextPage,
    purchasesQuery.isFetchingNextPage,
  ])

  useEffect(() => {
    if (!canLoadMore || purchasesQuery.isFetchingNextPage) return
    const items = purchasesVirtualizer.getVirtualItems()
    if (items.length === 0) return
    const last = items[items.length - 1]!
    if (last.index >= filteredRows.length - 4) {
      void purchasesQuery.fetchNextPage()
    }
  }, [
    canLoadMore,
    filteredRows.length,
    purchasesQuery.fetchNextPage,
    purchasesQuery.isFetchingNextPage,
    purchasesVirtualizer,
    purchasesVirtualRows,
  ])

  const togglePurchaseSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handleSelectAllPurchases = useCallback(
    (checked: boolean) => {
      setSelectedIds((prev) => {
        const next = new Set(prev)
        for (const r of filteredRows) {
          if (checked) next.add(r.id)
          else next.delete(r.id)
        }
        return next
      })
    },
    [filteredRows],
  )

  function setColHidden(id: PurColId, hidden: boolean) {
    setHiddenCols((prev) => {
      const next = new Set(prev)
      if (hidden) {
        const dataIds: PurColId[] = isSuper
          ? ['employee', 'motive', 'description', 'spent', 'amount', 'receipt']
          : ['motive', 'description', 'spent', 'amount', 'receipt']
        const currentlyVisible = dataIds.filter((c) => !next.has(c)).length
        if (dataIds.includes(id) && !next.has(id) && currentlyVisible <= 1) {
          return prev
        }
        next.add(id)
      } else {
        next.delete(id)
      }
      return next
    })
  }

  function resetPurchaseForm() {
    setFormOpen(false)
    setFormMode('create')
    setEditId(null)
    setFormError(null)
    setMotive('')
    setDescription('')
    setSpentLocal(toDatetimeLocalValue(new Date()))
    setAmount('')
    setReceiptFile(null)
  }

  function closeForm() {
    if (busy) return
    resetPurchaseForm()
  }

  const openCreateModal = useCallback(() => {
    setFormMode('create')
    setEditId(null)
    setFormError(null)
    setMotive('')
    setDescription('')
    setSpentLocal(toDatetimeLocalValue(new Date()))
    setAmount('')
    setReceiptFile(null)
    setFormOpen(true)
  }, [])

  function openEditModal(r: WorkPurchaseRow) {
    setFormMode('edit')
    setEditId(r.id)
    setFormError(null)
    setMotive(r.motive)
    setDescription(r.description ?? '')
    setSpentLocal(toDatetimeLocalValue(new Date(r.spentAt)))
    setAmount(String(r.amountTnd))
    setReceiptFile(null)
    setFormOpen(true)
  }

  async function onFormSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!token) return
    const amt = Number.parseFloat(amount.replace(',', '.'))
    if (!motive.trim() || !Number.isFinite(amt) || amt <= 0) {
      setFormError('Motif et montant valide requis.')
      return
    }
    let spentIso: string | undefined
    try {
      const d = new Date(spentLocal)
      if (Number.isNaN(d.getTime())) throw new Error('bad')
      spentIso = d.toISOString()
    } catch {
      setFormError('Date/heure invalide.')
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      if (formMode === 'create') {
        const row = await createWorkPurchase(token, {
          motive: motive.trim(),
          description: description.trim() || undefined,
          spentAt: spentIso,
          amountTnd: amt,
          receiptFile,
        })
        prependWorkPurchaseInCache(queryClient, token, row)
      } else if (editId) {
        const row = await updateWorkPurchase(token, editId, {
          motive: motive.trim(),
          description: description.trim(),
          spentAt: spentIso,
          amountTnd: amt,
          receiptFile: receiptFile ?? undefined,
        })
        patchWorkPurchaseInCache(queryClient, token, row)
      }
      resetPurchaseForm()
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Enregistrement impossible.')
    } finally {
      setBusy(false)
    }
  }

  async function onDelete(id: string) {
    if (!token) return
    if (!window.confirm('Supprimer cette dépense ?')) return
    setBusy(true)
    setError(null)
    try {
      await deleteWorkPurchase(token, id)
      removeWorkPurchaseFromCache(queryClient, token, id)
      setSelectedIds((prev) => {
        if (!prev.has(id)) return prev
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Suppression impossible.')
    } finally {
      setBusy(false)
    }
  }

  async function openReceipt(row: WorkPurchaseRow) {
    if (row.receiptPublicUrl) {
      setReceiptPreview({ url: row.receiptPublicUrl })
      return
    }
    if (!token) return
    setBusy(true)
    try {
      const blob = await fetchWorkPurchaseReceiptBlob(token, row.id)
      const url = URL.createObjectURL(blob)
      setReceiptPreview({ url })
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Impossible de charger le reçu.')
    } finally {
      setBusy(false)
    }
  }

  function closeReceipt() {
    if (receiptPreview?.url?.startsWith('blob:')) {
      URL.revokeObjectURL(receiptPreview.url)
    }
    setReceiptPreview(null)
  }

  const handleOpenReceipt = useCallback((row: WorkPurchaseRow) => {
    void openReceipt(row)
  }, [token])

  const handleEditPurchase = useCallback((row: WorkPurchaseRow) => {
    openEditModal(row)
  }, [])

  const handleDeletePurchase = useCallback((id: string) => {
    void onDelete(id)
  }, [token])

  const handlePrintPurchaseRow = useCallback(
    (row: WorkPurchaseRow) => {
      printPurchase(row, isSuper)
    },
    [isSuper],
  )

  const openPrintModal = useCallback(() => {
    setPrintScope('all')
    setPrintModalFrom('')
    setPrintModalTo('')
    setPrintModalError(null)
    setPrintModalOpen(true)
  }, [])

  function closePrintModal() {
    setPrintModalOpen(false)
    setPrintModalError(null)
  }

  function tryResolveExportList(): WorkPurchaseRow[] | null {
    if (printScope === 'all') {
      if (rows.length === 0) {
        setPrintModalError('Aucune dépense chargée.')
        return null
      }
      setPrintModalError(null)
      return rows
    }
    if (!printModalFrom.trim() && !printModalTo.trim()) {
      setPrintModalError(
        'Indiquez au moins une date (Du et/ou Au), ou choisissez « Toutes les dépenses chargées ».',
      )
      return null
    }
    const f = printModalFrom.trim()
    const t = printModalTo.trim()
    if (f && t && f > t) {
      setPrintModalError('La date « Du » doit être antérieure ou égale à « Au ».')
      return null
    }
    const list = rows.filter((r) => spentAtInPeriod(r.spentAt, printModalFrom, printModalTo))
    if (list.length === 0) {
      setPrintModalError('Aucune dépense pour cette plage.')
      return null
    }
    setPrintModalError(null)
    return list
  }

  function confirmPrint() {
    const list = tryResolveExportList()
    if (!list) return
    if (!printPurchasesList(list, isSuper)) {
      setPrintModalError(
        'La fenêtre d’impression n’a pas pu s’ouvrir. Vérifiez que les popups ne sont pas bloquées pour ce site.',
      )
      return
    }
    closePrintModal()
  }

  async function confirmDownload(format: 'csv' | 'xlsx' | 'pdf') {
    const list = tryResolveExportList()
    if (!list) return
    try {
      const { downloadPurchasesCsv, downloadPurchasesPdf, downloadPurchasesXlsx } = await import(
        '@/lib/work-purchases-export',
      )
      if (format === 'csv') downloadPurchasesCsv(list, isSuper)
      else if (format === 'xlsx') await downloadPurchasesXlsx(list, isSuper)
      else await downloadPurchasesPdf(list, isSuper)
      closePrintModal()
    } catch (e) {
      setPrintModalError(e instanceof Error ? e.message : 'Export impossible.')
    }
  }

  useLayoutEffect(() => {
    setPageHeaderEnd(
      <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-end gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={cn(
                'h-9 w-9 shrink-0 border-[#E5E7EB] bg-white p-0 shadow-xs hover:border-[#1F2937]/25 dark:border-border dark:bg-card',
                hiddenCols.size > 0 &&
                  'border-[#1F2937]/30 bg-[#1F2937]/[0.06] dark:border-primary/30 dark:bg-primary/5',
              )}
              aria-label="Choisir les colonnes affichées"
            >
              <Columns2 className="size-4 shrink-0 text-[#1F2937] dark:text-primary" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className={cn('w-[min(calc(100vw-2rem),260px)]', TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS)}
          >
            {columnMenuOrder.map((colId) => {
              const checked = !hiddenCols.has(colId)
              const dataIds: PurColId[] = isSuper
                ? ['employee', 'motive', 'description', 'spent', 'amount', 'receipt']
                : ['motive', 'description', 'spent', 'amount', 'receipt']
              const lockLast = dataIds.includes(colId) && checked && visibleDataColCount <= 1
              return (
                <DropdownMenuCheckboxItem
                  key={colId}
                  className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm last:mb-0 focus:border-[#1F2937]/15 focus:bg-[#1F2937]/10 data-disabled:opacity-50"
                  checked={checked}
                  disabled={lockLast}
                  onCheckedChange={(on) => setColHidden(colId, !on)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {PUR_COL_META[colId].label}
                </DropdownMenuCheckboxItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 w-9 shrink-0 border-[#E5E7EB] bg-white p-0 shadow-xs hover:border-[#1F2937]/25 dark:border-border dark:bg-card"
          disabled={rows.length === 0 || busy}
          onClick={openPrintModal}
          aria-label="Imprimer ou exporter"
        >
          <Printer className="size-4 shrink-0" aria-hidden />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 w-9 shrink-0 border-[#E5E7EB] bg-white p-0 shadow-xs hover:border-[#1F2937]/25 dark:border-border dark:bg-card"
          onClick={() => void purchasesQuery.refetch()}
          disabled={!token || loading || busy}
          aria-label="Actualiser la liste"
        >
          {isRefreshing ? (
            <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="size-4 shrink-0" aria-hidden />
          )}
        </Button>
        <Button
          type="button"
          size="sm"
          className={cn(academyPrimaryToolbarButtonClass, 'h-9 shrink-0 gap-2 px-3 text-sm leading-none')}
          onClick={openCreateModal}
          disabled={!token || loading}
        >
          <Plus className="size-4 shrink-0" aria-hidden />
          Nouvelle dépense
        </Button>
      </div>,
    )
    return () => setPageHeaderEnd(null)
  }, [
    setPageHeaderEnd,
    hiddenCols,
    columnMenuOrder,
    isSuper,
    visibleDataColCount,
    rows.length,
    busy,
    purchasesQuery.refetch,
    token,
    loading,
    isRefreshing,
    openPrintModal,
    openCreateModal,
  ])

  return (
    <div className="space-y-6">
      <Card className="rounded-lg border-0 bg-card shadow-sm ring-1 ring-black/[0.04] dark:ring-white/10">
        <CardHeader className="space-y-2 border-b border-slate-100 pb-2 dark:border-border/80">
          <ErpPageToolbar
            ariaLabel={PURCHASES_TOOLBAR_LABEL}
            search={{
              value: searchQuery,
              onChange: setSearchQuery,
              placeholder: isSuper
                ? 'Rechercher motif, employé, e-mail, description, montant…'
                : 'Rechercher motif, description, montant…',
              ariaLabel: 'Filtrer les dépenses',
              disabled: !token || loading,
              widthClass: 'sm:w-[min(100%,304px)]',
            }}
            periodFilter={
              <CodPeriodRangePicker
                periodFrom={periodFrom}
                periodTo={periodTo}
                onApply={(from, to) => {
                  setPeriodFrom(from)
                  setPeriodTo(to)
                }}
                ariaSummaryPrefix="Date de la dépense"
              />
            }
          >
              {isSuper ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className={toolbarFilterPillClass(employeeUserId !== EMPLOYEE_FILTER_ALL)}
                      aria-label="Filtrer par employé"
                    >
                      <UserRound className={TOOLBAR_FILTER_PILL_ICON_CLASS} aria-hidden />
                      <span className="max-w-[min(140px,calc(100vw-14rem))] truncate">
                        {employeeFilterTriggerLabel(employeeUserId, employeeFilterOptions)}
                      </span>
                      <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    className={cn(
                      'max-h-[min(360px,calc(100vh-10rem))] w-[min(calc(100vw-2rem),252px)]',
                      TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS,
                    )}
                  >
                    <DropdownMenuRadioGroup
                      value={employeeUserId}
                      onValueChange={(v) => setEmployeeUserId(v)}
                    >
                      <DropdownMenuRadioItem
                        value={EMPLOYEE_FILTER_ALL}
                        className={cn(TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS, 'mb-0.5 text-sm')}
                      >
                        Tous les employés
                      </DropdownMenuRadioItem>
                      {employeeFilterOptions.map((o) => (
                        <DropdownMenuRadioItem
                          key={o.userId}
                          value={o.userId}
                          className={cn(TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS, 'mb-0.5 text-sm last:mb-0')}
                        >
                          <span className="block truncate font-medium">{o.label}</span>
                          {o.email ? (
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">{o.email}</span>
                          ) : null}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={toolbarFilterPillClass(receiptFilter !== 'all')}
                    aria-label="Filtrer par présence d’un reçu"
                  >
                    <ListFilter className={TOOLBAR_FILTER_PILL_ICON_CLASS} aria-hidden />
                    <span className="max-w-[min(120px,calc(100vw-12rem))] truncate">
                      {receiptFilterTriggerLabel(receiptFilter)}
                    </span>
                    <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  className={cn('w-[min(calc(100vw-2rem),216px)]', TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS)}
                >
                  <DropdownMenuRadioGroup
                    value={receiptFilter}
                    onValueChange={(v) => setReceiptFilter(v as ReceiptFilter)}
                  >
                    {(
                      [
                        ['all', 'Toutes'],
                        ['with', 'Avec reçu'],
                        ['without', 'Sans reçu'],
                      ] as const
                    ).map(([value, label]) => (
                      <DropdownMenuRadioItem
                        key={value}
                        value={value}
                        className={cn(TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS, 'mb-0.5 text-sm last:mb-0')}
                      >
                        {label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
          </ErpPageToolbar>
        </CardHeader>
        <CardContent className="pt-2">
          {displayError ? (
            <p className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {displayError}
            </p>
          ) : null}
          {loading ? (
            <PageLogoLoader variant="inline" />
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune dépense enregistrée.</p>
          ) : filteredRows.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun résultat ne correspond à la recherche ou aux filtres sélectionnés.
            </p>
          ) : (
            <>
            <div
              ref={purchasesTableScrollRef}
              className={cn(
                'max-h-[min(70vh,760px)] overflow-auto rounded-lg ring-1 ring-[#E5E7EB]/80 transition-opacity duration-150 dark:ring-border',
                isRefreshing && 'opacity-70',
              )}
            >
              <Table>
                <TableHeader>
                  <TableRow className="border-[#E5E7EB] hover:bg-transparent dark:border-border">
                    <TableHead className="w-10 text-center text-[#6B7280] dark:text-muted-foreground">
                      <input
                        type="checkbox"
                        aria-label="Sélectionner toutes les dépenses chargées visibles"
                        className="size-4 cursor-pointer rounded border-slate-300 align-middle accent-[#1F2937]"
                        checked={allFilteredSelected}
                        onChange={(e) => handleSelectAllPurchases(e.currentTarget.checked)}
                      />
                    </TableHead>
                    {isSuper && !hiddenCols.has('employee') ? (
                      <TableHead className="whitespace-nowrap text-[#6B7280] dark:text-muted-foreground">Employé</TableHead>
                    ) : null}
                    {!hiddenCols.has('motive') ? (
                      <TableHead className="text-[#6B7280] dark:text-muted-foreground">Motif</TableHead>
                    ) : null}
                    {!hiddenCols.has('description') ? (
                      <TableHead className="min-w-[140px] text-[#6B7280] dark:text-muted-foreground">Description</TableHead>
                    ) : null}
                    {!hiddenCols.has('spent') ? (
                      <TableHead className="whitespace-nowrap text-[#6B7280] dark:text-muted-foreground">Date & heure</TableHead>
                    ) : null}
                    {!hiddenCols.has('amount') ? (
                      <TableHead className="text-right whitespace-nowrap text-[#6B7280] dark:text-muted-foreground">
                        Montant
                      </TableHead>
                    ) : null}
                    {!hiddenCols.has('receipt') ? (
                      <TableHead className="whitespace-nowrap text-[#6B7280] dark:text-muted-foreground">Reçu</TableHead>
                    ) : null}
                    {isSuper && !hiddenCols.has('actions') ? (
                      <TableHead className="w-[72px] text-right text-[#6B7280] dark:text-muted-foreground">Actions</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {purchasesPaddingTop > 0 ? (
                    <TableRow aria-hidden>
                      <TableCell colSpan={purchasesColSpan} style={{ height: purchasesPaddingTop, padding: 0 }} />
                    </TableRow>
                  ) : null}
                  {purchasesVirtualRows.map((virtualRow) => {
                    const r = filteredRows[virtualRow.index]
                    if (!r) return null
                    return (
                      <PurchasesTableRow
                        key={r.id}
                        row={r}
                        isSuper={isSuper}
                        hiddenCols={hiddenCols}
                        busy={busy}
                        selected={selectedIds.has(r.id)}
                        onToggleSelect={togglePurchaseSelect}
                        onOpenReceipt={handleOpenReceipt}
                        onEdit={handleEditPurchase}
                        onDelete={handleDeletePurchase}
                        onPrint={handlePrintPurchaseRow}
                      />
                    )
                  })}
                  {purchasesPaddingBottom > 0 ? (
                    <TableRow aria-hidden>
                      <TableCell colSpan={purchasesColSpan} style={{ height: purchasesPaddingBottom, padding: 0 }} />
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
            {canLoadMore ? (
              <div className="mt-4 flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={purchasesQuery.isFetchingNextPage || busy}
                  onClick={() => void purchasesQuery.fetchNextPage()}
                >
                  {purchasesQuery.isFetchingNextPage ? 'Chargement…' : 'Charger plus'}
                </Button>
              </div>
            ) : null}
            <div className="mt-4 flex min-w-0 flex-col gap-2 border-t border-border/70 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4">
              <p className="min-w-0 text-xs tabular-nums text-muted-foreground">
                {filteredRows.length === 0
                  ? '—'
                  : `Affichage ${filteredRows.length} sur ${purchasesTotal} dépense${purchasesTotal > 1 ? 's' : ''}${canLoadMore ? ' (plus de résultats serveur)' : ''}`}
              </p>
              {selectedCount > 0 ? (
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{selectedCount}</span> sélectionnée
                  {selectedCount > 1 ? 's' : ''}
                </p>
              ) : null}
            </div>
            </>
          )}
        </CardContent>
      </Card>

      {printModalOpen ? (
        <div
          className="fixed inset-0 z-[55] flex items-end justify-center p-4 sm:items-center"
          role="presentation"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer"
            onClick={closePrintModal}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${printModalId}-print-title`}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-border dark:bg-card"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4 dark:border-border">
              <h2
                id={`${printModalId}-print-title`}
                className="text-lg font-semibold text-[#1F2937] dark:text-foreground"
              >
                Exporter ou imprimer
              </h2>
              <button
                type="button"
                className="rounded-lg p-2 text-[#6B7280] hover:bg-[#f4f7f6] dark:hover:bg-muted"
                onClick={closePrintModal}
                aria-label="Fermer"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <div className="space-y-4 px-5 py-4">
              <p className="text-sm text-muted-foreground">
                Choisissez l’étendue, puis imprimez ou téléchargez au format CSV, Excel (.xlsx) ou PDF
                (données déjà chargées dans la page).
              </p>
              {printModalError ? (
                <p className="rounded-md border border-destructive/30 bg-destructive/10 px-2 py-1.5 text-sm text-destructive">
                  {printModalError}
                </p>
              ) : null}
              <fieldset className="space-y-2">
                <legend className="sr-only">Portée de l’impression</legend>
                <label
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors',
                    printScope === 'all'
                      ? 'border-[#1F2937]/35 bg-[#1F2937]/[0.06] dark:border-primary/40 dark:bg-primary/10'
                      : 'border-[#E5E7EB] hover:bg-muted/40 dark:border-border',
                  )}
                >
                  <input
                    type="radio"
                    name={`${printModalId}-scope`}
                    className="mt-0.5 size-4 shrink-0 accent-[#1F2937]"
                    checked={printScope === 'all'}
                    onChange={() => setPrintScope('all')}
                  />
                  <span>
                    <span className="block text-sm font-medium text-foreground">
                      Toutes les dépenses chargées
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {rows.length} ligne{rows.length !== 1 ? 's' : ''} chargée{rows.length !== 1 ? 's' : ''}.
                    </span>
                  </span>
                </label>
                <label
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors',
                    printScope === 'period'
                      ? 'border-[#1F2937]/35 bg-[#1F2937]/[0.06] dark:border-primary/40 dark:bg-primary/10'
                      : 'border-[#E5E7EB] hover:bg-muted/40 dark:border-border',
                  )}
                >
                  <input
                    type="radio"
                    name={`${printModalId}-scope`}
                    className="mt-0.5 size-4 shrink-0 accent-[#1F2937]"
                    checked={printScope === 'period'}
                    onChange={() => setPrintScope('period')}
                  />
                  <span>
                    <span className="block text-sm font-medium text-foreground">
                      Période définie (date de la dépense)
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Du — au (jour calendaire de la dépense), indépendamment du filtre du tableau.
                    </span>
                  </span>
                </label>
              </fieldset>
              {printScope === 'period' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor={`${printModalId}-from`} className="text-xs font-medium text-muted-foreground">
                      Du
                    </label>
                    <Input
                      id={`${printModalId}-from`}
                      type="date"
                      value={printModalFrom}
                      onChange={(e) => setPrintModalFrom(e.target.value)}
                      className="h-10 rounded-lg font-mono text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor={`${printModalId}-to`} className="text-xs font-medium text-muted-foreground">
                      Au
                    </label>
                    <Input
                      id={`${printModalId}-to`}
                      type="date"
                      value={printModalTo}
                      onChange={(e) => setPrintModalTo(e.target.value)}
                      className="h-10 rounded-lg font-mono text-sm"
                    />
                  </div>
                </div>
              ) : null}
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E5E7EB] pt-4 dark:border-border">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="rounded-lg border-[#E5E7EB] bg-white shadow-xs dark:border-border dark:bg-card"
                  onClick={() => void confirmDownload('csv')}
                >
                  <FileText className="mr-1.5 size-4 shrink-0" aria-hidden />
                  CSV
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="rounded-lg border-[#E5E7EB] bg-white shadow-xs dark:border-border dark:bg-card"
                  onClick={() => void confirmDownload('xlsx')}
                >
                  <FileSpreadsheet className="mr-1.5 size-4 shrink-0" aria-hidden />
                  Excel
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="rounded-lg border-[#E5E7EB] bg-white shadow-xs dark:border-border dark:bg-card"
                  onClick={() => void confirmDownload('pdf')}
                >
                  <Download className="mr-1.5 size-4 shrink-0" aria-hidden />
                  PDF
                </Button>
                <Button type="button" size="lg" className="rounded-lg" onClick={confirmPrint}>
                  <Printer className="mr-1.5 size-4" aria-hidden />
                  Imprimer
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {formOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
          role="presentation"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
            aria-label="Fermer"
            onClick={() => !busy && closeForm()}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${modalId}-pur-title`}
            className="relative z-10 flex max-h-[min(92vh,720px)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#E8EAED] bg-white shadow-2xl dark:border-border dark:bg-card"
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#E8EAED] bg-gradient-to-br from-[#FAFAFA] to-white px-5 py-4 dark:border-border dark:from-muted/30 dark:to-card">
              <div className="flex min-w-0 items-start gap-3">
                <div
                  className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[#E8EAED] bg-white shadow-sm dark:border-border dark:bg-background"
                  aria-hidden
                >
                  <Receipt className="size-5 text-[#1F2937] dark:text-primary" />
                </div>
                <div className="min-w-0">
                  <h2
                    id={`${modalId}-pur-title`}
                    className="text-lg font-semibold tracking-tight text-[#121212] dark:text-foreground"
                  >
                    {formMode === 'create' ? 'Nouvelle dépense' : 'Modifier la dépense'}
                  </h2>
                  <p className="mt-0.5 text-sm text-[#6B7280] dark:text-muted-foreground">
                    {formMode === 'create'
                      ? 'Saisissez les détails de l’achat en espèces.'
                      : 'Mettez à jour les informations ou remplacez le reçu.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="shrink-0 rounded-lg p-2 text-[#6B7280] transition-colors hover:bg-[#F5F5F5] dark:hover:bg-muted"
                onClick={() => !busy && closeForm()}
                aria-label="Fermer"
                disabled={busy}
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <form onSubmit={onFormSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <PurchaseExpenseFormFields
                modalId={modalId}
                formMode={formMode}
                busy={busy}
                formError={formError}
                motive={motive}
                onMotiveChange={setMotive}
                description={description}
                onDescriptionChange={setDescription}
                spentLocal={spentLocal}
                onSpentLocalChange={setSpentLocal}
                amount={amount}
                onAmountChange={setAmount}
                receiptFile={receiptFile}
                onReceiptFileChange={setReceiptFile}
                receiptInputRef={receiptInputRef}
                receiptThumbUrl={receiptThumbUrl}
                onCancel={closeForm}
              />
            </form>
          </div>
        </div>
      ) : null}

      {receiptPreview ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4"
          role="presentation"
        >
          <button
            type="button"
            className="absolute inset-0 bg-black/55"
            aria-label="Fermer"
            onClick={closeReceipt}
          />
          <div className="relative z-10 max-h-[90vh] max-w-3xl overflow-auto rounded-lg border bg-card p-3 shadow-xl">
            <div className="mb-2 flex justify-end">
              <Button type="button" variant="ghost" size="icon" onClick={closeReceipt} aria-label="Fermer">
                <X className="size-5" />
              </Button>
            </div>
            <img
              src={receiptPreview.url}
              alt="Reçu"
              className="mx-auto max-h-[80vh] w-auto max-w-full object-contain"
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
