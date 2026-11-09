import { forwardRef, useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AlertTriangle, Loader2, Plus, Sparkles } from 'lucide-react'
import {
  normalizeAisle,
  STRUCTURE_LIMITS,
  validateRackPlan,
  WAREHOUSE_RACK_TYPES,
  type WarehouseRackType,
} from '@afterlead/shared'
import { SurfaceCard, toast, typo } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import { createRacks, previewRacks, type RacksInput, type WarehouseStructure } from '@/lib/wms-structure-api'

import { RACK_TYPE_META, structureErrorMessage, useDebounced } from './structure-utils'

/** `aisle` set = "add racks to this aisle" (starts at 1 rack); omitted = only pick the zone. */
export type RackPrefill = { areaId: string | null; aisle?: string; nonce: number }

const NO_ZONE = '__none__'
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

function nextFreeAisle(used: string[]) {
  for (const l of LETTERS) if (!used.includes(l)) return l
  return 'AA'
}

function toInt(v: string) {
  const n = Number.parseInt(v, 10)
  return Number.isFinite(n) ? n : 0
}

type Props = {
  warehouseId: string
  structure: WarehouseStructure
  canEdit: boolean
  prefill: RackPrefill | null
  onAddZone: () => void
  onCreated: () => void
}

export const AddRacksPanel = forwardRef<HTMLDivElement, Props>(function AddRacksPanel(
  { warehouseId, structure, canEdit, prefill, onAddZone, onCreated },
  ref,
) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()
  const [areaId, setAreaId] = useState<string>(structure.areas[0]?.id ?? NO_ZONE)
  const [rackType, setRackType] = useState<WarehouseRackType>('SHELVING')
  const [aisle, setAisle] = useState(() => nextFreeAisle(structure.aisles))
  const [rackCount, setRackCount] = useState('4')
  const [levels, setLevels] = useState('3')
  const [bins, setBins] = useState('4')
  const [capacity, setCapacity] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!prefill) return
    setAreaId(prefill.areaId ?? NO_ZONE)
    if (prefill.aisle === undefined) return
    setAisle(prefill.aisle)
    setRackCount('1')
  }, [prefill])

  useEffect(() => {
    if (areaId !== NO_ZONE && !structure.areas.some((a) => a.id === areaId)) {
      setAreaId(structure.areas[0]?.id ?? NO_ZONE)
    }
  }, [structure.areas, areaId])

  const input: RacksInput = useMemo(
    () => ({
      areaId: areaId === NO_ZONE ? null : areaId,
      rackType,
      aisle: normalizeAisle(aisle),
      rackCount: toInt(rackCount),
      levels: toInt(levels),
      binsPerLevel: toInt(bins),
      capacity: capacity.trim() ? toInt(capacity) : null,
    }),
    [areaId, rackType, aisle, rackCount, levels, bins, capacity],
  )
  const localError = validateRackPlan(input)
  const debouncedKey = useDebounced(JSON.stringify(input), 250)
  const debounced = useMemo(() => JSON.parse(debouncedKey) as RacksInput, [debouncedKey])

  const preview = useQuery({
    queryKey: scope
      ? [...queryKeys.wms.all(scope), 'rackPreview', warehouseId, debouncedKey, structure.totals.bins]
      : ['wms', 'rackPreview', 'disabled'],
    queryFn: ({ signal }) => previewRacks(token!, warehouseId, debounced, signal),
    enabled: Boolean(token && scope && canEdit && !validateRackPlan(debounced)),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: false,
  })

  const data = !localError ? preview.data : undefined
  const conflicts = data?.conflicts ?? []
  const stale = debouncedKey !== JSON.stringify(input)

  const submit = async () => {
    if (!token || localError || busy || conflicts.length) return
    setBusy(true)
    try {
      const res = await createRacks(token, warehouseId, input)
      toast.success(t('wms.structure.form.created', { n: res.created, first: res.first ?? '', last: res.last ?? '' }))
      onCreated()
      setAisle(nextFreeAisle([...structure.aisles, input.aisle]))
    } catch (e) {
      toast.error(structureErrorMessage(e, t))
    } finally {
      setBusy(false)
    }
  }

  const pickType = (type: WarehouseRackType) => {
    setRackType(type)
    if (type === 'FLOOR_AREA') {
      setLevels('1')
    } else if (type === 'PALLET_RACK') {
      setBins((b) => (toInt(b) > 3 ? '3' : b))
    } else if (type === 'BIN_WALL') {
      setLevels((l) => (toInt(l) < 5 ? '6' : l))
      setBins((b) => (toInt(b) < 6 ? '8' : b))
    }
  }

  const numberField = (
    id: string,
    label: MessageKey,
    value: string,
    set: (v: string) => void,
    max: number,
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-[12px] text-neutral-600 dark:text-neutral-300">
        {t(label)}
      </Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        value={value}
        disabled={!canEdit}
        onChange={(e) => set(e.target.value)}
        className="tabular-nums"
      />
    </div>
  )

  return (
    <div ref={ref} className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <SurfaceCard className="p-4 md:p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className={typo.sectionTitle}>{t('wms.structure.form.title')}</h2>
            <p className={cn(typo.secondary, 'mt-0.5')}>{t('wms.structure.form.subtitle')}</p>
          </div>
        </div>

        <div className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label className="text-[12px] text-neutral-600 dark:text-neutral-300">
                {t('wms.structure.form.zone')}
              </Label>
              <Select value={areaId} onValueChange={setAreaId} disabled={!canEdit}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {structure.areas.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                  <SelectItem value={NO_ZONE}>{t('wms.structure.zone.none')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button type="button" variant="outline" disabled={!canEdit} onClick={onAddZone}>
              <Plus className="size-4" />
              {t('wms.structure.zone.add')}
            </Button>
          </div>

          <div className="space-y-1.5">
            <span className="text-[12px] font-medium text-neutral-600 dark:text-neutral-300">
              {t('wms.structure.form.rackType')}
            </span>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" role="radiogroup">
              {WAREHOUSE_RACK_TYPES.map((type) => {
                const meta = RACK_TYPE_META[type]
                const Icon = meta.icon
                const active = rackType === type
                return (
                  <Button
                    key={type}
                    type="button"
                    variant="secondary"
                    role="radio"
                    aria-checked={active}
                    disabled={!canEdit}
                    onClick={() => pickType(type)}
                    className={cn(
                      'h-auto flex-col items-start justify-start gap-1 whitespace-normal rounded-[10px] px-3 py-2.5 text-start',
                      active && 'border-primary bg-primary/5 ring-1 ring-primary/30 hover:bg-primary/5',
                    )}
                  >
                    <Icon className={cn('size-4', active ? 'text-primary' : 'text-neutral-500')} />
                    <span className="text-[13px] font-medium">{t(meta.label)}</span>
                    <span className="text-[11px] font-normal leading-4 text-neutral-500">{t(meta.hint)}</span>
                  </Button>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-5">
            <div className="space-y-1.5">
              <Label htmlFor="rack-aisle" className="text-[12px] text-neutral-600 dark:text-neutral-300">
                {t('wms.structure.form.aisle')}
              </Label>
              <Input
                id="rack-aisle"
                value={aisle}
                maxLength={STRUCTURE_LIMITS.aisleMaxLength}
                disabled={!canEdit}
                onChange={(e) => setAisle(normalizeAisle(e.target.value))}
                className="font-mono uppercase"
              />
            </div>
            {numberField('rack-count', 'wms.structure.form.racks', rackCount, setRackCount, STRUCTURE_LIMITS.racks)}
            {numberField('rack-levels', 'wms.structure.form.levels', levels, setLevels, STRUCTURE_LIMITS.levels)}
            {numberField('rack-bins', 'wms.structure.form.bins', bins, setBins, STRUCTURE_LIMITS.bins)}
            <div className="space-y-1.5">
              <Label htmlFor="rack-capacity" className="text-[12px] text-neutral-600 dark:text-neutral-300">
                {t('wms.structure.form.capacity')}
              </Label>
              <Input
                id="rack-capacity"
                type="number"
                inputMode="numeric"
                min={1}
                placeholder={t('wms.structure.form.capacityNone')}
                value={capacity}
                disabled={!canEdit}
                onChange={(e) => setCapacity(e.target.value)}
                className="tabular-nums"
              />
            </div>
          </div>
          <p className={typo.meta}>{t('wms.structure.form.help')}</p>
        </div>
      </SurfaceCard>

      <SurfaceCard className="flex flex-col p-4 md:p-5">
        <div className="mb-3 flex items-center gap-2">
          <Sparkles className="size-4 text-primary" />
          <h2 className={typo.sectionTitle}>{t('wms.structure.preview.title')}</h2>
          {preview.isFetching || stale ? (
            <Loader2 className="ms-auto size-3.5 animate-spin text-neutral-400" />
          ) : null}
        </div>

        {localError ? (
          <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-[13px] text-amber-900 dark:text-amber-100">
            {t(`wms.structure.err.${localError}` as MessageKey, { detail: '' })}
          </p>
        ) : data ? (
          <div className={cn('flex min-h-0 flex-1 flex-col gap-3 transition-opacity', stale && 'opacity-60')}>
            <div>
              <p className="text-[28px] font-semibold leading-8 tabular-nums">{data.count}</p>
              <p className={typo.secondary}>
                {t('wms.structure.preview.summary', {
                  n: data.count,
                  first: data.first ?? '',
                  last: data.last ?? '',
                })}
              </p>
              <p className={cn(typo.meta, 'mt-1')}>
                {t('wms.structure.preview.racks', {
                  aisle: input.aisle,
                  from: String(data.startRack).padStart(2, '0'),
                  to: String(data.startRack + input.rackCount - 1).padStart(2, '0'),
                })}
              </p>
            </div>
            <div className="flex max-h-44 flex-wrap content-start gap-1.5 overflow-y-auto">
              {data.codes.slice(0, 60).map((code) => (
                <span
                  key={code}
                  className={cn(
                    'rounded-md px-1.5 py-0.5 font-mono text-[11px]',
                    conflicts.includes(code)
                      ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                      : 'bg-neutral-100 text-neutral-700 dark:bg-white/[0.06] dark:text-neutral-200',
                  )}
                >
                  {code}
                </span>
              ))}
              {data.count > 60 ? (
                <span className="px-1.5 py-0.5 text-[11px] text-neutral-500">
                  {t('wms.structure.preview.more', { n: data.count - 60 })}
                </span>
              ) : null}
            </div>
            {conflicts.length ? (
              <p className="flex items-start gap-2 rounded-lg bg-rose-500/10 px-3 py-2 text-[12px] text-rose-800 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                {t('wms.structure.preview.conflicts', { codes: conflicts.slice(0, 5).join(', ') })}
              </p>
            ) : null}
            <div className="mt-auto pt-2">
              <Button
                type="button"
                className="w-full"
                disabled={!canEdit || busy || stale || Boolean(conflicts.length)}
                onClick={() => void submit()}
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                {t('wms.structure.preview.create', { n: data.count })}
              </Button>
            </div>
          </div>
        ) : preview.isError ? (
          <p className="text-[13px] text-destructive">{structureErrorMessage(preview.error, t)}</p>
        ) : (
          <div className="flex flex-1 items-center justify-center py-10">
            <Loader2 className="size-5 animate-spin text-neutral-400" />
          </div>
        )}
      </SurfaceCard>
    </div>
  )
})
