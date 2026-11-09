import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { AlertTriangle, ChevronDown, CircleHelp, Minus, Plus, Printer } from 'lucide-react'
import {
  normalizeAisle,
  STRUCTURE_LIMITS,
  validateRackPlan,
  WAREHOUSE_RACK_TYPES,
  type WarehouseRackType,
} from '@afterlead/shared'
import { MOTION_TRANSITION, toast } from '@afterlead/ui'

import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useI18n, type MessageKey } from '@/lib/i18n'
import { queryKeys } from '@/lib/query-keys'
import { useQueryScope } from '@/lib/use-query-scope'
import { cn } from '@/lib/utils'
import {
  createRacks,
  createStructureZone,
  previewRacks,
  type RacksInput,
  type WarehouseStructure,
} from '@/lib/wms-structure-api'

import { DecodedCode } from './code-label'
import { nextFreeAisle } from './shelf-model'
import { ShelfIllustration, type IllustrationFocus } from './shelf-visual'
import { RACK_TYPE_META, structureErrorMessage, useDebounced } from './structure-utils'

export type WizardPrefill = { aisle?: string; zone?: string; nonce: number }
export type WizardResult = { aisle: string; startRack: number; rackCount: number; created: number }

type Step = 'type' | 'aisle' | 'units' | 'levels' | 'places' | 'ready'
type Busy = false | 'create' | 'print'
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const pad2 = (n: number) => String(n).padStart(2, '0')

const TYPE_PICTURE: Record<WarehouseRackType, { units: number; levels: number; places: number }> = {
  SHELVING: { units: 2, levels: 3, places: 3 },
  PALLET_RACK: { units: 2, levels: 2, places: 2 },
  FLOOR_AREA: { units: 3, levels: 1, places: 1 },
  BIN_WALL: { units: 1, levels: 5, places: 6 },
}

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

function BigStepper({
  id,
  value,
  onChange,
  min,
  max,
  autoFocus,
}: {
  id: string
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  autoFocus?: boolean
}) {
  const { t } = useI18n()
  const clamp = (v: number) => Math.min(max, Math.max(min, Number.isFinite(v) ? Math.round(v) : min))
  return (
    <div className="flex items-center justify-center gap-4">
      <Button
        type="button"
        variant="secondary"
        className="size-14 rounded-2xl"
        aria-label={t('wms.shelves.wiz.decrease')}
        disabled={value <= min}
        onClick={() => onChange(clamp(value - 1))}
      >
        <Minus className="size-6" />
      </Button>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        autoFocus={autoFocus}
        value={value}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => onChange(clamp(Number.parseInt(e.target.value || '0', 10)))}
        className="h-20 w-32 rounded-2xl text-center text-[40px] font-semibold tabular-nums md:text-[40px]"
      />
      <Button
        type="button"
        variant="secondary"
        className="size-14 rounded-2xl"
        aria-label={t('wms.shelves.wiz.increase')}
        disabled={value >= max}
        onClick={() => onChange(clamp(value + 1))}
      >
        <Plus className="size-6" />
      </Button>
    </div>
  )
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
  const [busy, setBusy] = useState<Busy>(false)
  return (
    <Sheet open={props.open} onOpenChange={(o) => !busy && props.onOpenChange(o)}>
      <SheetContent side="right" className="w-full gap-0 p-0 data-[side=right]:sm:max-w-[960px]">
        <WizardBody key={props.prefill?.nonce ?? 0} {...props} busy={busy} setBusy={setBusy} />
      </SheetContent>
    </Sheet>
  )
}

/** Remounted on every open (keyed by the prefill nonce), so initial state is the reset. */
function WizardBody({
  open,
  onOpenChange,
  warehouseId,
  structure,
  prefill,
  onCreated,
  busy,
  setBusy,
}: WizardProps & { busy: Busy; setBusy: (b: Busy) => void }) {
  const { token } = useAuth()
  const scope = useQueryScope()
  const { t } = useI18n()

  const aisleZone = useMemo(() => {
    const map = new Map<string, { areaId: string | null; name: string | null; racks: number }>()
    for (const z of structure.zones) {
      for (const a of z.aisles) {
        const maxRack = a.racks.reduce((m, r) => Math.max(m, r.rackNo), 0)
        map.set(a.aisle, { areaId: z.areaId, name: z.name, racks: maxRack })
      }
    }
    return map
  }, [structure.zones])
  const prefilled = prefill?.aisle ? aisleZone.get(prefill.aisle) : undefined

  const [step, setStep] = useState<Step>('type')
  const [type, setType] = useState<WarehouseRackType>('SHELVING')
  const [aisle, setAisle] = useState(() => prefill?.aisle ?? nextFreeAisle(structure.aisles))
  const [zone, setZone] = useState(() => prefilled?.name ?? prefill?.zone ?? '')
  const [units, setUnits] = useState(prefilled ? 1 : 4)
  const [levels, setLevels] = useState(3)
  const [places, setPlaces] = useState(4)
  const [capacity, setCapacity] = useState('')
  const [moreOpen, setMoreOpen] = useState(false)
  const [codesOpen, setCodesOpen] = useState(false)
  const lettersRef = useRef<HTMLDivElement>(null)

  const existingAisle = aisleZone.get(aisle)
  const steps: Step[] =
    type === 'FLOOR_AREA'
      ? ['type', 'aisle', 'units', 'places', 'ready']
      : ['type', 'aisle', 'units', 'levels', 'places', 'ready']
  const index = Math.max(0, steps.indexOf(step))
  const effectiveLevels = type === 'FLOOR_AREA' ? 1 : levels
  const matchedArea = existingAisle
    ? structure.areas.find((a) => a.id === existingAisle.areaId) ?? null
    : structure.areas.find((a) => a.name.trim().toLowerCase() === zone.trim().toLowerCase()) ?? null
  const capacityValue = capacity.trim() ? Number.parseInt(capacity, 10) : null

  const input: RacksInput = useMemo(
    () => ({
      areaId: matchedArea?.id ?? null,
      rackType: type,
      aisle: normalizeAisle(aisle),
      rackCount: units,
      levels: effectiveLevels,
      binsPerLevel: places,
      capacity: capacityValue,
    }),
    [matchedArea?.id, type, aisle, units, effectiveLevels, places, capacityValue],
  )
  const localError = validateRackPlan(input)
  const debouncedKey = useDebounced(JSON.stringify(input), 250)
  const debounced = useMemo(() => JSON.parse(debouncedKey) as RacksInput, [debouncedKey])
  const preview = useQuery({
    queryKey: scope
      ? [...queryKeys.wms.all(scope), 'rackPreview', warehouseId, debouncedKey, structure.totals.bins]
      : ['wms', 'rackPreview', 'disabled'],
    queryFn: ({ signal }) => previewRacks(token!, warehouseId, debounced, signal),
    enabled: Boolean(open && token && scope && !validateRackPlan(debounced)),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry: false,
  })
  const stale = debouncedKey !== JSON.stringify(input)
  const data = !localError ? preview.data : undefined
  const conflicts = data?.conflicts ?? []
  const startRack = existingAisle ? existingAisle.racks + 1 : 1
  const total = units * effectiveLevels * places

  const pickType = (next: WarehouseRackType) => {
    setType(next)
    if (next === 'PALLET_RACK') setPlaces((p) => Math.min(p, 3))
    if (next === 'BIN_WALL') {
      setLevels((l) => Math.max(l, 5))
      setPlaces((p) => Math.max(p, 6))
    }
  }

  const pickAisle = (letter: string) => {
    setAisle(letter)
    const existing = aisleZone.get(letter)
    if (existing) {
      setZone(existing.name ?? '')
      setUnits((u) => Math.min(u, Math.max(1, 99 - existing.racks)))
    }
  }

  const stepError: MessageKey | null =
    step === 'aisle' && !normalizeAisle(aisle)
      ? 'wms.structure.err.AISLE_REQUIRED'
      : step === 'places' && localError === 'TOO_MANY'
        ? 'wms.structure.err.TOO_MANY'
        : step === 'places' && localError === 'CAPACITY_RANGE'
          ? 'wms.structure.err.CAPACITY_RANGE'
          : null

  const go = (delta: number) => {
    const next = steps[index + delta]
    if (next) setStep(next)
  }

  const submit = async (print: boolean) => {
    if (!token || localError || busy || conflicts.length || stale) return
    setBusy(print ? 'print' : 'create')
    try {
      let areaId = matchedArea?.id ?? null
      if (!areaId && !existingAisle && zone.trim()) {
        areaId = (await createStructureZone(token, warehouseId, zone.trim())).id
      }
      const res = await createRacks(token, warehouseId, { ...input, areaId })
      await onCreated({ aisle: input.aisle, startRack, rackCount: units, created: res.created }, print)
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
    if (step === 'ready') void submit(false)
    else go(1)
  }

  const onLettersKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const delta = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 13, ArrowUp: -13 }[e.key]
    if (!delta) return
    e.preventDefault()
    const i = LETTERS.indexOf(aisle)
    const next = LETTERS[Math.min(LETTERS.length - 1, Math.max(0, (i < 0 ? 0 : i) + delta))]!
    pickAisle(next)
    lettersRef.current?.querySelector<HTMLButtonElement>(`[data-letter="${next}"]`)?.focus()
  }

  const focus: IllustrationFocus =
    step === 'type' ? 'type' : step === 'aisle' ? 'aisle' : step === 'ready' ? 'done' : step

  const question: Record<Step, string> = {
    type: t('wms.shelves.wiz.type.q'),
    aisle: t('wms.shelves.wiz.aisle.q'),
    units: t(type === 'FLOOR_AREA' ? 'wms.shelves.wiz.units.qFloor' : 'wms.shelves.wiz.units.q'),
    levels: t('wms.shelves.wiz.levels.q'),
    places: t(type === 'FLOOR_AREA' ? 'wms.shelves.wiz.places.qFloor' : 'wms.shelves.wiz.places.q'),
    ready: t('wms.shelves.wiz.ready.q'),
  }
  const help: Partial<Record<Step, string>> = {
    aisle: t('wms.shelves.wiz.aisle.help'),
    units: t('wms.shelves.wiz.units.help'),
    levels: t('wms.shelves.wiz.levels.help'),
    places: t('wms.shelves.wiz.places.help'),
  }

  const summary = t(type === 'FLOOR_AREA' ? 'wms.shelves.wiz.ready.summaryFloor' : 'wms.shelves.wiz.ready.summary', {
    aisle: input.aisle,
    units,
    levels: effectiveLevels,
    places,
    total,
  })

  return (
    <form onSubmit={onFormSubmit} className="flex h-full min-h-0 flex-col">
      <SheetHeader className="gap-3 border-b border-neutral-200 px-6 py-4 dark:border-white/[0.08]">
        <SheetTitle className="text-[17px] font-semibold">{t('wms.shelves.add')}</SheetTitle>
        <SheetDescription className="sr-only">{question[step]}</SheetDescription>
        <div className="flex items-center gap-3 pe-8">
          <div className="flex flex-1 gap-1.5" aria-hidden>
            {steps.map((s, i) => (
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
            {t('wms.shelves.wiz.step', { n: index + 1, total: steps.length })}
          </span>
        </div>
      </SheetHeader>

      <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col p-6 md:p-8">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={MOTION_TRANSITION.base}
              className="flex flex-col gap-6"
            >
              <div className="space-y-1.5">
                <h2 className="text-[24px] font-semibold leading-8 text-neutral-900 dark:text-neutral-50">
                  {question[step]}
                </h2>
                {help[step] ? <p className="text-[14px] text-neutral-500">{help[step]}</p> : null}
              </div>

              {step === 'type' ? (
                <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label={question.type}>
                  {WAREHOUSE_RACK_TYPES.map((rt) => {
                    const active = rt === type
                    const pic = TYPE_PICTURE[rt]
                    return (
                      <Button
                        key={rt}
                        type="button"
                        variant="ghost"
                        role="radio"
                        aria-checked={active}
                        autoFocus={active}
                        onClick={() => pickType(rt)}
                        onDoubleClick={() => {
                          pickType(rt)
                          go(1)
                        }}
                        className={cn(
                          'h-auto flex-col items-stretch justify-start gap-2 whitespace-normal rounded-2xl border-2 p-3 text-start font-normal transition-all duration-200',
                          active
                            ? 'border-primary bg-primary/[0.04] shadow-sm hover:bg-primary/[0.06] dark:hover:bg-primary/10'
                            : 'border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 dark:border-white/10 dark:hover:bg-white/[0.03]',
                        )}
                      >
                        <ShelfIllustration
                          type={rt}
                          units={pic.units}
                          levels={pic.levels}
                          places={pic.places}
                          height={84}
                          labels={false}
                          demo
                        />
                        <span className="text-[14px] font-semibold">{t(RACK_TYPE_META[rt].label)}</span>
                        <span className="text-[12px] leading-4 text-neutral-500">{t(RACK_TYPE_META[rt].hint)}</span>
                      </Button>
                    )
                  })}
                </div>
              ) : null}

              {step === 'aisle' ? (
                <div className="space-y-5">
                  <div
                    ref={lettersRef}
                    role="radiogroup"
                    aria-label={question.aisle}
                    onKeyDown={onLettersKey}
                    className="grid grid-cols-7 gap-2 sm:grid-cols-9"
                  >
                    {LETTERS.map((l) => {
                      const active = l === aisle
                      const used = aisleZone.has(l)
                      return (
                        <Button
                          key={l}
                          type="button"
                          variant="ghost"
                          role="radio"
                          data-letter={l}
                          aria-checked={active}
                          tabIndex={active ? 0 : -1}
                          autoFocus={active}
                          title={used ? t('wms.shelves.wiz.aisle.used') : undefined}
                          onClick={() => pickAisle(l)}
                          className={cn(
                            'h-auto aspect-square rounded-xl border-2 p-0 text-[20px] font-bold transition-all duration-150',
                            active
                              ? 'border-primary scale-105 bg-primary text-white shadow-md hover:bg-primary hover:text-white dark:hover:bg-primary'
                              : used
                                ? 'border-neutral-200 bg-neutral-100 text-neutral-500 dark:border-white/10 dark:bg-white/[0.06]'
                                : 'border-neutral-200 hover:border-primary/50 dark:border-white/10',
                          )}
                        >
                          {l}
                          {used ? (
                            <span className={cn('absolute bottom-1 size-1.5 rounded-full', active ? 'bg-white' : 'bg-emerald-500')} />
                          ) : null}
                        </Button>
                      )
                    })}
                  </div>
                  {existingAisle ? (
                    <p className="rounded-xl bg-sky-500/10 px-3.5 py-2.5 text-[13px] text-sky-800 dark:text-sky-200">
                      {t('wms.shelves.wiz.aisle.append', {
                        aisle,
                        n: existingAisle.racks,
                        next: pad2(existingAisle.racks + 1),
                      })}
                    </p>
                  ) : null}
                  <div className="space-y-1.5">
                    <Label htmlFor="wiz-zone" className="inline-flex items-center gap-1.5 text-[13px]">
                      {t('wms.shelves.wiz.zone.label')}
                      <HelpTip text={t('wms.shelves.wiz.zone.tip')} />
                    </Label>
                    {existingAisle ? (
                      <p className="text-[13px] text-neutral-500">
                        {existingAisle.name
                          ? t('wms.shelves.wiz.zone.locked', { zone: existingAisle.name })
                          : t('wms.structure.zone.none')}
                      </p>
                    ) : (
                      <>
                        <Input
                          id="wiz-zone"
                          value={zone}
                          maxLength={40}
                          placeholder={t('wms.shelves.wiz.zone.placeholder')}
                          onChange={(e) => setZone(e.target.value)}
                        />
                        {structure.areas.length ? (
                          <div className="flex flex-wrap gap-1.5">
                            {structure.areas.map((a) => (
                              <Button
                                key={a.id}
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setZone(matchedArea?.id === a.id ? '' : a.name)}
                                className={cn(
                                  'rounded-full border font-normal',
                                  matchedArea?.id === a.id
                                    ? 'border-primary bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary'
                                    : 'border-neutral-200 text-neutral-600 hover:bg-neutral-50 dark:border-white/10 dark:text-neutral-300 dark:hover:bg-white/[0.04]',
                                )}
                              >
                                {a.name}
                              </Button>
                            ))}
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                </div>
              ) : null}

              {step === 'units' ? (
                <BigStepper id="wiz-units" value={units} onChange={setUnits} min={1} max={STRUCTURE_LIMITS.racks} autoFocus />
              ) : null}
              {step === 'levels' ? (
                <BigStepper id="wiz-levels" value={levels} onChange={setLevels} min={1} max={STRUCTURE_LIMITS.levels} autoFocus />
              ) : null}
              {step === 'places' ? (
                <div className="space-y-5">
                  <BigStepper id="wiz-places" value={places} onChange={setPlaces} min={1} max={STRUCTURE_LIMITS.bins} autoFocus />
                  <div className="rounded-xl border border-neutral-200 dark:border-white/10">
                    <Button
                      type="button"
                      variant="ghost"
                      aria-expanded={moreOpen}
                      onClick={() => setMoreOpen((o) => !o)}
                      className="h-auto w-full justify-between rounded-xl px-3.5 py-2.5"
                    >
                      {t('wms.shelves.wiz.more')}
                      <ChevronDown className={cn('size-4 text-neutral-400 transition-transform', moreOpen && 'rotate-180')} />
                    </Button>
                    {moreOpen ? (
                      <div className="space-y-1.5 border-t border-neutral-200 px-3.5 py-3 dark:border-white/10">
                        <Label htmlFor="wiz-capacity" className="text-[13px]">
                          {t('wms.shelves.wiz.capacity')}
                        </Label>
                        <Input
                          id="wiz-capacity"
                          type="number"
                          inputMode="numeric"
                          min={1}
                          value={capacity}
                          placeholder={t('wms.structure.form.capacityNone')}
                          onChange={(e) => setCapacity(e.target.value)}
                          className="block w-40 tabular-nums"
                        />
                        <p className="text-[12px] text-neutral-500">{t('wms.shelves.wiz.capacityHelp')}</p>
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {step === 'ready' ? (
                <div className="space-y-5">
                  <p className="text-[16px] font-medium leading-6">{summary}</p>
                  {existingAisle ? (
                    <p className="text-[13px] text-neutral-500">
                      {t('wms.shelves.wiz.ready.append', { from: pad2(startRack), to: pad2(startRack + units - 1) })}
                    </p>
                  ) : null}
                  <div className="rounded-2xl border-2 border-dashed border-neutral-300 bg-white p-5 dark:border-white/15 dark:bg-white/[0.02]">
                    <p className="mb-3 flex items-center justify-center gap-1.5 text-[12px] font-medium uppercase tracking-wide text-neutral-500">
                      {t('wms.shelves.wiz.ready.example')}
                      <HelpTip text={t('wms.shelves.wiz.ready.exampleTip')} />
                    </p>
                    <DecodedCode
                      rule={structure.namingRule}
                      parts={{
                        aisle: input.aisle,
                        rack: startRack,
                        level: Math.min(2, effectiveLevels),
                        bin: Math.min(3, places),
                        zone: matchedArea?.name ?? (zone.trim() || null),
                      }}
                    />
                  </div>
                  {conflicts.length ? (
                    <p className="flex items-start gap-2 rounded-xl bg-rose-500/10 px-3.5 py-2.5 text-[13px] text-rose-800 dark:text-rose-200">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                      {t('wms.shelves.wiz.conflicts', { codes: conflicts.slice(0, 5).join(', ') })}
                    </p>
                  ) : null}
                  {localError ? (
                    <p className="rounded-xl bg-amber-500/10 px-3.5 py-2.5 text-[13px] text-amber-900 dark:text-amber-100">
                      {t(`wms.structure.err.${localError}` as MessageKey, { detail: '' })}
                    </p>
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
                        {codesOpen ? t('wms.shelves.wiz.ready.hideCodes') : t('wms.shelves.wiz.ready.allCodes', { n: data.count })}
                      </Button>
                      {codesOpen ? (
                        <div dir="ltr" className="mt-2 flex max-h-44 flex-wrap content-start gap-1.5 overflow-y-auto">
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
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {stepError ? (
                <p className="text-[13px] text-destructive">{t(stepError, { detail: '' })}</p>
              ) : null}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="hidden min-w-0 flex-col justify-center gap-4 bg-neutral-50 p-8 dark:bg-white/[0.02] md:flex">
          <ShelfIllustration
            type={type}
            units={units}
            levels={effectiveLevels}
            places={places}
            focus={focus}
            height={300}
            demo={step === 'type'}
            placesOverflowLabel={(n) => t('wms.shelves.wiz.placesOverflow', { n })}
          />
          <p className="text-center text-[14px] font-medium tabular-nums text-neutral-600 dark:text-neutral-300">
            <span className={cn(step === 'aisle' && 'text-primary')}>{t('wms.structure.tree.aisle', { aisle: input.aisle || '?' })}</span>
            <span className="mx-2 text-neutral-400 dark:text-neutral-500">·</span>
            {t('wms.shelves.wiz.total', { n: total })}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-neutral-200 px-6 py-3 dark:border-white/[0.08]">
        <Button type="button" variant="ghost" disabled={index === 0 || Boolean(busy)} onClick={() => go(-1)}>
          {t('wms.shelves.wiz.back')}
        </Button>
        {step === 'ready' ? (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              loading={busy === 'print'}
              disabled={Boolean(busy) || Boolean(localError) || stale || Boolean(conflicts.length) || !data}
              onClick={() => void submit(true)}
            >
              <Printer className="size-4" />
              {t('wms.shelves.wiz.createPrint')}
            </Button>
            <Button
              type="submit"
              loading={busy === 'create'}
              disabled={Boolean(busy) || Boolean(localError) || stale || Boolean(conflicts.length) || !data}
            >
              {t('wms.shelves.wiz.create')}
            </Button>
          </div>
        ) : (
          <Button type="submit" disabled={Boolean(stepError)}>
            {t('wms.shelves.wiz.next')}
          </Button>
        )}
      </div>
    </form>
  )
}
