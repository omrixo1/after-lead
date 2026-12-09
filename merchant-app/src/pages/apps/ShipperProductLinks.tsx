import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'
import { Check, ChevronDown, RefreshCw } from 'lucide-react'

import { APP_SEARCH_INPUT_PROPS, Button, Input, toast } from '@afterlead/ui'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { SearchResults } from '@/components/ui/search-results'

import { ShipperProductLinksSkeleton } from '@/components/skeletons/page-skeletons'
import { ApiError } from '@/lib/api'
import { useI18n } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import {
  fetchShipperLinkOptions,
  fetchShipperProductLinks,
  setShipperProductLink,
  syncShipper,
  type ShipperLinkRow,
  type ShipperLinkStatus,
} from '@/lib/shipper-api'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { sx } from '@/pages/settings/settings-ui'

type Filter = 'all' | 'linked' | 'not_created' | 'sku_missing'

const STATUS_TONE: Record<ShipperLinkStatus, string> = {
  linked: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
  not_created: 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200',
  sku_missing: 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100',
  duplicate: 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100',
}

const STATUS_LABEL = {
  linked: 'shipperProducts.status.linked',
  not_created: 'shipperProducts.status.notCreated',
  sku_missing: 'shipperProducts.status.skuMissing',
  duplicate: 'shipperProducts.status.duplicate',
} as const

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), ms)
    return () => window.clearTimeout(id)
  }, [value, ms])
  return debounced
}

/**
 * Shipper delivery only: every After Lead variant that can be sent, whether its product exists on Shipper
 * (linked by SKU = Référence, or by hand), and the button that reads the Shipper catalog.
 */
export function ShipperProductLinks({ token, canManage }: { token: string; canManage: boolean }) {
  const { t, formatDate } = useI18n()
  const scope = useQueryScope()
  const queryClient = useQueryClient()
  const location = useLocation()
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const debouncedSearch = useDebounced(search, 300)
  const filters = { search: debouncedSearch.trim(), status: filter === 'all' ? '' : filter, page }

  const tableQ = useQuery({
    queryKey: scope ? queryKeys.integrations.shipperLinkTable(scope, filters) : ['integrations', 'shipperLinks', 'off'],
    queryFn: () => fetchShipperProductLinks(token, { search: filters.search, status: filters.status, page }),
    enabled: Boolean(scope),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })
  const optionsQ = useQuery({
    queryKey: scope ? queryKeys.integrations.shipperLinkOptions(scope) : ['integrations', 'shipperLinks', 'options', 'off'],
    queryFn: () => fetchShipperLinkOptions(token),
    enabled: Boolean(scope),
    staleTime: 15_000,
  })

  const refresh = () => {
    if (scope) void queryClient.invalidateQueries({ queryKey: queryKeys.integrations.shipperLinks(scope) })
  }

  const sync = useMutation({
    mutationFn: () => syncShipper(token),
    onSuccess: (res) => {
      if (res.products) {
        toast.success(t('shipperProducts.synced', { products: res.products.products, linked: res.products.linked }))
      }
      refresh()
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : t('shipperProducts.loadError')),
  })

  const link = useMutation({
    mutationFn: (args: { variantId: string; mappingId: string | null }) =>
      setShipperProductLink(token, args.variantId, args.mappingId),
    onSuccess: (_res, args) => {
      toast.success(t(args.mappingId ? 'shipperProducts.link.saved' : 'shipperProducts.link.removed'))
      refresh()
    },
    onError: (err) =>
      toast.error(err instanceof ApiError && err.message ? err.message : t('shipperProducts.link.error')),
  })

  // Coming from the scan screen (« Voir les produits Shipper »): bring the table into view.
  useEffect(() => {
    if (location.hash !== '#shipper-products') return
    document.getElementById('shipper-products')?.scrollIntoView({ block: 'start' })
  }, [location.hash, tableQ.isSuccess])

  const data = tableQ.data
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const counts = data?.counts

  const chips: Array<{ id: Filter; label: string }> = [
    { id: 'all', label: t('shipperProducts.filter.all', { count: counts?.all ?? 0 }) },
    { id: 'linked', label: t('shipperProducts.filter.linked', { count: counts?.linked ?? 0 }) },
    { id: 'not_created', label: t('shipperProducts.filter.notCreated', { count: counts?.notCreated ?? 0 }) },
    { id: 'sku_missing', label: t('shipperProducts.filter.skuMissing', { count: counts?.skuMissing ?? 0 }) },
  ]

  return (
    <div id="shipper-products" className="scroll-mt-4 space-y-3 border-t border-neutral-100 pt-4 dark:border-white/[0.06]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className={sx.label}>{t('shipperProducts.title')}</h3>
          <p className="mt-1 text-[12.5px] leading-5 text-neutral-500">{t('shipperProducts.hint')}</p>
          <p className="mt-1 text-details text-neutral-500">
            {data?.lastProductSyncAt
              ? t('shipperProducts.lastSync', { date: formatDate(data.lastProductSyncAt) })
              : data
                ? t('shipperProducts.neverSynced')
                : null}
          </p>
        </div>
        {canManage ? (
          <Button type="button" size="sm" loading={sync.isPending} onClick={() => sync.mutate()}>
            <RefreshCw className="size-3.5" />
            {t('shipperProducts.sync')}
          </Button>
        ) : null}
      </div>

      {tableQ.isPending ? (
        <ShipperProductLinksSkeleton />
      ) : tableQ.isError ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-body-md text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {t('shipperProducts.loadError')}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={filter === chip.id}
                onClick={() => {
                  setFilter(chip.id)
                  setPage(1)
                }}
                className={cn(
                  'h-8 rounded-full border px-3 text-[12.5px] font-medium',
                  filter === chip.id
                    ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                    : 'border-neutral-200 text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-white/10',
                )}
              >
                {chip.label}
              </button>
            ))}
            <Input
              {...APP_SEARCH_INPUT_PROPS}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder={t('shipperProducts.search')}
              aria-label={t('shipperProducts.search')}
              className="ms-auto h-9 w-56 max-w-full"
            />
          </div>

          {data && data.rows.length ? (
            <div className="overflow-x-auto rounded-xl border border-surface-border bg-surface-2">
              <table className="w-full min-w-[640px] text-start text-body-md">
                <thead>
                  <tr className="border-b border-neutral-100 text-body-xs uppercase tracking-wide text-neutral-400 dark:border-white/[0.06]">
                    <th className="px-3 py-2 text-start font-medium">{t('shipperProducts.col.product')}</th>
                    <th className="px-3 py-2 text-start font-medium">{t('shipperProducts.col.sku')}</th>
                    <th className="px-3 py-2 text-start font-medium">{t('shipperProducts.col.shipper')}</th>
                    <th className="px-3 py-2 text-start font-medium">{t('shipperProducts.col.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <LinkRow
                      key={row.variantId}
                      row={row}
                      options={optionsQ.data?.options ?? []}
                      optionsLoading={optionsQ.isPending}
                      canManage={canManage}
                      busy={link.isPending}
                      onLink={(mappingId) => link.mutate({ variantId: row.variantId, mappingId })}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-neutral-300 px-3.5 py-6 text-center text-body-md text-neutral-500 dark:border-neutral-600">
              {t('shipperProducts.empty')}
            </p>
          )}

          {pages > 1 ? (
            <div className="flex items-center justify-end gap-2 text-[12.5px] text-neutral-500">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t('shipperProducts.prev')}
              </Button>
              <span>{t('shipperProducts.page', { page, pages })}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page >= pages}
                onClick={() => setPage((p) => Math.min(pages, p + 1))}
              >
                {t('shipperProducts.next')}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}

type ShipperLinkOption = {
  mappingId: string
  name: string | null
  sku: string | null
  linkedVariantId: string | null
}

function ShipperLinkPicker({
  value,
  options,
  variantId,
  optionsLoading,
  busy,
  noneLabel,
  chooseLabel,
  ariaLabel,
  onChange,
}: {
  value: string
  options: ShipperLinkOption[]
  variantId: string
  optionsLoading: boolean
  busy: boolean
  noneLabel: string
  chooseLabel: string
  ariaLabel: string
  onChange: (mappingId: string | null) => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const needle = q.trim()
  const filtered = useMemo(() => {
    const key = needle.toLowerCase()
    if (!key) return options
    return options.filter((o) => {
      const label = [o.name, o.sku].filter(Boolean).join(' · ').toLowerCase()
      return label.includes(key)
    })
  }, [options, needle])

  const selected = options.find((o) => o.mappingId === value)
  const selectedLabel = selected ? [selected.name, selected.sku].filter(Boolean).join(' · ') : null

  const optionButton = (o: ShipperLinkOption) => {
    const taken = o.linkedVariantId != null && o.linkedVariantId !== variantId
    const label = [o.name, o.sku].filter(Boolean).join(' · ')
    const display = taken ? t('shipperProducts.link.taken', { name: label }) : label
    return (
      <li key={o.mappingId}>
        <button
          type="button"
          disabled={taken}
          className={cn(
            'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-body-md hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-neutral-800',
            value === o.mappingId && 'bg-neutral-50 dark:bg-white/[0.06]',
          )}
          onClick={() => {
            if (taken) return
            onChange(o.mappingId)
            setOpen(false)
          }}
        >
          <Check className={cn('size-3.5 shrink-0', value !== o.mappingId && 'invisible')} />
          <span className="truncate font-medium">{display}</span>
        </button>
      </li>
    )
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQ('')
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          aria-label={ariaLabel}
          className={cn(sx.control, 'h-9 max-w-[280px] justify-between px-2.5 font-normal')}
        >
          <span className={cn('truncate text-start', !selectedLabel && 'text-neutral-400 dark:text-neutral-500')}>
            {selectedLabel ?? (value ? chooseLabel : noneLabel)}
          </span>
          <ChevronDown className="size-3.5 shrink-0 opacity-50" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[260px] p-0" align="start">
        <div className="border-b border-neutral-100 p-2 dark:border-neutral-800">
          <Input
            {...APP_SEARCH_INPUT_PROPS}
            className="h-8"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('shipperProducts.link.search')}
            autoFocus
          />
        </div>
        <div className="max-h-56 overflow-auto p-1">
          <ul>
            <li>
              <button
                type="button"
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-body-md hover:bg-neutral-100 dark:hover:bg-neutral-800',
                  !value && 'bg-neutral-50 dark:bg-white/[0.06]',
                )}
                onClick={() => {
                  onChange(null)
                  setOpen(false)
                }}
              >
                <Check className={cn('size-3.5 shrink-0', value && 'invisible')} />
                <span className="text-neutral-500">{noneLabel}</span>
              </button>
            </li>
          </ul>
          {needle ? (
            <SearchResults
              query={needle}
              isPending={optionsLoading}
              isFetching={false}
              isFetched={!optionsLoading}
              itemCount={filtered.length}
              emptyGeneric
              rowKind="text"
              listProps={{ className: 'p-0' }}
            >
              {filtered.map(optionButton)}
            </SearchResults>
          ) : optionsLoading ? (
            <SearchResults
              query=""
              isPending
              isFetching={false}
              isFetched={false}
              itemCount={0}
              rowKind="text"
              listProps={{ className: 'p-0' }}
            />
          ) : (
            <ul>{filtered.map(optionButton)}</ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function LinkRow({
  row,
  options,
  optionsLoading,
  canManage,
  busy,
  onLink,
}: {
  row: ShipperLinkRow
  options: ShipperLinkOption[]
  optionsLoading: boolean
  canManage: boolean
  busy: boolean
  onLink: (mappingId: string | null) => void
}) {
  const { t } = useI18n()
  const name = row.variantTitle ? `${row.productTitle} — ${row.variantTitle}` : row.productTitle
  const hint =
    row.status === 'not_created'
      ? t('shipperProducts.statusHint.notCreated', { sku: row.sku ?? '' })
      : row.status === 'sku_missing'
        ? t('shipperProducts.statusHint.skuMissing')
        : row.status === 'duplicate'
          ? t('shipperProducts.statusHint.duplicate', { sku: row.sku ?? '' })
          : null
  const current = row.shipper?.mappingId ?? ''
  return (
    <tr className="border-b border-neutral-100 last:border-b-0 dark:border-white/[0.06]">
      <td className="px-3 py-2.5 align-top">
        <div className="font-medium text-neutral-900 dark:text-neutral-100">{row.productTitle}</div>
        {row.variantTitle ? <div className="text-body-sm text-neutral-500">{row.variantTitle}</div> : null}
      </td>
      <td className="px-3 py-2.5 align-top font-mono text-body-sm" dir="ltr">
        {row.sku || '—'}
      </td>
      <td className="px-3 py-2.5 align-top">
        {canManage ? (
          <ShipperLinkPicker
            value={current}
            options={options}
            variantId={row.variantId}
            optionsLoading={optionsLoading}
            busy={busy}
            noneLabel={row.shipper ? t('shipperProducts.link.none') : t('shipperProducts.link.choose')}
            chooseLabel={t('shipperProducts.link.choose')}
            ariaLabel={t('shipperProducts.link.aria', { name })}
            onChange={onLink}
          />
        ) : (
          <span>{row.shipper ? [row.shipper.name, row.shipper.sku].filter(Boolean).join(' · ') : '—'}</span>
        )}
        {row.shipper?.manual ? (
          <div className="mt-1 text-body-xs text-neutral-500">{t('shipperProducts.link.manual')}</div>
        ) : null}
      </td>
      <td className="px-3 py-2.5 align-top">
        <span className={cn('inline-block rounded-md px-1.5 py-0.5 text-[11.5px] font-medium', STATUS_TONE[row.status])}>
          {t(STATUS_LABEL[row.status])}
        </span>
        {hint ? <div className="mt-1 max-w-[220px] text-[11.5px] leading-4 text-neutral-500">{hint}</div> : null}
      </td>
    </tr>
  )
}
