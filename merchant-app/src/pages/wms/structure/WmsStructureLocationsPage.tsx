import { useCallback, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Inbox, MapPin, Printer, Rows3, Search, Settings2, Shuffle, Warehouse as WarehouseIcon } from 'lucide-react'
import { aisleOrdinal } from '@afterlead/shared'
import { AnimatedTabs, Checkbox, EmptyState, ListToolbar, PageHeader, typo } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { DataTable, DataTableCell, DataTableRow, type DataColumn } from '@/components/data-table'
import { StickyTableShell, useStickyTableChrome } from '@/components/layout/StickyTableShell'
import { WMS_LOCATIONS_SKELETON, WmsLocationsSkeleton } from '@/components/skeletons/page-skeletons'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useI18n } from '@/lib/i18n'
import { localizeLayoutName } from '@/pages/wms/layout/layout-names'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  fetchStructure,
  fetchStructureLocations,
  type StructureLocationFilters,
  type StructureLocationRow,
} from '@/lib/wms-structure-api'

import { DeactivateFlow, type DeactivateRequest } from './DeactivateFlow'
import { LocationDrawer } from './LocationDrawer'
import { aisleToViews, type ShelfUnitView } from './shelf-model'
import { ShelfFront } from './shelf-visual'
import { FillDot } from './structure-ui'
import { PrintLabelsDialog, type PrintRequest } from './PrintLabelsDialog'
import { FILL_LABEL, RACK_TYPE_META, useCanEditStructure, useDebounced, useLabelFormat, useWmsWarehouse } from './structure-utils'

const ALL = '__all__'
const NO_ZONE = 'none'
const GROUP_GENERAL = '__general__'
const GROUP_UNORGANIZED = '__unorganized__'
const GROUP_SYSTEM = '__system__'

const LOCATIONS_TABLE_COLUMNS = WMS_LOCATIONS_SKELETON.columnWidths

export function WmsStructureLocationsPage() {
  const { token } = useAuth()
  const scope = useQueryScope()
  const qc = useQueryClient()
  const { t } = useI18n()
  const chrome = useStickyTableChrome()
  const canEdit = useCanEditStructure()
  const { warehouseId, warehouses, loading: whLoading } = useWmsWarehouse()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('q') ?? '')
  const [areaId, setAreaId] = useState(params.get('zone') ?? ALL)
  const [aisle, setAisle] = useState(params.get('aisle') ?? ALL)
  const [fill, setFill] = useState<NonNullable<StructureLocationFilters['fill']>>(
    (params.get('fill') as StructureLocationFilters['fill']) || '',
  )
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [openId, setOpenId] = useState<string | null>(params.get('open'))
  const [deactivate, setDeactivate] = useState<DeactivateRequest>(null)
  const [labelFormat] = useLabelFormat()
  const [printReq, setPrintReq] = useState<PrintRequest>(null)
  const q = useDebounced(search.trim(), 300)

  const filters: StructureLocationFilters = useMemo(
    () => ({
      q: q || undefined,
      areaId: areaId === ALL ? undefined : areaId,
      aisle: aisle === ALL ? undefined : aisle,
      fill: fill || undefined,
    }),
    [q, areaId, aisle, fill],
  )

  const structureQ = useQuery({
    queryKey: scope && warehouseId ? queryKeys.wms.structure(scope, warehouseId) : ['wms', 'structure', 'disabled'],
    queryFn: () => fetchStructure(token!, warehouseId!),
    enabled: Boolean(token && scope && warehouseId),
  })
  const listQ = useQuery({
    queryKey:
      scope && warehouseId
        ? queryKeys.wms.locations(scope, warehouseId, filters)
        : ['wms', 'locations', 'disabled'],
    queryFn: () => fetchStructureLocations(token!, warehouseId!, filters),
    enabled: Boolean(token && scope && warehouseId),
    placeholderData: keepPreviousData,
  })
  const rows = useMemo(() => listQ.data?.rows ?? [], [listQ.data])

  const refresh = useCallback(() => {
    if (scope) void qc.invalidateQueries({ queryKey: queryKeys.wms.all(scope) })
  }, [qc, scope])
  const closeDeactivate = useCallback(() => setDeactivate(null), [])

  const setFilterParam = (key: string, value: string) => {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value && value !== ALL) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  }

  const openRow = (id: string | null) => {
    setOpenId(id)
    setFilterParam('open', id ?? '')
  }

  const productHits = useMemo(() => {
    const byVariant = new Map<string, { label: string; total: number; bins: Array<{ code: string; qty: number }> }>()
    for (const r of rows) {
      for (const m of r.matches) {
        const entry = byVariant.get(m.variantId) ?? { label: m.sku ?? m.title, total: 0, bins: [] }
        entry.total += m.qty
        entry.bins.push({ code: r.code, qty: m.qty })
        byVariant.set(m.variantId, entry)
      }
    }
    return [...byVariant.values()].slice(0, 3)
  }, [rows])

  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const generalId = structureQ.data?.generalStock?.locationId ?? null
  /** General stock pinned first, then aisles in walking order, then unorganized, then system places. */
  const groups = useMemo(() => {
    const byKey = new Map<string, StructureLocationRow[]>()
    for (const r of rows) {
      const key = r.aisle
        ? r.aisle
        : r.id === generalId
          ? GROUP_GENERAL
          : r.isSystem
            ? GROUP_SYSTEM
            : GROUP_UNORGANIZED
      byKey.set(key, [...(byKey.get(key) ?? []), r])
    }
    const rank = (k: string) =>
      k === GROUP_GENERAL ? 0 : k === GROUP_UNORGANIZED ? 2 : k === GROUP_SYSTEM ? 3 : 1
    return [...byKey.entries()].sort(
      ([a], [b]) =>
        rank(a) - rank(b) || aisleOrdinal(a) - aisleOrdinal(b) || a.localeCompare(b, 'en', { numeric: true }),
    )
  }, [rows, generalId])
  const aisleViews = useMemo(() => {
    const map = new Map<string, ShelfUnitView[]>()
    for (const z of structureQ.data?.zones ?? []) for (const a of z.aisles) map.set(a.aisle, aisleToViews(a))
    return map
  }, [structureQ.data])
  const toggleGroup = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id))
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const columns: DataColumn[] = [
    {
      id: 'sel',
      width: LOCATIONS_TABLE_COLUMNS[0],
      header: (
        <Checkbox
          checked={allSelected}
          onCheckedChange={toggleAll}
          aria-label={t('wms.structure.locations.selectAll')}
        />
      ),
    },
    { id: 'code', width: LOCATIONS_TABLE_COLUMNS[1], header: t('wms.structure.col.code') },
    { id: 'zone', width: LOCATIONS_TABLE_COLUMNS[2], header: t('wms.structure.col.zone') },
    { id: 'type', width: LOCATIONS_TABLE_COLUMNS[3], header: t('wms.structure.col.type') },
    { id: 'cap', width: LOCATIONS_TABLE_COLUMNS[4], header: t('wms.structure.col.capacity'), align: 'end' },
    { id: 'qty', width: LOCATIONS_TABLE_COLUMNS[5], header: t('wms.structure.col.qty'), align: 'end' },
    { id: 'products', width: LOCATIONS_TABLE_COLUMNS[6], header: t('wms.structure.col.products') },
    { id: 'status', width: LOCATIONS_TABLE_COLUMNS[7], header: t('wms.structure.col.status') },
  ]

  const header = (
    <PageHeader
      title={t('nav.warehouse.locations')}
      actions={
        <>
          <Button
            variant="secondary"
            disabled={!selected.size}
            onClick={() => setPrintReq({ ids: [...selected], name: 'selection' })}
          >
            <Printer className="size-3.5" />
            {t('wms.structure.action.printLabels', { n: selected.size })}
          </Button>
          <Button asChild>
            <Link to="/app/wms/structure">
              <Rows3 className="size-3.5" />
              {t('wms.structure.title')}
            </Link>
          </Button>
        </>
      }
    />
  )

  if (whLoading || (warehouseId && structureQ.isLoading && !listQ.data)) {
    return (
      <div className="p-4 md:p-5">
        <WmsLocationsSkeleton />
      </div>
    )
  }

  if (!warehouseId || !warehouses.length) {
    return (
      <div className="p-4 md:p-5">
        {header}
        <EmptyState
          icon={WarehouseIcon}
          title={t('wms.structure.noWarehouse.title')}
          description={t('wms.structure.noWarehouse.body')}
        />
      </div>
    )
  }

  const structure = structureQ.data
  const filterCount = [areaId !== ALL, aisle !== ALL, Boolean(fill)].filter(Boolean).length

  return (
    <StickyTableShell className="h-full min-h-0" contentClassName="flex flex-col gap-4 p-4 md:p-5">
      {header}

      <div className="min-w-0 overflow-visible rounded-xl border border-surface-border bg-surface-2 shadow-card">
        <DataTable
          bare
          label={t('nav.warehouse.locations')}
          stickyTop={chrome.stickyTop}
          stickyChromeRef={chrome.stickyChromeRef}
          stickyChromeStuck={chrome.stickyChromeStuck}
          stickyAddon={
            <div ref={chrome.toolbarRowRef}>
              <ListToolbar
                search={search}
                onSearchChange={(v) => {
                  setSearch(v)
                  setFilterParam('q', v.trim())
                }}
                searchPlaceholder={t('wms.structure.locations.search')}
                filterCount={filterCount}
                trailing={
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Select
                      value={areaId}
                      onValueChange={(v) => {
                        setAreaId(v)
                        setFilterParam('zone', v)
                      }}
                    >
                      <SelectTrigger size="sm" className="h-10 w-40" aria-label={t('wms.structure.col.zone')}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>{t('wms.structure.locations.allZones')}</SelectItem>
                        {structure?.areas.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {localizeLayoutName(a.name, t)}
                          </SelectItem>
                        ))}
                        <SelectItem value={NO_ZONE}>{t('wms.structure.zone.none')}</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select
                      value={aisle}
                      onValueChange={(v) => {
                        setAisle(v)
                        setFilterParam('aisle', v)
                      }}
                    >
                      <SelectTrigger size="sm" className="h-10 w-36" aria-label={t('wms.structure.form.aisle')}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={ALL}>{t('wms.structure.locations.allAisles')}</SelectItem>
                        {structure?.aisles.map((a) => (
                          <SelectItem key={a} value={a}>
                            {t('wms.structure.tree.aisle', { aisle: a })}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <AnimatedTabs
                      ariaLabel={t('wms.structure.col.status')}
                      value={fill || 'all'}
                      onChange={(id) => {
                        const v = id === 'all' ? '' : (id as 'empty' | 'partial' | 'full')
                        setFill(v)
                        setFilterParam('fill', v)
                      }}
                      items={[
                        { id: 'all', label: t('wms.structure.locations.all') },
                        { id: 'empty', label: t(FILL_LABEL.empty) },
                        { id: 'partial', label: t(FILL_LABEL.partial) },
                        { id: 'full', label: t(FILL_LABEL.full) },
                      ]}
                    />
                  </div>
                }
              />

              {q && productHits.length ? (
                <div className="space-y-1.5 border-b border-neutral-200 bg-sky-50/60 px-4 py-3 dark:border-white/[0.08] dark:bg-sky-500/10">
                  {productHits.map((h) => (
                    <p key={h.label} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
                      <MapPin className="size-3.5 text-sky-600 dark:text-sky-300" />
                      <span className="font-medium">
                        {t('wms.structure.locations.found', { product: h.label, n: h.bins.length, units: h.total })}
                      </span>
                      {h.bins.slice(0, 8).map((b) => (
                        <span
                          key={b.code}
                          className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] shadow-[0_0_0_1px_rgba(0,0,0,0.06)]"
                        >
                          {b.code} · {b.qty}
                        </span>
                      ))}
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
          }
          columns={columns}
          loading={listQ.isLoading}
          isEmpty={!listQ.isLoading && rows.length === 0}
          empty={
            <EmptyState
              icon={q ? Search : MapPin}
              title={q ? t('wms.structure.locations.noMatch', { q }) : t('wms.structure.locations.empty')}
              action={
                !q ? (
                  <Button asChild size="sm">
                    <Link to="/app/wms/structure">{t('wms.structure.action.addRacks')}</Link>
                  </Button>
                ) : undefined
              }
            />
          }
          footer={
            listQ.data ? (
              <span className={typo.meta}>
                {listQ.data.truncated
                  ? t('wms.structure.locations.truncated', { n: rows.length, total: listQ.data.total })
                  : t('wms.structure.locations.count', { n: listQ.data.total })}
              </span>
            ) : undefined
          }
        >
          {groups.flatMap(([groupAisle, groupRows]) => {
            const isCollapsed = collapsed.has(groupAisle)
            const isAisle = ![GROUP_GENERAL, GROUP_UNORGANIZED, GROUP_SYSTEM].includes(groupAisle)
            const views = isAisle ? aisleViews.get(groupAisle) : undefined
            const used = groupRows.filter((r) => r.onHand > 0).length
            const GroupIcon = groupAisle === GROUP_GENERAL ? Inbox : groupAisle === GROUP_UNORGANIZED ? Shuffle : Settings2
            const groupTitle = isAisle
              ? t('wms.structure.tree.aisle', { aisle: groupAisle })
              : groupAisle === GROUP_GENERAL
                ? t('wms.shelves.general.title')
                : groupAisle === GROUP_UNORGANIZED
                  ? t('wms.shelves.unorg.title')
                  : t('wms.shelves.loc.system')
            const head = (
              <tr
                key={`group-${groupAisle}`}
                className="border-b border-neutral-100 bg-neutral-50/80 dark:border-white/[0.06] dark:bg-white/[0.02]"
              >
                <td colSpan={columns.length} className="px-3 py-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => toggleGroup(groupAisle)}
                    aria-expanded={!isCollapsed}
                    className="h-auto w-full justify-start gap-3 px-1 py-0.5 text-start font-normal aria-expanded:bg-transparent dark:aria-expanded:bg-transparent"
                  >
                    <ChevronRight
                      className={cn(
                        'size-4 shrink-0 text-neutral-400 transition-transform duration-150',
                        isCollapsed ? 'rtl:-scale-x-100' : 'rotate-90',
                      )}
                    />
                    {isAisle ? (
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-[16px] font-bold text-primary">
                        {groupAisle}
                      </span>
                    ) : (
                      <span
                        className={cn(
                          'flex size-8 shrink-0 items-center justify-center rounded-lg',
                          groupAisle === GROUP_UNORGANIZED
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : 'bg-neutral-100 text-neutral-600 dark:bg-white/10 dark:text-neutral-300',
                        )}
                      >
                        <GroupIcon className="size-4" />
                      </span>
                    )}
                    <span className="text-[13px] font-semibold">{groupTitle}</span>
                    {views ? <ShelfFront units={views} size="xs" maxUnits={10} className="w-40" /> : null}
                    <span className="ms-auto text-[12px] tabular-nums text-neutral-500">
                      {t(groupRows.length === 1 ? 'wms.shelves.loc.groupCountOne' : 'wms.shelves.loc.groupCount', { n: groupRows.length })}
                      {' · '}
                      {t(used <= 1 ? 'wms.shelves.loc.groupUsedOne' : 'wms.shelves.loc.groupUsed', { n: used })}
                    </span>
                  </Button>
                </td>
              </tr>
            )
            return [
              head,
              ...(isCollapsed ? [] : groupRows).map((r) => (
                <DataTableRow key={r.id} selected={openId === r.id} onOpen={() => openRow(r.id)}>
                  <DataTableCell>
                    <Checkbox
                      checked={selected.has(r.id)}
                      onCheckedChange={() => toggle(r.id)}
                      aria-label={r.code}
                      onClick={(e) => e.stopPropagation()}
                    />
                  </DataTableCell>
                  <DataTableCell>
                    <span className="font-mono text-[13px] font-medium">{r.code}</span>
                    {r.isSystem ? (
                      <span className="ms-2 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-500 dark:bg-white/10">
                        {t('wms.structure.locations.system')}
                      </span>
                    ) : null}
                  </DataTableCell>
                  <DataTableCell className="text-neutral-600 dark:text-neutral-300">
                    {r.areaName ?? (r.aisle ? t('wms.structure.zone.none') : r.zoneName)}
                  </DataTableCell>
                  <DataTableCell className="text-neutral-600 dark:text-neutral-300">
                    {r.rackType ? t(RACK_TYPE_META[r.rackType].label) : '—'}
                  </DataTableCell>
                  <DataTableCell align="end" className="tabular-nums">
                    {r.capacity ?? '—'}
                  </DataTableCell>
                  <DataTableCell align="end" className="font-medium tabular-nums">
                    {r.onHand}
                  </DataTableCell>
                  <DataTableCell>
                    {r.matches.length ? (
                      <span className="truncate text-[12px] font-medium text-sky-700 dark:text-sky-300">
                        {r.matches.map((m) => `${m.sku ?? m.title} × ${m.qty}`).join(' · ')}
                      </span>
                    ) : (
                      <span className={cn('text-[12px]', r.productCount ? '' : 'text-neutral-400')}>
                        {t('wms.structure.locations.productCount', { n: r.productCount })}
                      </span>
                    )}
                  </DataTableCell>
                  <DataTableCell>
                    <span className="inline-flex items-center gap-1.5 text-[12px]">
                      <FillDot fill={r.fill} />
                      {t(FILL_LABEL[r.fill])}
                    </span>
                  </DataTableCell>
                </DataTableRow>
              )),
            ]
          })}
        </DataTable>
      </div>

      <LocationDrawer
        warehouseId={warehouseId}
        locationId={openId}
        canEdit={canEdit}
        labelFormat={labelFormat}
        onClose={() => openRow(null)}
        onDeactivate={(id, code) => {
          openRow(null)
          setDeactivate({ scope: { locationIds: [id] }, label: code })
        }}
      />
      <DeactivateFlow warehouseId={warehouseId} request={deactivate} onClose={closeDeactivate} onDone={refresh} />
      <PrintLabelsDialog request={printReq} onClose={() => setPrintReq(null)} />
    </StickyTableShell>
  )
}
