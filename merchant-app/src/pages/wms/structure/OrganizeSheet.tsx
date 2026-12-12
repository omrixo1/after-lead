import { useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react'
import {
  formatStructureCode,
  normalizeAisle,
  WAREHOUSE_RACK_TYPES,
  type WarehouseRackType,
} from '@afterlead/shared'
import { toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ModalBody, ModalHeader } from '@/components/ui/dialog'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { DataTable, type DataTableColumn } from '@/components/ui/data-table'
import { Switch } from '@/components/ui/switch'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  organizePlaces,
  previewOrganize,
  type OrganizeInput,
  type OrganizeProblem,
  type WarehouseStructure,
} from '@/lib/wms-structure-api'

import { matchZone } from './shelf-model'
import { RACK_TYPE_META, structureErrorMessage, useDebounced } from './structure-utils'
import { ZoneCombobox } from './ZoneCombobox'

type Row = {
  locationId: string
  code: string
  include: boolean
  aisle: string
  rackNo: string
  levelNo: string
  binNo: string
}

const PROBLEM_LABEL: Record<OrganizeProblem, MessageKey> = {
  NOT_FOUND: 'wms.shelves.org.problem.NOT_FOUND',
  SYSTEM: 'wms.shelves.org.problem.SYSTEM',
  ALREADY_ORGANIZED: 'wms.shelves.org.problem.ALREADY_ORGANIZED',
  RANGE: 'wms.shelves.org.problem.RANGE',
  SLOT_TAKEN: 'wms.shelves.org.problem.SLOT_TAKEN',
  DUPLICATE: 'wms.shelves.org.problem.DUPLICATE',
  CODE_TAKEN: 'wms.shelves.org.problem.CODE_TAKEN',
}

const NUM_INPUT = 'h-8 w-14 px-1 text-center tabular-nums md:text-body-md'

function toRows(structure: WarehouseStructure): Row[] {
  return structure.unorganized.items.map((p) => ({
    locationId: p.locationId,
    code: p.code,
    include: Boolean(p.detected),
    aisle: p.detected?.aisle ?? '',
    rackNo: p.detected ? String(p.detected.rackNo) : '',
    levelNo: p.detected ? String(p.detected.levelNo) : '',
    binNo: p.detected ? String(p.detected.binNo) : '',
  }))
}

const filled = (r: Row) => Boolean(normalizeAisle(r.aisle) && r.rackNo && r.levelNo && r.binNo)

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  warehouseId: string
  structure: WarehouseStructure
  onDone: () => Promise<void>
}

export function OrganizeSheet(props: Props) {
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent side="right" showCloseButton={false} className="w-full gap-0 p-0 data-[side=right]:sm:max-w-[880px]">
        {props.open ? <OrganizeBody {...props} /> : null}
      </SheetContent>
    </Sheet>
  )
}

function OrganizeBody({ onOpenChange, warehouseId, structure, onDone }: Props) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const [rows, setRows] = useState<Row[]>(() => toRows(structure))
  const [zone, setZone] = useState('')
  const [rackType, setRackType] = useState<WarehouseRackType>('SHELVING')
  const [rename, setRename] = useState(true)
  const [busy, setBusy] = useState(false)

  const matched = matchZone(structure.areas, zone)
  const chosen = rows.filter((r) => r.include && filled(r))
  const input: OrganizeInput = {
    items: chosen.map((r) => ({
      locationId: r.locationId,
      aisle: normalizeAisle(r.aisle),
      rackNo: Number.parseInt(r.rackNo, 10),
      levelNo: Number.parseInt(r.levelNo, 10),
      binNo: Number.parseInt(r.binNo, 10),
    })),
    renameCodes: rename,
    areaId: matched?.id ?? null,
    zoneName: matched ? null : zone.trim() || null,
    rackType,
  }
  const key = JSON.stringify(input)
  const debouncedKey = useDebounced(key, 300)
  const preview = useQuery({
    queryKey: scope
      ? queryKeys.wms.organizePreview(scope, warehouseId, debouncedKey)
      : ['wms', 'organizePreview', 'disabled'],
    queryFn: ({ signal }) => previewOrganize(token!, warehouseId, JSON.parse(debouncedKey) as OrganizeInput, signal),
    enabled: Boolean(token && scope && input.items.length),
    placeholderData: keepPreviousData,
    retry: false,
  })
  const stale = debouncedKey !== key
  const result = new Map((preview.data?.rows ?? []).map((r) => [r.locationId, r]))
  const issues = chosen.filter((r) => result.get(r.locationId)?.problem).length
  const ready = Boolean(input.items.length && preview.data?.ok && !stale && !preview.isFetching)

  const update = (id: string, patch: Partial<Row>) =>
    setRows((list) => list.map((r) => (r.locationId === id ? { ...r, ...patch } : r)))
  const selectedKeys = useMemo(
    () => new Set(rows.filter((r) => r.include).map((r) => r.locationId)),
    [rows],
  )
  const example = formatStructureCode(structure.namingRule, { aisle: 'A', rack: 1, level: 2, bin: 3, zone: zone || null })

  const organizeColumns = useMemo((): Array<DataTableColumn<Row>> => {
    const field = (r: Row, k: 'aisle' | 'rackNo' | 'levelNo' | 'binNo', label: MessageKey) => (
      <Input
        value={r[k]}
        inputMode={k === 'aisle' ? 'text' : 'numeric'}
        maxLength={k === 'aisle' ? 3 : 2}
        aria-label={`${t(label)} ${r.code}`}
        onChange={(e) => {
          const v = k === 'aisle' ? normalizeAisle(e.target.value) : e.target.value.replace(/\D/g, '')
          update(r.locationId, { [k]: v, include: true })
        }}
        className={NUM_INPUT}
        onClick={(e) => e.stopPropagation()}
      />
    )
    return [
      {
        id: 'code',
        header: t('wms.shelves.org.col.code'),
        primary: true,
        secondary: false,
        cell: (r) => (
          <span dir="ltr" className="font-mono text-body-sm">
            {r.code}
          </span>
        ),
      },
      {
        id: 'aisle',
        header: t('wms.shelves.org.col.aisle'),
        secondary: false,
        className: 'text-center',
        cell: (r) => field(r, 'aisle', 'wms.shelves.org.col.aisle'),
      },
      {
        id: 'rack',
        header: t('wms.shelves.org.col.rack'),
        secondary: false,
        className: 'text-center',
        cell: (r) => field(r, 'rackNo', 'wms.shelves.org.col.rack'),
      },
      {
        id: 'level',
        header: t('wms.shelves.org.col.level'),
        secondary: true,
        className: 'text-center',
        cell: (r) => field(r, 'levelNo', 'wms.shelves.org.col.level'),
      },
      {
        id: 'bin',
        header: t('wms.shelves.org.col.bin'),
        secondary: true,
        className: 'text-center',
        cell: (r) => field(r, 'binNo', 'wms.shelves.org.col.bin'),
      },
      {
        id: 'result',
        header: t('wms.shelves.org.col.result'),
        secondary: true,
        cell: (r) => {
          const res = r.include ? result.get(r.locationId) : undefined
          const problem = res?.problem ?? null
          if (!r.include) {
            return <span className="text-body-sm text-content-secondary">{t('wms.shelves.org.skipped')}</span>
          }
          if (!filled(r)) {
            return <span className="text-body-sm text-amber-700 dark:text-amber-300">{t('wms.shelves.unorg.unknown')}</span>
          }
          if (problem) {
            return (
              <span className="inline-flex items-center gap-1 text-body-sm text-rose-700 dark:text-rose-300">
                <AlertTriangle className="size-3.5" />
                {t(PROBLEM_LABEL[problem])}
              </span>
            )
          }
          if (res) {
            return (
              <span dir="ltr" className="inline-flex items-center gap-1 font-mono text-body-sm text-emerald-700 dark:text-emerald-300">
                {res.newCode !== r.code ? <ArrowRight className="size-3 rtl:rotate-180" /> : null}
                {res.newCode}
              </span>
            )
          }
          return null
        },
      },
    ]
  }, [t, result])

  const apply = async () => {
    if (!token || !ready) return
    setBusy(true)
    try {
      const res = await organizePlaces(token, warehouseId, input)
      toast.success(t('wms.shelves.org.done', { n: res.organized }))
      await onDone()
      onOpenChange(false)
    } catch (e) {
      toast.error(structureErrorMessage(e, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ModalHeader
        title={t('wms.shelves.org.title')}
        description={t('wms.shelves.org.help')}
        onClose={() => onOpenChange(false)}
      />

      <ModalBody className="min-h-0 flex-1 space-y-5 px-6 py-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="org-zone" className="text-label">
              {t('wms.shelves.wiz.zone.label')}
            </Label>
            <ZoneCombobox
              id="org-zone"
              areas={structure.areas}
              value={zone}
              onChange={setZone}
              placeholder={t('wms.shelves.wiz.zone.placeholder')}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="org-type" className="text-label">
              {t('wms.shelves.org.type')}
            </Label>
            <Select value={rackType} onValueChange={(v) => setRackType(v as WarehouseRackType)}>
              <SelectTrigger id="org-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WAREHOUSE_RACK_TYPES.map((rt) => (
                  <SelectItem key={rt} value={rt}>
                    {t(RACK_TYPE_META[rt].label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-neutral-200 px-3.5 py-3 dark:border-white/10">
          <Switch id="org-rename" checked={rename} onCheckedChange={setRename} className="mt-0.5" />
          <div className="min-w-0">
            <Label htmlFor="org-rename" className="text-label">
              {t('wms.shelves.org.rename', { example })}
            </Label>
            <p className="text-label-sm text-neutral-500">
              {rename ? t('wms.shelves.org.renameHelp') : t('wms.shelves.org.keepHelp')}
            </p>
          </div>
        </div>

        <DataTable
          rows={rows}
          columns={organizeColumns}
          rowKey={(r) => r.locationId}
          pageSize={Math.max(rows.length, 1)}
          selection={{
            selectedKeys,
            onChange: (next) =>
              setRows((list) => list.map((r) => ({ ...r, include: next.has(r.locationId) }))),
          }}
          aria-label={t('wms.shelves.org.title')}
        />
      </ModalBody>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-neutral-200 px-6 py-3 dark:border-white/[0.08]">
        <p className="flex items-center gap-1.5 text-body-md text-neutral-600 dark:text-neutral-300">
          {issues ? (
            <AlertTriangle className="size-4 text-rose-600" />
          ) : ready ? (
            <CheckCircle2 className="size-4 text-emerald-600" />
          ) : null}
          {t('wms.shelves.org.summary', { n: chosen.length, issues })}
        </p>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button onClick={() => void apply()} loading={busy} disabled={!ready || busy}>
            {t('wms.shelves.org.apply', { n: chosen.length })}
          </Button>
        </div>
      </div>
    </div>
  )
}
