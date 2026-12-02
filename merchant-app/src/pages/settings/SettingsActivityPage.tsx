import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Bot,
  Building2,
  Download,
  Filter,
  MoreHorizontal,
  Plug,
  Search,
  Shield,
  User,
  X,
} from 'lucide-react'

import { Link } from 'react-router-dom'
import { AsyncBoundary, FilterSelect, FilterSelectItem } from '@afterlead/ui'
import { useAuth } from '@/auth/auth-context'
import {
  exportActivityCsv,
  fetchActivityEvent,
  fetchActivityLog,
  fetchActivityRetention,
  patchActivityRetention,
  type ActivityDetail,
  type ActivityListItem,
} from '@/lib/activity-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import {
  SettingsField,
  SettingsPageHeader,
  SettingsPageSkeleton,
  SettingsSection,
  SettingsToast,
  sx,
  useSettingsToast,
} from '@/pages/settings/settings-ui'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatAppDateTime } from '@/lib/date-format'

const LS_VIEWS = 'activity.savedViews.v1'
const PAGE_SIZES = [25, 50, 100] as const

const CATEGORIES = [
  'orders',
  'confirmation',
  'stock',
  'lots',
  'finance',
  'users',
  'settings',
  'integrations',
  'auth',
  'export',
] as const

type Filters = {
  q: string
  from: string
  to: string
  actorTypes: string
  categories: string
  result: string
  entityType: string
  entityId: string
}

const emptyFilters = (): Filters => ({
  q: '',
  from: '',
  to: '',
  actorTypes: '',
  categories: '',
  result: '',
  entityType: '',
  entityId: '',
})

function actorIcon(type: string) {
  if (type === 'SYSTEM') return Building2
  if (type === 'INTEGRATION') return Plug
  if (type === 'AI') return Bot
  if (type === 'PLATFORM_STAFF') return Shield
  return User
}

function relativeTime(iso: string, locale: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const sec = Math.round(diff / 1000)
  const rtf = new Intl.RelativeTimeFormat(locale === 'ar' ? 'ar' : locale === 'en' ? 'en' : 'fr', {
    numeric: 'auto',
  })
  if (Math.abs(sec) < 60) return rtf.format(-sec, 'second')
  const min = Math.round(sec / 60)
  if (Math.abs(min) < 60) return rtf.format(-min, 'minute')
  const hr = Math.round(min / 60)
  if (Math.abs(hr) < 48) return rtf.format(-hr, 'hour')
  const day = Math.round(hr / 24)
  return rtf.format(-day, 'day')
}

function summarize(
  row: ActivityListItem,
  t: (k: string, p?: Record<string, unknown>) => string,
): string {
  const key = row.summaryKey
  if (key) {
    const params = (row.summaryParams || {}) as Record<string, unknown>
    const withRef = {
      ...params,
      ref: row.entityRef || params.ref || row.entityId || '',
    }
    const translated = t(key as never, withRef)
    if (translated && translated !== key) return translated
  }
  if (row.description && row.description !== row.action) return row.description
  return row.action
}

type SavedView = { id: string; name: string; filters: Filters }

export function SettingsActivityPage() {
  const { t, locale } = useI18n()
  const { token, user } = useAuth()
  const { toast, showSuccess, showError, dismiss } = useSettingsToast()
  const isOwner = user?.membershipRole === 'OWNER'
  const isAgent = user?.membershipRole === 'AGENT'

  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const [items, setItems] = useState<ActivityListItem[]>([])
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(50)
  const [total, setTotal] = useState(0)
  const [pageCount, setPageCount] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [detail, setDetail] = useState<ActivityDetail | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [retention, setRetention] = useState<number | null>(null)
  const [savedViews, setSavedViews] = useState<SavedView[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(LS_VIEWS) || '[]') as SavedView[]
    } catch {
      return []
    }
  })

  const chips = useMemo(() => {
    const out: Array<{ id: string; label: string; clear: () => void }> = []
    if (filters.from || filters.to) {
      out.push({
        id: 'period',
        label: `${filters.from || '…'} → ${filters.to || '…'}`,
        clear: () => setFilters((f) => ({ ...f, from: '', to: '' })),
      })
    }
    if (filters.actorTypes) {
      out.push({
        id: 'actorTypes',
        label: filters.actorTypes,
        clear: () => setFilters((f) => ({ ...f, actorTypes: '' })),
      })
    }
    if (filters.categories) {
      out.push({
        id: 'categories',
        label: filters.categories,
        clear: () => setFilters((f) => ({ ...f, categories: '' })),
      })
    }
    if (filters.result) {
      out.push({
        id: 'result',
        label: filters.result,
        clear: () => setFilters((f) => ({ ...f, result: '' })),
      })
    }
    return out
  }, [filters])

  const filtersKey = useMemo(() => JSON.stringify(filters), [filters])
  const filtersKeyRef = useRef(filtersKey)
  const pageSizeRef = useRef(pageSize)
  const lastFetchKeyRef = useRef('')

  const load = useCallback(async () => {
    if (!token) return
    const reset = filtersKeyRef.current !== filtersKey || pageSizeRef.current !== pageSize
    if (reset) {
      filtersKeyRef.current = filtersKey
      pageSizeRef.current = pageSize
    }
    const requestPage = reset ? 1 : page
    if (reset && page !== 1) setPage(1)

    const fetchKey = `${filtersKey}|${pageSize}|${requestPage}`
    if (lastFetchKeyRef.current === fetchKey) return
    lastFetchKeyRef.current = fetchKey

    setLoading(true)
    setError(null)
    try {
      const res = await fetchActivityLog(token, {
        take: pageSize,
        page: requestPage,
        q: filters.q || undefined,
        from: filters.from || undefined,
        to: filters.to || undefined,
        actorTypes: filters.actorTypes || undefined,
        categories: filters.categories || undefined,
        result: (filters.result as 'SUCCESS' | 'FAILURE') || undefined,
        entityType: filters.entityType || undefined,
        entityId: filters.entityId || undefined,
      })
      setItems(res.items)
      setTotal(res.total ?? res.items.length)
      setPageCount(res.pageCount ?? 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('errors.generic'))
      lastFetchKeyRef.current = ''
    } finally {
      setLoading(false)
    }
  }, [token, filters, filtersKey, page, pageSize, t])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!token || !isOwner) return
    void fetchActivityRetention(token)
      .then((r) => setRetention(r.activityLogRetentionMonths))
      .catch(() => undefined)
  }, [token, isOwner])

  async function openDetail(id: string) {
    if (!token) return
    try {
      const d = await fetchActivityEvent(token, id)
      setDetail(d)
      setDetailOpen(true)
    } catch (e) {
      showError(e instanceof Error ? e.message : t('errors.generic'))
    }
  }

  async function onExport() {
    if (!token) return
    try {
      const blob = await exportActivityCsv(token, {
        q: filters.q || undefined,
        from: filters.from || undefined,
        to: filters.to || undefined,
        categories: filters.categories ? filters.categories.split(',') : undefined,
        result: filters.result || undefined,
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'activity.csv'
      a.click()
      URL.revokeObjectURL(url)
      showSuccess(t('activity.exportDone'))
    } catch (e) {
      showError(e instanceof Error ? e.message : t('errors.exportFailed'))
    }
  }

  function saveView() {
    const name = window.prompt(t('activity.saveViewPrompt'))
    if (!name?.trim()) return
    const next = [
      ...savedViews,
      { id: `v_${Date.now()}`, name: name.trim(), filters: { ...filters } },
    ]
    setSavedViews(next)
    localStorage.setItem(LS_VIEWS, JSON.stringify(next))
  }

  return (
    <div className="space-y-4">
      <SettingsPageHeader
        title={t('settings.nav.activity')}
        tip={
          isAgent ? t('activity.pageDescAgent') : t('activity.pageDesc')
        }
      />

      {isOwner && retention != null ? (
        <SettingsSection title={t('activity.retention')} tip={t('activity.retentionHelp')}>
          <SettingsField label={t('activity.retentionMonths')}>
            <select
              className={sx.control}
              value={retention}
              onChange={(e) => {
                const months = Number(e.target.value)
                setRetention(months)
                if (!token) return
                void patchActivityRetention(token, months)
                  .then(() => showSuccess(t('activity.retentionSaved')))
                  .catch((err) => showError(err instanceof Error ? err.message : t('errors.generic')))
              }}
            >
              {[6, 12, 24, 36, 60, 120].map((m) => (
                <option key={m} value={m}>
                  {m} {t('activity.months')}
                </option>
              ))}
            </select>
          </SettingsField>
        </SettingsSection>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[14rem] flex-1">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-neutral-400" />
          <input
            className={cn(sx.control, 'h-10 ps-8')}
            placeholder={t('activity.searchPlaceholder')}
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
          />
        </div>
        <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
          <PopoverTrigger
            className={cn(
              'inline-flex h-10 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-[13px] font-medium dark:border-white/10 dark:bg-white/[0.04]',
              chips.length ? 'border-neutral-900 dark:border-white' : '',
            )}
          >
            <Filter className="size-3.5" />
            {t('activity.filters')}
            {chips.length ? (
              <span className="rounded-full bg-neutral-900 px-1.5 text-[10px] text-white dark:bg-white dark:text-neutral-900">
                {chips.length}
              </span>
            ) : null}
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[320px] space-y-3 p-3">
            <label className="block text-[12px] font-medium text-neutral-600">
              {t('activity.filter.period')}
              <div className="mt-1 flex gap-2">
                <input
                  type="date"
                  className={sx.control}
                  value={filters.from.slice(0, 10)}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      from: e.target.value ? `${e.target.value}T00:00:00.000Z` : '',
                    }))
                  }
                />
                <input
                  type="date"
                  className={sx.control}
                  value={filters.to.slice(0, 10)}
                  onChange={(e) =>
                    setFilters((f) => ({
                      ...f,
                      to: e.target.value ? `${e.target.value}T23:59:59.999Z` : '',
                    }))
                  }
                />
              </div>
            </label>
            <label className="block text-[12px] font-medium text-neutral-600">
              {t('activity.filter.actorType')}
              <FilterSelect
                className={cn(sx.control, 'mt-1')}
                value={filters.actorTypes}
                onValueChange={(next) => setFilters((f) => ({ ...f, actorTypes: next }))}
              >
                <FilterSelectItem value="">{t('activity.filter.all')}</FilterSelectItem>
                <FilterSelectItem value="USER">{t('activity.actor.USER')}</FilterSelectItem>
                <FilterSelectItem value="SYSTEM">{t('activity.actor.SYSTEM')}</FilterSelectItem>
                <FilterSelectItem value="INTEGRATION">{t('activity.actor.INTEGRATION')}</FilterSelectItem>
                <FilterSelectItem value="AI">{t('activity.actor.AI')}</FilterSelectItem>
                <FilterSelectItem value="PLATFORM_STAFF">{t('activity.actor.PLATFORM_STAFF')}</FilterSelectItem>
              </FilterSelect>
            </label>
            <label className="block text-[12px] font-medium text-neutral-600">
              {t('activity.filter.category')}
              <FilterSelect
                className={cn(sx.control, 'mt-1')}
                value={filters.categories}
                onValueChange={(next) => setFilters((f) => ({ ...f, categories: next }))}
              >
                <FilterSelectItem value="">{t('activity.filter.all')}</FilterSelectItem>
                {CATEGORIES.map((c) => (
                  <FilterSelectItem key={c} value={c}>
                    {t(`activity.category.${c}` as never)}
                  </FilterSelectItem>
                ))}
              </FilterSelect>
            </label>
            <label className="block text-[12px] font-medium text-neutral-600">
              {t('activity.filter.result')}
              <FilterSelect
                className={cn(sx.control, 'mt-1')}
                value={filters.result}
                onValueChange={(next) => setFilters((f) => ({ ...f, result: next }))}
              >
                <FilterSelectItem value="">{t('activity.filter.all')}</FilterSelectItem>
                <FilterSelectItem value="SUCCESS">{t('activity.result.SUCCESS')}</FilterSelectItem>
                <FilterSelectItem value="FAILURE">{t('activity.result.FAILURE')}</FilterSelectItem>
              </FilterSelect>
            </label>
          </PopoverContent>
        </Popover>
        <button
          type="button"
          onClick={() => void onExport()}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-[13px] font-medium dark:border-white/10 dark:bg-white/[0.04]"
        >
          <Download className="size-3.5" />
          {t('activity.export')}
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger className="inline-flex size-10 items-center justify-center rounded-lg border border-neutral-200 dark:border-white/10">
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={saveView}>{t('activity.saveView')}</DropdownMenuItem>
            {savedViews.map((v) => (
              <DropdownMenuItem
                key={v.id}
                onSelect={() => {
                  setFilters(v.filters)
                }}
              >
                {v.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {chips.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={c.clear}
              className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-2 py-0.5 text-[12px] dark:border-white/10 dark:bg-white/[0.04]"
            >
              {c.label}
              <X className="size-3" />
            </button>
          ))}
          <button
            type="button"
            className="text-[12px] text-neutral-500 underline"
            onClick={() => setFilters(emptyFilters())}
          >
            {t('activity.clearFilters')}
          </button>
        </div>
      ) : null}

      <AsyncBoundary
        loading={loading && items.length === 0}
        error={error}
        onRetry={() => void load()}
        skeleton={<SettingsPageSkeleton />}
      >
        <div className="overflow-hidden rounded-xl border border-surface-border bg-surface-2 shadow-card">
          <table className="w-full text-start text-[13px]">
            <thead className="border-b border-neutral-100 text-[11px] uppercase tracking-wide text-neutral-500 dark:border-white/10">
              <tr>
                <th className="px-3 py-2 font-medium">{t('activity.col.when')}</th>
                <th className="px-3 py-2 font-medium">{t('activity.col.actor')}</th>
                <th className="px-3 py-2 font-medium">{t('activity.col.action')}</th>
                <th className="hidden px-3 py-2 font-medium md:table-cell">{t('activity.col.entity')}</th>
                <th className="hidden px-3 py-2 font-medium lg:table-cell">{t('activity.col.source')}</th>
                <th className="w-10 px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-10 text-center text-neutral-500">
                    {t('activity.empty')}
                  </td>
                </tr>
              ) : (
                items.map((row) => {
                  const Icon = actorIcon(row.actorType)
                  return (
                    <tr
                      key={row.id}
                      className="cursor-pointer border-b border-neutral-50 hover:bg-neutral-50 dark:border-white/[0.04] dark:hover:bg-white/[0.03]"
                      onClick={() => void openDetail(row.id)}
                    >
                      <td className="px-3 py-2.5 align-top">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="text-neutral-700 dark:text-neutral-200">
                              {relativeTime(row.occurredAt, locale)}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            {formatAppDateTime(row.occurredAt)}
                          </TooltipContent>
                        </Tooltip>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex size-7 items-center justify-center rounded-full bg-neutral-100 dark:bg-white/10">
                            <Icon className="size-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate font-medium">
                              {row.actorName || t(`activity.actor.${row.actorType}` as never)}
                            </div>
                            {row.actorRole ? (
                              <div className="truncate text-[11px] text-neutral-500">{row.actorRole}</div>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="max-w-[28rem] leading-snug text-neutral-800 dark:text-neutral-100">
                          {summarize(row, t as never)}
                        </div>
                        {row.result === 'FAILURE' ? (
                          <span className="mt-0.5 inline-flex rounded bg-red-100 px-1 text-[10px] font-semibold text-red-800">
                            {t('activity.result.FAILURE')}
                          </span>
                        ) : null}
                      </td>
                      <td className="hidden px-3 py-2.5 align-top md:table-cell">
                        <span className="font-mono text-[12px] text-neutral-600 dark:text-neutral-300">
                          {row.entityRef || row.entityId || '—'}
                        </span>
                      </td>
                      <td className="hidden px-3 py-2.5 align-top text-neutral-500 lg:table-cell">
                        {row.source ? t(`activity.source.${row.source}` as never) : '—'}
                      </td>
                      <td className="px-2 py-2.5 align-top" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="inline-flex size-8 items-center justify-center rounded-lg hover:bg-neutral-100 dark:hover:bg-white/10"
                          onClick={() => void openDetail(row.id)}
                          aria-label={t('activity.openDetail')}
                        >
                          <MoreHorizontal className="size-4" />
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
          {total > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 px-3 py-2 dark:border-white/10">
              <span className="text-[12px] tabular-nums text-neutral-500 dark:text-neutral-400">
                {t('activity.pagination.range', {
                  from: (page - 1) * pageSize + 1,
                  to: Math.min(page * pageSize, total),
                  total,
                })}
              </span>
              <div className="flex items-center gap-2">
                <FilterSelect
                  aria-label={t('activity.pagination.perPageLabel')}
                  className={cn(sx.control, 'h-8 w-auto py-0 text-[12px]')}
                  value={pageSize}
                  disabled={loading}
                  onValueChange={(next) => {
                    setPageSize(Number(next) as (typeof PAGE_SIZES)[number])
                  }}
                >
                  {PAGE_SIZES.map((n) => (
                    <FilterSelectItem key={n} value={n}>
                      {t('activity.pagination.perPage', { n })}
                    </FilterSelectItem>
                  ))}
                </FilterSelect>
                <button
                  type="button"
                  className="inline-flex h-8 items-center rounded-lg border border-neutral-200 bg-white px-2.5 text-[12px] font-medium disabled:opacity-40 dark:border-white/10 dark:bg-white/[0.04]"
                  disabled={loading || page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  {t('activity.pagination.prev')}
                </button>
                <span className="text-[12px] tabular-nums text-neutral-500 dark:text-neutral-400">
                  {t('activity.pagination.pageOf', { page, pageCount })}
                </span>
                <button
                  type="button"
                  className="inline-flex h-8 items-center rounded-lg border border-neutral-200 bg-white px-2.5 text-[12px] font-medium disabled:opacity-40 dark:border-white/10 dark:bg-white/[0.04]"
                  disabled={loading || page >= pageCount}
                  onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                >
                  {t('activity.pagination.next')}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </AsyncBoundary>

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent side="right" showCloseButton={false} className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
          <ModalHeader title={t('activity.detailTitle')} onClose={() => setDetailOpen(false)} />
          {detail ? (
            <ModalBody className="space-y-4 text-[13px]">
              <p className="text-[15px] font-medium leading-snug text-neutral-900 dark:text-neutral-50">
                {summarize(detail, t as never)}
              </p>
              <div className="grid grid-cols-2 gap-2 text-neutral-600 dark:text-neutral-300">
                <div>
                  <div className="text-[11px] uppercase text-neutral-400">{t('activity.col.when')}</div>
                  {formatAppDateTime(detail.occurredAt)}
                </div>
                <div>
                  <div className="text-[11px] uppercase text-neutral-400">{t('activity.col.actor')}</div>
                  {detail.actorName || detail.actorType}
                </div>
              </div>
              {detail.changes && Object.keys(detail.changes).length ? (
                <div>
                  <h3 className="mb-2 font-semibold">{t('activity.diffTitle')}</h3>
                  <table className="w-full border-collapse text-[12px]">
                    <thead>
                      <tr className="border-b text-neutral-500">
                        <th className="py-1 text-start font-medium">{t('activity.diff.field')}</th>
                        <th className="py-1 text-start font-medium">{t('activity.diff.before')}</th>
                        <th className="py-1 text-start font-medium">{t('activity.diff.after')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(detail.changes).map(([field, v]) => (
                        <tr key={field} className="border-b border-neutral-100 dark:border-white/10">
                          <td className="py-1.5 font-mono">{field}</td>
                          <td className="py-1.5 text-neutral-500">{formatVal(v.before)}</td>
                          <td className="py-1.5 font-medium">{formatVal(v.after)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {detail.related.length ? (
                <div>
                  <h3 className="mb-2 font-semibold">{t('activity.relatedTitle')}</h3>
                  <ul className="space-y-1.5">
                    {detail.related.map((r) => (
                      <li key={r.id}>
                        <button
                          type="button"
                          className="text-start text-sky-700 underline-offset-2 hover:underline dark:text-sky-300"
                          onClick={() => void openDetail(r.id)}
                        >
                          {r.entityRef || r.action} · {relativeTime(r.occurredAt, locale)}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <details className="rounded-lg border border-neutral-200 p-3 dark:border-white/10">
                <summary className="cursor-pointer font-medium">{t('activity.techInfo')}</summary>
                <dl className="mt-2 space-y-1 font-mono text-[11px] text-neutral-600 dark:text-neutral-300">
                  <div>id: {detail.id}</div>
                  <div>requestId: {detail.requestId || '—'}</div>
                  <div>entityId: {detail.entityId || '—'}</div>
                  <div>ip: {detail.ip || '—'}</div>
                  <div>ua: {detail.userAgent || '—'}</div>
                  <div>rowHash: {detail.rowHash?.slice(0, 16) || '—'}…</div>
                </dl>
                <button
                  type="button"
                  className="mt-2 text-[12px] font-medium underline"
                  onClick={() => void navigator.clipboard.writeText(detail.id)}
                >
                  {t('activity.copyId')}
                </button>
              </details>
            </ModalBody>
          ) : null}
        </SheetContent>
      </Sheet>

      {toast ? <SettingsToast message={toast.message} tone={toast.tone} onDismiss={dismiss} /> : null}
    </div>
  )
}

function formatVal(v: unknown): string {
  if (v == null) return '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

/** Panneau Historique réutilisable (drawer commande / lot / produit…). */
export function ActivityHistoryPanel({
  entityType,
  entityId,
}: {
  entityType: string
  entityId: string
}) {
  const { token } = useAuth()
  const { t, locale } = useI18n()
  const [items, setItems] = useState<ActivityListItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!token || !entityId) return
    setLoading(true)
    void fetchActivityLog(token, { entityType, entityId, take: 30 })
      .then((r) => setItems(r.items))
      .finally(() => setLoading(false))
  }, [token, entityType, entityId])

  if (loading) return <p className="text-[13px] text-neutral-500">{t('activity.loading')}</p>
  if (!items.length) return <p className="text-[13px] text-neutral-500">{t('activity.empty')}</p>
  return (
    <ul className="space-y-2">
      {items.map((row) => (
        <li key={row.id} className="rounded-lg border border-neutral-100 px-3 py-2 dark:border-white/10">
          <div className="text-[12px] text-neutral-500">{relativeTime(row.occurredAt, locale)}</div>
          <div className="text-[13px]">{summarize(row, t as never)}</div>
          {typeof row.summaryParams?.manifestId === 'string' ? (
            <Link
              to={`/app/orders/expedition?manifest=${encodeURIComponent(row.summaryParams.manifestId)}`}
              className="mt-1 inline-block text-[12px] font-medium text-sky-700 underline-offset-2 hover:underline dark:text-sky-300"
            >
              {t('scanDispatch.history.openManifest', { code: String(row.summaryParams.code ?? '') })}
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
