import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react'
import {
  formatStructureCode,
  normalizeAisle,
  WAREHOUSE_RACK_TYPES,
  type WarehouseRackType,
} from '@afterlead/shared'
import { Checkbox, toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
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

const NUM_INPUT = 'h-8 w-14 px-1 text-center tabular-nums md:text-[13px]'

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
      <SheetContent side="right" className="w-full gap-0 p-0 data-[side=right]:sm:max-w-[880px]">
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
  const allChecked = rows.length > 0 && rows.every((r) => r.include)
  const example = formatStructureCode(structure.namingRule, { aisle: 'A', rack: 1, level: 2, bin: 3, zone: zone || null })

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
      <SheetHeader className="border-b border-neutral-200 px-6 py-4 dark:border-white/[0.08]">
        <SheetTitle className="text-[17px] font-semibold">{t('wms.shelves.org.title')}</SheetTitle>
        <SheetDescription className="text-[13px]">{t('wms.shelves.org.help')}</SheetDescription>
      </SheetHeader>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="org-zone" className="text-[13px]">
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
            <Label htmlFor="org-type" className="text-[13px]">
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
            <Label htmlFor="org-rename" className="text-[13px] font-medium">
              {t('wms.shelves.org.rename', { example })}
            </Label>
            <p className="text-[12px] text-neutral-500">
              {rename ? t('wms.shelves.org.renameHelp') : t('wms.shelves.org.keepHelp')}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-white/[0.08]">
          <table className="w-full text-[13px]">
            <thead className="bg-neutral-50 text-[12px] text-neutral-500 dark:bg-white/[0.03]">
              <tr>
                <th className="w-10 px-3 py-2 text-start">
                  <Checkbox
                    checked={allChecked}
                    onCheckedChange={(v) => setRows((list) => list.map((r) => ({ ...r, include: Boolean(v) })))}
                    aria-label={t('wms.shelves.org.selectAll')}
                  />
                </th>
                <th className="px-2 py-2 text-start font-medium">{t('wms.shelves.org.col.code')}</th>
                <th className="px-1 py-2 text-center font-medium">{t('wms.shelves.org.col.aisle')}</th>
                <th className="px-1 py-2 text-center font-medium">{t('wms.shelves.org.col.rack')}</th>
                <th className="px-1 py-2 text-center font-medium">{t('wms.shelves.org.col.level')}</th>
                <th className="px-1 py-2 text-center font-medium">{t('wms.shelves.org.col.bin')}</th>
                <th className="px-3 py-2 text-start font-medium">{t('wms.shelves.org.col.result')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-white/[0.06]">
              {rows.map((r) => {
                const res = r.include ? result.get(r.locationId) : undefined
                const problem = res?.problem ?? null
                const field = (k: 'aisle' | 'rackNo' | 'levelNo' | 'binNo', label: MessageKey) => (
                  <td className="px-1 py-1.5 text-center">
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
                    />
                  </td>
                )
                return (
                  <tr key={r.locationId} className={cn(!r.include && 'opacity-60')}>
                    <td className="px-3 py-1.5">
                      <Checkbox
                        checked={r.include}
                        onCheckedChange={(v) => update(r.locationId, { include: Boolean(v) })}
                        aria-label={r.code}
                      />
                    </td>
                    <td dir="ltr" className="px-2 py-1.5 text-start font-mono text-[12px]">
                      {r.code}
                    </td>
                    {field('aisle', 'wms.shelves.org.col.aisle')}
                    {field('rackNo', 'wms.shelves.org.col.rack')}
                    {field('levelNo', 'wms.shelves.org.col.level')}
                    {field('binNo', 'wms.shelves.org.col.bin')}
                    <td className="px-3 py-1.5">
                      {!r.include ? (
                        <span className="text-[12px] text-neutral-400">{t('wms.shelves.org.skipped')}</span>
                      ) : !filled(r) ? (
                        <span className="text-[12px] text-amber-700 dark:text-amber-300">{t('wms.shelves.unorg.unknown')}</span>
                      ) : problem ? (
                        <span className="inline-flex items-center gap-1 text-[12px] text-rose-700 dark:text-rose-300">
                          <AlertTriangle className="size-3.5" />
                          {t(PROBLEM_LABEL[problem])}
                        </span>
                      ) : res ? (
                        <span dir="ltr" className="inline-flex items-center gap-1 font-mono text-[12px] text-emerald-700 dark:text-emerald-300">
                          {res.newCode !== r.code ? <ArrowRight className="size-3 rtl:rotate-180" /> : null}
                          {res.newCode}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-neutral-200 px-6 py-3 dark:border-white/[0.08]">
        <p className="flex items-center gap-1.5 text-[13px] text-neutral-600 dark:text-neutral-300">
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
