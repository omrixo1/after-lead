import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, ChevronDown, CircleHelp, Printer } from 'lucide-react'
import { formatStructureCode, normalizeAisle, STRUCTURE_LIMITS, validateRackPlan, type WarehouseRackType } from '@afterlead/shared'
import { ConfirmDialog, MOTION_TRANSITION, toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  createRacks,
  createStructureZone,
  previewRacks,
  type AreaFlags,
  type RacksInput,
  type WarehouseStructure,
} from '@/lib/wms-structure-api'

import { DecodedCode } from './code-label'
import { aisleExtendDefaults, matchZone, usedAisleMap } from './shelf-model'
import { ShelfIllustration, type IllustrationFocus } from './shelf-visual'
import {
  AREA_FLAG_KEYS,
  aisleModeOf,
  firstFreeAisle,
  levelsLabel,
  placesLabel,
  STORAGE_PRESETS,
  UNITS_LABEL,
  type AisleMode,
} from './storage-types'
import { RACK_TYPE_META, structureErrorMessage, useDebounced } from './structure-utils'
import { AislePicker, Counter, TypeGrid } from './wizard-controls'
import { ZoneCombobox } from './ZoneCombobox'

export type WizardPrefill = { aisle?: string; zone?: string; nonce: number }
export type WizardResult = { aisle: string; startRack: number; rackCount: number; created: number }

type Step = 'type' | 'where' | 'size' | 'review'
type Editing = 'units' | 'levels' | 'places' | null
type Busy = false | 'create' | 'print'
const STEPS: Step[] = ['type', 'where', 'size', 'review']
const HUGE_TOTAL = 500
const RACK_NO_MAX = 99
const pad2 = (n: number) => String(n).padStart(2, '0')

function HelpTip({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" className="size-5 text-neutral-400" aria-label={text}>
          <CircleHelp className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}

function useElementHeight(ref: RefObject<HTMLElement | null>) {
  const [height, setHeight] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setHeight(Math.round(entry?.contentRect.height ?? 0)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return height
}

type WizardProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  warehouseId: string
  structure: WarehouseStructure
  prefill: WizardPrefill | null
  onCreated: (result: WizardResult, print: boolean) => Promise<void>
}

export function AddShelvesWizard(props: WizardProps) {
  const { t } = useI18n()
  const [busy, setBusy] = useState<Busy>(false)
  const [confirmClose, setConfirmClose] = useState(false)
  const dirtyRef = useRef(false)

  const requestClose = () => {
    if (busy) return
    if (dirtyRef.current) setConfirmClose(true)
    else props.onOpenChange(false)
  }

  return (
    <>
      <Sheet open={props.open} onOpenChange={(o) => (o ? props.onOpenChange(true) : requestClose())}>
        <SheetContent
          side="right"
          className="w-full gap-0 p-0 data-[side=right]:sm:max-w-[1040px]"
          onEscapeKeyDown={(e) => {
            const el = document.activeElement
            if (el?.getAttribute('role') === 'combobox' && el.getAttribute('aria-expanded') === 'true') e.preventDefault()
          }}
        >
          <WizardBody
            key={props.prefill?.nonce ?? 0}
            {...props}
            busy={busy}
            setBusy={setBusy}
            dirtyRef={dirtyRef}
          />
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title={t('wms.shelves.wiz.discard.title')}
        description={t('wms.shelves.wiz.discard.body')}
        confirmLabel={t('wms.shelves.wiz.discard.confirm')}
        cancelLabel={t('wms.shelves.wiz.discard.keep')}
        destructive
        onConfirm={() => {
          setConfirmClose(false)
          dirtyRef.current = false
          props.onOpenChange(false)
        }}
      />
    </>
  )
}

type Draft = {
  type: WarehouseRackType
  aisle: string
  zone: string
  units: number
  levels: number
  places: number
  capacity: string
  flags: AreaFlags
}

function initialDraft(structure: WarehouseStructure, prefill: WizardPrefill | null, used: ReadonlySet<string>): Draft {
  const existing = prefill?.aisle ? aisleExtendDefaults(structure, prefill.aisle) : null
  const type = existing?.rackType ?? 'SHELVING'
  const preset = STORAGE_PRESETS[type]
  return {
    type,
    aisle: prefill?.aisle ?? firstFreeAisle('letters', used),
    zone: existing?.zoneName ?? prefill?.zone ?? '',
    units: existing ? 1 : preset.units,
    levels: existing?.levels ?? preset.levels,
    places: existing?.places ?? preset.places,
    capacity: '',
    flags: preset.flags,
  }
}

/** Remounted on every open (keyed by the prefill nonce), so initial state is the reset. */
function WizardBody({
  open,
  onOpenChange,
  warehouseId,
  structure: liveStructure,
  prefill,
  onCreated,
  busy,
  setBusy,
  dirtyRef,
}: WizardProps & { busy: Busy; setBusy: (b: Busy) => void; dirtyRef: RefObject<boolean> }) {
  /** Snapshot: the refetch after "Create" must not turn the closing sheet into "Extend aisle". */
  const [structure] = useState(liveStructure)
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()

  const used = useMemo(() => usedAisleMap(structure), [structure])
  const usedSet = useMemo(() => new Set(used.keys()), [used])
  const [init] = useState(() => initialDraft(structure, prefill, usedSet))
  const extendingFromCard = Boolean(prefill?.aisle && aisleExtendDefaults(structure, prefill.aisle))

  const [step, setStep] = useState<Step>(extendingFromCard ? 'size' : 'type')
  const [type, setType] = useState(init.type)
  const [aisle, setAisle] = useState(init.aisle)
  const [aisleMode, setAisleMode] = useState<AisleMode>(() => aisleModeOf(init.aisle))
  const [zone, setZone] = useState(init.zone)
  const [autoZone, setAutoZone] = useState<string | null>(null)
  const [units, setUnits] = useState(init.units)
  const [levels, setLevels] = useState(init.levels)
  const [places, setPlaces] = useState(init.places)
  const [capacity, setCapacity] = useState(init.capacity)
  const [flags, setFlags] = useState<AreaFlags>(init.flags)
  const [editing, setEditing] = useState<Editing>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [codesOpen, setCodesOpen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelHeight = useElementHeight(panelRef)

  const preset = STORAGE_PRESETS[type]
  const existingAisle = useMemo(() => aisleExtendDefaults(structure, aisle), [structure, aisle])
  const legacyOnAisle = used.get(aisle)?.unorganized ?? 0
  const index = STEPS.indexOf(step)
  const effectiveLevels = preset.fixedLevels ? 1 : levels
  const matchedArea = existingAisle
    ? (structure.areas.find((a) => a.id === existingAisle.areaId) ?? null)
    : matchZone(structure.areas, zone)
  const zoneName = matchedArea?.name ?? (zone.trim() || null)
  const capacityValue = capacity.trim() ? Number.parseInt(capacity, 10) : null
  const startRack = existingAisle ? existingAisle.lastRack + 1 : 1
  const total = units * effectiveLevels * places

  const dirty =
    JSON.stringify({ type, aisle, zone, units, levels, places, capacity, flags }) !== JSON.stringify(init)
  useEffect(() => {
    dirtyRef.current = dirty
  }, [dirty, dirtyRef])

  const matchedAreaId = matchedArea?.id ?? null
  const input: RacksInput = {
    areaId: matchedAreaId,
    rackType: type,
    aisle: normalizeAisle(aisle),
    rackCount: units,
    levels: effectiveLevels,
    binsPerLevel: places,
    capacity: capacityValue,
  }
  const localError = validateRackPlan(input)
  const debouncedKey = useDebounced(JSON.stringify(input), 250)
  const debounced = useMemo(() => JSON.parse(debouncedKey) as RacksInput, [debouncedKey])
  const preview = useQuery({
    queryKey: scope
      ? [...queryKeys.wms.all(scope), 'rackPreview', warehouseId, debouncedKey, structure.totals.bins]
      : ['wms', 'rackPreview', 'disabled'],
    queryFn: ({ signal }) => previewRacks(token!, warehouseId, debounced, signal),
    enabled: Boolean(open && token && scope && step !== 'type' && !validateRackPlan(debounced)),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: false,
  })
  const data = !localError ? preview.data : undefined
  const conflicts = data?.conflicts ?? []

  const pickType = (next: WarehouseRackType) => {
    setType(next)
    const p = STORAGE_PRESETS[next]
    setFlags(p.flags)
    if (!existingAisle) {
      setUnits(p.units)
      setLevels(p.levels)
      setPlaces(p.places)
      const suggestion = p.zone ? t(p.zone) : null
      if (!zone.trim() || zone === autoZone) {
        setZone(suggestion ?? '')
        setAutoZone(suggestion)
      }
    }
  }

  const pickAisle = (next: string) => {
    setAisle(next)
    const existing = aisleExtendDefaults(structure, next)
    if (existing) {
      setZone(existing.zoneName ?? '')
      setAutoZone(null)
      setLevels(existing.levels)
      setPlaces(existing.places)
      setUnits((u) => Math.min(u, Math.max(1, RACK_NO_MAX - existing.lastRack)))
    } else if (existingAisle) {
      const suggestion = preset.zone ? t(preset.zone) : null
      setZone(suggestion ?? '')
      setAutoZone(suggestion)
      setUnits(preset.units)
      setLevels(preset.levels)
      setPlaces(preset.places)
    }
  }

  const changeMode = (m: AisleMode) => {
    setAisleMode(m)
    if (m !== 'custom') pickAisle(firstFreeAisle(m, usedSet))
  }

  const stepError: MessageKey | null =
    step === 'where' && !normalizeAisle(aisle)
      ? 'wms.structure.err.AISLE_REQUIRED'
      : step === 'size' && localError && localError !== 'AISLE_REQUIRED'
        ? (`wms.structure.err.${localError}` as MessageKey)
        : null

  const go = (delta: number) => {
    const next = STEPS[index + delta]
    if (next) {
      setEditing(null)
      setStep(next)
    }
  }

  const submit = async (print: boolean) => {
    if (!token || localError || busy || conflicts.length) return
    setBusy(print ? 'print' : 'create')
    try {
      let areaId = matchedAreaId
      if (!areaId && !existingAisle && zone.trim()) {
        areaId = (await createStructureZone(token, warehouseId, zone.trim())).id
      }
      const res = await createRacks(token, warehouseId, { ...input, areaId, areaFlags: areaId ? flags : undefined })
      await onCreated({ aisle: input.aisle, startRack, rackCount: units, created: res.created }, print)
      dirtyRef.current = false
      onOpenChange(false)
    } catch (e) {
      toast.error(structureErrorMessage(e, t))
    } finally {
      setBusy(false)
    }
  }

  const onFormSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (stepError) return
    if (step === 'review') void submit(false)
    else go(1)
  }

  const onFormKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.nativeEvent.isComposing) return
    const el = e.target as HTMLElement
    if (!el.dataset.aisle && !el.dataset.storageType) return
    e.preventDefault()
    el.click()
    go(1)
  }

  const focus: IllustrationFocus =
    step === 'type' ? 'type' : step === 'where' ? 'aisle' : step === 'review' ? 'review' : editing
  const exampleLevel = Math.min(2, effectiveLevels)
  const exampleBin = Math.min(3, places)
  const exampleCode = formatStructureCode(structure.namingRule, {
    aisle: input.aisle || 'A',
    rack: startRack,
    level: exampleLevel,
    bin: exampleBin,
    zone: zoneName,
  })

  const question: Record<Step, MessageKey> = {
    type: 'wms.shelves.wiz.type.q',
    where: 'wms.shelves.wiz.where.q',
    size: 'wms.shelves.wiz.size.q',
    review: 'wms.shelves.wiz.review.q',
  }
  const help: Partial<Record<Step, MessageKey>> = {
    type: 'wms.shelves.wiz.type.help',
    where: 'wms.shelves.wiz.where.help',
    size: 'wms.shelves.wiz.size.help',
  }
  const warnings: string[] = [
    ...(conflicts.length ? [t('wms.shelves.wiz.conflicts', { codes: conflicts.slice(0, 5).join(', ') })] : []),
    ...(legacyOnAisle && !existingAisle ? [t('wms.shelves.wiz.aisle.legacy', { aisle: input.aisle, n: legacyOnAisle })] : []),
    ...(total > HUGE_TOTAL && !localError ? [t('wms.shelves.wiz.review.huge', { n: total })] : []),
    ...(localError ? [t(`wms.structure.err.${localError}` as MessageKey, { detail: '' })] : []),
  ]
  const TypeIcon = RACK_TYPE_META[type].icon
  const drawingHeight = Math.max(150, panelHeight - 72)

  return (
    <form onSubmit={onFormSubmit} onKeyDown={onFormKeyDown} className="flex h-full min-h-0 flex-col">
      <SheetHeader className="gap-3 border-b border-neutral-200 px-6 py-4 dark:border-white/[0.08]">
        <SheetTitle className="text-[17px] font-semibold">
          {existingAisle ? t('wms.shelves.wiz.extendTitle', { aisle: existingAisle.aisle }) : t('wms.shelves.add')}
        </SheetTitle>
        <SheetDescription className="sr-only">{t(question[step])}</SheetDescription>
        <div className="flex items-center gap-3 pe-8">
          <div className="flex flex-1 gap-1.5" aria-hidden>
            {STEPS.map((s, i) => (
              <span
                key={s}
                className={cn(
                  'h-1.5 flex-1 rounded-full transition-colors duration-300',
                  i <= index ? 'bg-primary' : 'bg-neutral-200 dark:bg-white/10',
                )}
              />
            ))}
          </div>
          <span className="shrink-0 text-[12px] tabular-nums text-neutral-500">
            {t('wms.shelves.wiz.step', { n: index + 1, total: STEPS.length })}
          </span>
        </div>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5 md:px-8 md:py-6">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={MOTION_TRANSITION.base}
            className="flex shrink-0 flex-col gap-4"
          >
            <div className="space-y-1">
              <h2 className="text-[22px] font-semibold leading-7 text-neutral-900 dark:text-neutral-50">
                {t(question[step])}
              </h2>
              {help[step] ? <p className="text-[13px] text-neutral-500">{t(help[step])}</p> : null}
            </div>

            {step === 'type' ? (
              <TypeGrid
                value={type}
                onChange={pickType}
                onPickAndNext={(rt) => {
                  pickType(rt)
                  go(1)
                }}
                label={t(question.type)}
              />
            ) : null}

            {step === 'where' ? (
              <div className="grid gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <div className="space-y-3">
                  <Label className="text-[13px]">{t('wms.shelves.wiz.aisle.label')}</Label>
                  <AislePicker
                    mode={aisleMode}
                    onModeChange={changeMode}
                    value={aisle}
                    onChange={pickAisle}
                    used={used}
                    label={t('wms.shelves.wiz.aisle.label')}
                  />
                  {existingAisle ? (
                    <p className="rounded-xl bg-sky-500/10 px-3.5 py-2.5 text-[13px] text-sky-800 dark:text-sky-200">
                      {t('wms.shelves.wiz.aisle.append', {
                        aisle,
                        n: existingAisle.units,
                        next: pad2(existingAisle.lastRack + 1),
                      })}
                    </p>
                  ) : legacyOnAisle ? (
                    <p className="flex items-start gap-2 rounded-xl bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-900 dark:text-amber-100">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                      {t('wms.shelves.wiz.aisle.legacy', { aisle, n: legacyOnAisle })}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-3">
                  <Label htmlFor="wiz-zone" className="inline-flex items-center gap-1.5 text-[13px]">
                    {t('wms.shelves.wiz.zone.label')}
                    <HelpTip text={t('wms.shelves.wiz.zone.tip')} />
                  </Label>
                  {existingAisle ? (
                    <p className="rounded-xl bg-neutral-100 px-3.5 py-2.5 text-[13px] text-neutral-600 dark:bg-white/[0.06] dark:text-neutral-300">
                      {existingAisle.zoneName
                        ? t('wms.shelves.wiz.zone.locked', { zone: existingAisle.zoneName })
                        : t('wms.structure.zone.none')}
                    </p>
                  ) : (
                    <ZoneCombobox
                      id="wiz-zone"
                      areas={structure.areas}
                      value={zone}
                      onChange={(v) => {
                        setZone(v)
                        setAutoZone(null)
                      }}
                      placeholder={t('wms.shelves.wiz.zone.placeholder')}
                    />
                  )}
                </div>
              </div>
            ) : null}

            {step === 'size' ? (
              <div className="space-y-3">
                <div className="grid gap-3 md:grid-cols-3">
                  <Counter
                    id="wiz-units"
                    label={t(UNITS_LABEL[type])}
                    value={units}
                    onChange={setUnits}
                    min={1}
                    max={Math.min(STRUCTURE_LIMITS.racks, RACK_NO_MAX - startRack + 1)}
                    active={editing === 'units'}
                    onActivate={() => setEditing('units')}
                  />
                  {preset.fixedLevels ? (
                    <div className="flex items-center rounded-2xl border-2 border-dashed border-neutral-200 p-4 text-[13px] text-neutral-500 dark:border-white/10">
                      {t('wms.shelves.wiz.size.fixedLevels')}
                    </div>
                  ) : (
                    <Counter
                      id="wiz-levels"
                      label={t(levelsLabel(type))}
                      value={levels}
                      onChange={setLevels}
                      min={1}
                      max={STRUCTURE_LIMITS.levels}
                      active={editing === 'levels'}
                      onActivate={() => setEditing('levels')}
                    />
                  )}
                  <Counter
                    id="wiz-places"
                    label={t(placesLabel(type))}
                    value={places}
                    onChange={setPlaces}
                    min={1}
                    max={STRUCTURE_LIMITS.bins}
                    active={editing === 'places'}
                    onActivate={() => setEditing('places')}
                  />
                </div>
                <div className="rounded-xl border border-neutral-200 dark:border-white/10">
                  <Button
                    type="button"
                    variant="ghost"
                    aria-expanded={moreOpen}
                    onClick={() => setMoreOpen((o) => !o)}
                    className="h-auto w-full justify-between rounded-xl px-3.5 py-2"
                  >
                    {t('wms.shelves.wiz.more')}
                    <ChevronDown className={cn('size-4 text-neutral-400 transition-transform', moreOpen && 'rotate-180')} />
                  </Button>
                  <Collapsible open={moreOpen}>
                    <CollapsibleContent>
                      <div className="flex flex-wrap items-center gap-3 border-t border-neutral-200 px-3.5 py-3 dark:border-white/10">
                        <Label htmlFor="wiz-capacity" className="text-[13px]">
                          {t('wms.shelves.wiz.capacity')}
                        </Label>
                        <Input
                          id="wiz-capacity"
                          type="text"
                          inputMode="numeric"
                          value={capacity}
                          placeholder={t('wms.structure.form.capacityNone')}
                          onChange={(e) => setCapacity(e.target.value.replace(/\D/g, '').slice(0, 7))}
                          className="w-40 tabular-nums"
                        />
                        <p className="text-[12px] text-neutral-500">{t('wms.shelves.wiz.capacityHelp')}</p>
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </div>
              </div>
            ) : null}

            {step === 'review' ? (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-4">
                  <dl className="divide-y divide-neutral-200 rounded-2xl border border-neutral-200 text-[13px] dark:divide-white/10 dark:border-white/10">
                    {[
                      {
                        k: t('wms.shelves.wiz.review.type'),
                        v: (
                          <span className="inline-flex items-center gap-1.5">
                            <TypeIcon className="size-3.5 text-neutral-500" />
                            {t(RACK_TYPE_META[type].label)}
                          </span>
                        ),
                      },
                      {
                        k: t('wms.shelves.wiz.review.aisle'),
                        v: (
                          <>
                            <bdi className="font-mono">{input.aisle}</bdi>
                            {' · '}
                            {t('wms.shelves.wiz.review.numbers', {
                              from: pad2(startRack),
                              to: pad2(startRack + units - 1),
                            })}
                          </>
                        ),
                      },
                      { k: t('wms.shelves.wiz.review.zone'), v: zoneName ?? t('wms.shelves.wiz.review.noZone') },
                      { k: t(UNITS_LABEL[type]), v: units },
                      ...(preset.fixedLevels ? [] : [{ k: t(levelsLabel(type)), v: effectiveLevels }]),
                      { k: t(placesLabel(type)), v: places },
                    ].map((row) => (
                      <div key={row.k} className="flex items-center justify-between gap-3 px-4 py-2">
                        <dt className="text-neutral-500">{row.k}</dt>
                        <dd className="font-medium tabular-nums text-neutral-900 dark:text-neutral-100">{row.v}</dd>
                      </div>
                    ))}
                    <div className="flex items-center justify-between gap-3 bg-neutral-50 px-4 py-2.5 dark:bg-white/[0.03]">
                      <dt className="font-medium">{t('wms.shelves.wiz.review.total')}</dt>
                      <dd className="text-[18px] font-semibold tabular-nums text-primary">{total}</dd>
                    </div>
                  </dl>
                  <fieldset className="space-y-2">
                    <legend className="mb-1 text-[12px] font-medium uppercase tracking-wide text-neutral-500">
                      {t('wms.shelves.wiz.review.flags')}
                    </legend>
                    {AREA_FLAG_KEYS.map((k) => (
                      <label key={k} className="flex items-center justify-between gap-3 text-[13px]">
                        <span className={cn(!zoneName && 'text-neutral-400')}>{t(`wms.shelves.wiz.flag.${k}`)}</span>
                        <Switch
                          checked={Boolean(flags[k])}
                          disabled={!zoneName}
                          onCheckedChange={(v) => setFlags((f) => ({ ...f, [k]: v }))}
                        />
                      </label>
                    ))}
                    {!zoneName ? (
                      <p className="text-[12px] text-neutral-500">{t('wms.shelves.wiz.review.flagsNeedZone')}</p>
                    ) : null}
                  </fieldset>
                </div>
                <div className="space-y-4">
                  <div className="rounded-2xl border-2 border-dashed border-neutral-300 bg-white p-4 dark:border-white/15 dark:bg-white/[0.02]">
                    <p className="mb-3 flex items-center justify-center gap-1.5 text-[12px] font-medium uppercase tracking-wide text-neutral-500">
                      {t('wms.shelves.wiz.ready.example')}
                      <HelpTip text={t('wms.shelves.wiz.ready.exampleTip')} />
                    </p>
                    <DecodedCode
                      rule={structure.namingRule}
                      parts={{ aisle: input.aisle, rack: startRack, level: exampleLevel, bin: exampleBin, zone: zoneName }}
                      rackType={input.rackType}
                    />
                  </div>
                  {warnings.length ? (
                    <div className="space-y-2" role="status">
                      <p className="text-[12px] font-medium uppercase tracking-wide text-neutral-500">
                        {t('wms.shelves.wiz.review.warnings')}
                      </p>
                      {warnings.map((w) => (
                        <p
                          key={w}
                          className="flex items-start gap-2 rounded-xl bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-900 dark:text-amber-100"
                        >
                          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                          {w}
                        </p>
                      ))}
                    </div>
                  ) : null}
                  {data ? (
                    <div>
                      <Button
                        type="button"
                        variant="link"
                        className="h-auto px-0"
                        aria-expanded={codesOpen}
                        onClick={() => setCodesOpen((o) => !o)}
                      >
                        {codesOpen
                          ? t('wms.shelves.wiz.ready.hideCodes')
                          : t('wms.shelves.wiz.ready.allCodes', { n: data.count })}
                      </Button>
                      <Collapsible open={codesOpen}>
                        <CollapsibleContent>
                          <div dir="ltr" className="mt-2 flex max-h-36 flex-wrap content-start gap-1.5 overflow-y-auto">
                            {data.codes.map((code) => (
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
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {stepError ? <p className="text-[13px] text-destructive">{t(stepError, { detail: '' })}</p> : null}
          </motion.div>
        </AnimatePresence>

        <div
          ref={panelRef}
          className="relative flex min-h-72 flex-1 flex-col rounded-2xl bg-neutral-50 px-5 pb-4 pt-12 dark:bg-white/[0.02]"
        >
          <div className="absolute inset-x-5 top-3 flex items-start justify-between gap-3">
            {step === 'type' ? (
              <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-[13px] font-medium shadow-sm dark:bg-neutral-900">
                <TypeIcon className="size-4 text-neutral-500" />
                {t(RACK_TYPE_META[type].label)}
              </span>
            ) : (
              <motion.span
                layout
                className={cn(
                  'inline-flex items-center gap-2 rounded-xl border-2 bg-white px-3 py-1 shadow-sm transition-colors dark:bg-neutral-900',
                  step === 'where' ? 'border-primary' : 'border-neutral-200 dark:border-white/10',
                )}
              >
                <span className="text-[12px] text-neutral-500">{t('wms.shelves.wiz.aisle.label')}</span>
                <span className="font-mono text-[20px] font-bold leading-7">{input.aisle || '?'}</span>
                {zoneName ? (
                  <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] text-neutral-600 dark:bg-white/10 dark:text-neutral-300">
                    {zoneName}
                  </span>
                ) : null}
              </motion.span>
            )}
            {step === 'review' ? (
              <span
                dir="ltr"
                className="animate-pulse rounded-lg bg-primary px-2.5 py-1 font-mono text-[13px] font-semibold text-white"
              >
                {exampleCode}
              </span>
            ) : null}
          </div>
          <div className="flex flex-1 items-end">
            <ShelfIllustration
              type={type}
              units={step === 'type' || step === 'where' ? 1 : units}
              levels={step === 'type' ? preset.levels : effectiveLevels}
              places={step === 'type' ? preset.places : places}
              focus={focus}
              height={drawingHeight}
              demo={step === 'type'}
              muted={step === 'where'}
              startNumber={startRack}
              ghostBefore={existingAisle && step !== 'type' ? existingAisle.units : 0}
              pulse={step === 'review' ? { unit: 0, level: exampleLevel - 1, place: exampleBin - 1 } : null}
              placesOverflowLabel={(n) => t('wms.shelves.wiz.placesOverflow', { n })}
            />
          </div>
          {step === 'size' || step === 'review' ? (
            <p className="mt-2 text-center text-[14px] font-medium tabular-nums text-neutral-600 dark:text-neutral-300">
              <bdi>{t('wms.structure.tree.aisle', { aisle: input.aisle || '?' })}</bdi>
              <span className="mx-2 text-neutral-400 dark:text-neutral-500">·</span>
              <bdi>{t('wms.shelves.wiz.total', { n: total })}</bdi>
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-neutral-200 px-6 py-3 dark:border-white/[0.08]">
        <Button type="button" variant="ghost" disabled={index === 0 || Boolean(busy)} onClick={() => go(-1)}>
          {t('wms.shelves.wiz.back')}
        </Button>
        <span className="hidden text-[12px] text-neutral-400 md:inline">{t('wms.shelves.wiz.kbd')}</span>
        {step === 'review' ? (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              loading={busy === 'print'}
              disabled={Boolean(busy) || Boolean(localError) || Boolean(conflicts.length)}
              onClick={() => void submit(true)}
            >
              <Printer className="size-4" />
              {t('wms.shelves.wiz.createPrint')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="min-w-32"
              loading={busy === 'create'}
              disabled={Boolean(busy) || Boolean(localError) || Boolean(conflicts.length)}
            >
              {t('wms.shelves.wiz.create')}
            </Button>
          </div>
        ) : (
          <Button type="submit" variant="primary" size="lg" className="min-w-32" disabled={Boolean(stepError)}>
            {t('wms.shelves.wiz.next')}
          </Button>
        )}
      </div>
    </form>
  )
}
