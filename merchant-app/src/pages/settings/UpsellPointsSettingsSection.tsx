import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { ChevronDown, HelpCircle, Plus, X } from 'lucide-react'

import { Button, SegmentedControl, SkeletonForm } from '@afterlead/ui'
import { useAuth } from '@/auth/auth-context'
import { Switch } from '@/components/ui/switch'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useI18n } from '@/lib/i18n'
import { isDefaultVariantTitle } from '@/lib/variant-display'
import { type VariantSearchHit } from '@/lib/inventory-api'
import { SearchResults } from '@/components/ui/search-results'
import { IndexTable as DataTable, type DataTableColumn } from '@afterlead/ui'
import { useVariantSearch } from '@/lib/use-variant-search'
import { fetchOfferDefaults } from '@/lib/offers-api'
import {
  fetchUpsellRules,
  publishUpsellRules,
  type QuantityLevelPoint,
  type QuantityProductOverride,
  type UpsellEarningRole,
  type UpsellPointsMethod,
  type UpsellRules,
} from '@/lib/upsell-points-api'
import { cn } from '@/lib/utils'
import {
  SettingsDirtyBar,
  SettingsSection,
  sx,
  useUnsavedGuard,
} from '@/pages/settings/settings-ui'
import { formatAppDateTime } from '@/lib/date-format'

const ROLE_OPTIONS: UpsellEarningRole[] = ['AGENT', 'TENANT_ADMIN', 'OWNER']

const DEFAULT_LEVEL_POINTS: Record<number, number> = { 1: 0, 2: 5, 3: 10 }

type BonusMeta = { title: string; imageUrl: string | null }

type QuantityStepRow =
  | { kind: 'step'; fromUnits: number; toUnits: number; points: number }
  | { kind: 'beyond'; fromUnits: number; points: number }

function tndForOnePoint(pointsPerTndAdded: number): number {
  if (!pointsPerTndAdded || pointsPerTndAdded <= 0) return 10
  return Math.round((1 / pointsPerTndAdded) * 1000) / 1000
}

function toPointsPerTnd(tndStep: number): number {
  if (!tndStep || tndStep <= 0) return 0
  return Math.round((1 / tndStep) * 1_000_000) / 1_000_000
}

function fmtNum(n: number, locale: string) {
  return n.toLocaleString(locale, { maximumFractionDigits: 3 })
}

function lastStepPoints(levels: QuantityLevelPoint[]): number {
  const sorted = [...levels].sort((a, b) => a.units - b.units)
  if (sorted.length < 2) return 5
  const last = sorted[sorted.length - 1]!
  const prev = sorted[sorted.length - 2]!
  return Math.max(0, last.points - prev.points)
}

function resolveExtraUnitPoints(
  levels: QuantityLevelPoint[],
  extraUnitPoints: number | null | undefined,
): number {
  if (extraUnitPoints != null && Number.isFinite(extraUnitPoints)) {
    return Math.max(0, extraUnitPoints)
  }
  return lastStepPoints(levels)
}

/** Cumulative levels → step deltas + open-ended beyond row (UI only). */
function levelsToSteps(
  levels: QuantityLevelPoint[],
  extraUnitPoints: number | null | undefined,
): QuantityStepRow[] {
  const sorted = [...levels].sort((a, b) => a.units - b.units)
  const steps: QuantityStepRow[] = []
  for (let i = 0; i < sorted.length - 1; i++) {
    const from = sorted[i]!
    const to = sorted[i + 1]!
    steps.push({
      kind: 'step',
      fromUnits: from.units,
      toUnits: to.units,
      points: Math.max(0, to.points - from.points),
    })
  }
  const lastUnits = sorted[sorted.length - 1]?.units ?? 3
  steps.push({
    kind: 'beyond',
    fromUnits: lastUnits,
    points: resolveExtraUnitPoints(sorted, extraUnitPoints),
  })
  return steps
}

/** Step deltas → cumulative levels (×1 always 0) + extraUnitPoints. */
function stepsToLevels(steps: QuantityStepRow[]): {
  levels: QuantityLevelPoint[]
  extraUnitPoints: number
} {
  const transitions = steps.filter(
    (s): s is Extract<QuantityStepRow, { kind: 'step' }> => s.kind === 'step',
  )
  const beyond = steps.find((s) => s.kind === 'beyond')
  const levels: QuantityLevelPoint[] = [{ units: 1, points: 0 }]
  let cumulative = 0
  for (const s of transitions) {
    cumulative += Math.max(0, s.points)
    levels.push({ units: s.toUnits, points: cumulative })
  }
  const lastStep = transitions.length
    ? Math.max(0, transitions[transitions.length - 1]!.points)
    : 5
  return {
    levels,
    extraUnitPoints:
      beyond != null ? Math.max(0, beyond.points) : lastStep,
  }
}

function pointsForQuantityUi(
  qty: number,
  levels: QuantityLevelPoint[],
  extraUnitPoints: number | null | undefined,
): number {
  if (qty <= 0) return 0
  const sorted = [...levels].sort((a, b) => a.units - b.units)
  if (!sorted.length) return 0
  const last = sorted[sorted.length - 1]!
  if (qty <= last.units) {
    let best = 0
    for (const row of sorted) {
      if (row.units <= qty) best = row.points
      else break
    }
    return best
  }
  const step = resolveExtraUnitPoints(sorted, extraUnitPoints)
  return last.points + (qty - last.units) * step
}

function mergeLevels(
  offerUnits: number[],
  saved: QuantityLevelPoint[],
  extraUnitPoints?: number | null,
): QuantityLevelPoint[] {
  const byUnits = new Map(saved.map((r) => [r.units, r.points]))
  // Keep saved levels; ensure ×1 and common offer units that sit within/near the table.
  // Units above the highest saved level are covered by the open-ended "beyond" step.
  const maxSaved = saved.length
    ? Math.max(...saved.map((r) => r.units))
    : 3
  const units = new Set<number>([
    1,
    ...saved.map((r) => r.units),
    ...offerUnits.filter((u) => u >= 1 && u <= maxSaved),
  ])
  if (![...units].some((u) => u === 2)) units.add(2)
  if (![...units].some((u) => u === 3) && maxSaved >= 3) units.add(3)
  const sorted = [...units].filter((u) => u >= 1).sort((a, b) => a - b)
  let lastPts = 0
  let lastStep = 5
  return sorted.map((units, i) => {
    const savedPts = byUnits.get(units)
    if (savedPts != null) {
      if (i > 0) lastStep = Math.max(0, savedPts - lastPts)
      lastPts = savedPts
      return { units, points: savedPts }
    }
    const fallback = DEFAULT_LEVEL_POINTS[units]
    if (fallback != null) {
      if (i > 0) lastStep = Math.max(0, fallback - lastPts)
      lastPts = fallback
      return { units, points: fallback }
    }
    const step =
      extraUnitPoints != null && Number.isFinite(extraUnitPoints)
        ? Math.max(0, extraUnitPoints)
        : lastStep
    const pts = lastPts + step
    lastPts = pts
    lastStep = step
    return { units, points: pts }
  })
}

function serializeRules(r: UpsellRules) {
  return {
    enabled: r.enabled,
    method: r.method ?? 'AMOUNT',
    pointsPerTndAdded: r.pointsPerTndAdded,
    quantityLevelPoints: [...(r.quantityLevelPoints ?? [])]
      .map((l) => ({ units: l.units, points: l.points }))
      .sort((a, b) => a.units - b.units),
    extraUnitPoints: r.extraUnitPoints ?? null,
    quantityProductOverrides: [...(r.quantityProductOverrides ?? [])]
      .map((o) => ({
        productId: o.productId,
        levels: [...(o.levels ?? [])]
          .map((l) => ({ units: l.units, points: l.points }))
          .sort((a, b) => a.units - b.units),
        extraUnitPoints: o.extraUnitPoints ?? null,
      }))
      .sort((a, b) => a.productId.localeCompare(b.productId)),
    fixedPointsQuantityUpsell: r.fixedPointsQuantityUpsell,
    fixedPointsCrossSell: r.fixedPointsCrossSell,
    fixedPointsUpgrade: r.fixedPointsUpgrade,
    dailyCap: r.dailyCap,
    monthlyCap: r.monthlyCap,
    tndPerPoint: r.tndPerPoint,
    validateOn: r.validateOn,
    earningRoles: [...r.earningRoles].sort(),
    allowManagerAdjust: r.allowManagerAdjust,
    productBonuses: (r.productBonuses ?? []).map((b) => ({
      productId: b.productId ?? null,
      variantId: b.variantId ?? null,
      sku: b.sku ?? null,
      points: b.points,
    })),
  }
}

function rulesEqual(a: UpsellRules, b: UpsellRules): boolean {
  return JSON.stringify(serializeRules(a)) === JSON.stringify(serializeRules(b))
}

function normalizeRules(
  active: UpsellRules,
  offerUnits: number[],
): UpsellRules {
  const levels = mergeLevels(
    offerUnits,
    active.quantityLevelPoints ?? [],
    active.extraUnitPoints,
  )
  const extra =
    active.extraUnitPoints != null
      ? active.extraUnitPoints
      : lastStepPoints(levels)
  return {
    ...active,
    method: active.method === 'QUANTITY' ? 'QUANTITY' : 'AMOUNT',
    quantityLevelPoints: levels,
    extraUnitPoints: extra,
    quantityProductOverrides: (active.quantityProductOverrides ?? []).map((o) => {
      const ovLevels = mergeLevels(offerUnits, o.levels ?? [], o.extraUnitPoints)
      return {
        ...o,
        levels: ovLevels,
        extraUnitPoints:
          o.extraUnitPoints != null ? o.extraUnitPoints : lastStepPoints(ovLevels),
      }
    }),
  }
}

function FieldTip({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className="inline-flex size-4 shrink-0 items-center justify-center text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
          aria-label={text}
        >
          <HelpCircle className="size-3.5" strokeWidth={1.75} />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top">{text}</TooltipContent>
    </Tooltip>
  )
}

function InlineNum({
  value,
  onChange,
  step = 1,
  min = 0,
  width = 'w-16',
  disabled,
}: {
  value: number | ''
  onChange: (n: number | '') => void
  step?: number
  min?: number
  width?: string
  disabled?: boolean
}) {
  return (
    <input
      type="number"
      step={step}
      min={min}
      disabled={disabled}
      value={value}
      onChange={(e) => {
        const raw = e.target.value
        if (raw.trim() === '') {
          onChange('')
          return
        }
        onChange(Number(raw))
      }}
      className={cn(
        ['mx-1', 'inline-flex', 'h-8', 'rounded-md', 'border', 'border-neutral-300', 'bg-white', 'px-2', 'text-center', 'text-body-md', 'font-medium', 'text-neutral-900', 'outline-none'],
        ['focus:border-neutral-500', 'focus:ring-2', 'focus:ring-neutral-900/15'],
        'dark:border-neutral-500 dark:bg-neutral-950 dark:text-neutral-100',
        width,
      )}
    />
  )
}

function ProductSearchPicker({
  token,
  disabled,
  placeholder,
  onPick,
  picked,
  onClear,
}: {
  token: string
  disabled?: boolean
  placeholder: string
  onPick: (hit: VariantSearchHit) => void
  picked?: { title: string; imageUrl?: string | null } | null
  onClear?: () => void
}) {
  const { t } = useI18n()
  const [q, setQ] = useState('')

  const search = useVariantSearch({
    token,
    query: q,
    minLength: 2,
    enabled: Boolean(!picked && q.trim().length >= 2),
  })
  const hits = search.items.slice(0, 8)
  const panelOpen = q.trim().length >= 2

  if (picked) {
    return (
      <div className="flex min-w-0 items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-950">
        <ProductThumb imageUrl={picked.imageUrl} />
        <span className="min-w-0 flex-1 truncate text-button">{picked.title}</span>
        {onClear ? (
          <button
            type="button"
            className="rounded p-0.5 text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700 dark:hover:bg-white/10"
            onClick={onClear}
            aria-label={t('ordersUi.clearSelection')}
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>
    )
  }

  return (
    <div className="relative min-w-0">
      <input
        type="search"
        name="app-search"
        autoComplete="off"
        className={sx.control}
        disabled={disabled}
        placeholder={placeholder}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {panelOpen ? (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-neutral-200 bg-surface-2 shadow-lg dark:border-neutral-700">
          <SearchResults
            query={q}
            isPending={search.isPending}
            isFetching={search.isFetching}
            isFetched={search.isFetched}
            itemCount={hits.length}
            isError={search.isError}
            onRetry={() => void search.refetch()}
            rowKind="product"
            listProps={{ className: 'max-h-48 overflow-auto' }}
          >
            {hits.map((h) => {
              const title =
                h.product.title +
                (!isDefaultVariantTitle(h.title) ? ` — ${h.title}` : '')
              return (
                <li key={h.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 px-2.5 py-2 text-start hover:bg-neutral-50 dark:hover:bg-white/5"
                    onClick={() => {
                      onPick(h)
                      setQ('')
                    }}
                  >
                    <ProductThumb imageUrl={h.imageUrl ?? h.product.imageUrl} />
                    <span className="min-w-0 flex-1 truncate text-button">{title}</span>
                  </button>
                </li>
              )
            })}
          </SearchResults>
        </div>
      ) : null}
    </div>
  )
}

function ProductThumb({ imageUrl }: { imageUrl?: string | null }) {
  return imageUrl ? (
    <img
      src={imageUrl}
      alt=""
      className="size-8 shrink-0 rounded-md object-cover bg-neutral-100 dark:bg-neutral-800"
    />
  ) : (
    <span className="size-8 shrink-0 rounded-md bg-neutral-100 dark:bg-neutral-800" />
  )
}

function QuantityStepTable({
  levels,
  extraUnitPoints,
  onChange,
  disabled,
}: {
  levels: QuantityLevelPoint[]
  extraUnitPoints: number | null | undefined
  onChange: (next: {
    levels: QuantityLevelPoint[]
    extraUnitPoints: number
  }) => void
  disabled?: boolean
}) {
  const { t } = useI18n()
  const steps = useMemo(
    () => levelsToSteps(levels, extraUnitPoints),
    [levels, extraUnitPoints],
  )

  function commitSteps(nextSteps: QuantityStepRow[]) {
    onChange(stepsToLevels(nextSteps))
  }

  function addLevel() {
    const maxUnits = Math.max(1, ...levels.map((l) => l.units))
    const stepPts = resolveExtraUnitPoints(levels, extraUnitPoints)
    const withoutBeyond = steps.filter((s) => s.kind === 'step')
    commitSteps([
      ...withoutBeyond,
      {
        kind: 'step',
        fromUnits: maxUnits,
        toUnits: maxUnits + 1,
        points: stepPts,
      },
      { kind: 'beyond', fromUnits: maxUnits + 1, points: stepPts },
    ])
  }

  type StepRow = QuantityStepRow & { index: number }
  const rows: StepRow[] = steps.map((s, index) => ({ ...s, index }))

  const columns = useMemo((): Array<DataTableColumn<StepRow>> => {
    return [
      {
        id: 'passage',
        header: t('settings.upsell.col.passage'),
        secondary: false,
        cell: (row) =>
          row.kind === 'beyond' ? (
            <span>
              {t('settings.upsell.quantity.stepBeyond', { units: `×${row.fromUnits}` })}
            </span>
          ) : (
            <span className="tabular-nums">
              {t('settings.upsell.quantity.stepFromTo', {
                from: `×${row.fromUnits}`,
                to: `×${row.toUnits}`,
              })}
            </span>
          ),
      },
      {
        id: 'points',
        header: t('settings.upsell.col.pointsEarned'),
        cell: (row) => (
          <span onClick={(e) => e.stopPropagation()}>
            <InlineNum
              value={row.points}
              width="w-20"
              min={0}
              disabled={disabled}
              onChange={(n) => {
                const pts = typeof n === 'number' ? Math.max(0, n) : 0
                const next = steps.map((s, i) =>
                  i === row.index ? { ...s, points: pts } : s,
                )
                commitSteps(next)
              }}
            />
          </span>
        ),
      },
    ]
  }, [t, steps, disabled])

  return (
    <div className="space-y-2">
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(row) =>
          row.kind === 'beyond'
            ? `beyond-${row.fromUnits}`
            : `step-${row.fromUnits}-${row.toUnits}`
        }
        pageSize={rows.length || 10}
        className="max-w-md"
        aria-label={t('settings.upsell.col.passage')}
      />
      <Button
        type="button"
        variant="secondary"
        size="sm"
        disabled={disabled}
        onClick={addLevel}
      >
        <Plus className="size-3.5" />
        {t('settings.upsell.quantity.addLevel')}
      </Button>
    </div>
  )
}

type ProductBonusRow = NonNullable<UpsellRules['productBonuses']>[number] & { index: number }

function ProductBonusesTable({
  rows,
  token,
  bonusMeta,
  onBonusMeta,
  onPatchBonuses,
}: {
  rows: ProductBonusRow[]
  token: string | null
  bonusMeta: Record<string, BonusMeta>
  onBonusMeta: Dispatch<SetStateAction<Record<string, BonusMeta>>>
  onPatchBonuses: (next: NonNullable<UpsellRules['productBonuses']>) => void
}) {
  const { t } = useI18n()
  const columns = useMemo((): Array<DataTableColumn<ProductBonusRow>> => {
    return [
      {
        id: 'product',
        header: t('settings.upsell.col.product'),
        secondary: false,
        cell: (b) => {
          const metaKey = b.productId || b.sku || `row-${b.index}`
          const meta = bonusMeta[metaKey]
          const pickedTitle = meta?.title || b.sku || (b.productId ? b.productId.slice(0, 8) : null)
          return token ? (
            <ProductSearchPicker
              token={token}
              placeholder={t('settings.upsell.searchProduct')}
              picked={
                pickedTitle
                  ? {
                      title: pickedTitle,
                      imageUrl: meta?.imageUrl ?? null,
                    }
                  : null
              }
              onClear={() => {
                const next = rows.map((row) =>
                  row.index === b.index ? { ...row, points: row.points } : row,
                )
                onPatchBonuses(
                  next.map(({ index: _i, productId: _p, sku: _s, variantId: _v, ...rest }) => rest),
                )
              }}
              onPick={(h) => {
                const next = rows.map((row) =>
                  row.index === b.index
                    ? { ...row, productId: h.product.id, points: row.points ?? 0 }
                    : row,
                )
                onPatchBonuses(next.map(({ index: _i, ...rest }) => rest))
                onBonusMeta((m) => ({
                  ...m,
                  [h.product.id]: {
                    title: h.product.title,
                    imageUrl: h.imageUrl ?? h.product.imageUrl,
                  },
                }))
              }}
            />
          ) : null
        },
      },
      {
        id: 'bonusPoints',
        header: t('settings.upsell.col.bonusPoints'),
        cell: (b) => (
          <span onClick={(e) => e.stopPropagation()}>
            <InlineNum
              value={b.points}
              width="w-20"
              min={0}
              onChange={(n) => {
                const next = rows.map((row) =>
                  row.index === b.index
                    ? { ...row, points: typeof n === 'number' ? n : 0 }
                    : row,
                )
                onPatchBonuses(next.map(({ index: _i, ...rest }) => rest))
              }}
            />
          </span>
        ),
      },
      {
        id: 'remove',
        header: '',
        align: 'end',
        secondary: false,
        cell: (b) => (
          <button
            type="button"
            className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-white/10"
            onClick={() =>
              onPatchBonuses(
                rows.filter((row) => row.index !== b.index).map(({ index: _i, ...rest }) => rest),
              )
            }
            aria-label={t('common.remove')}
          >
            <X className="size-4" />
          </button>
        ),
      },
    ]
  }, [t, token, bonusMeta, rows, onPatchBonuses, onBonusMeta])
  return (
    <DataTable
      rows={rows}
      columns={columns}
      rowKey={(row) => String(row.index)}
      aria-label={t('settings.upsell.productBonusTitle')}
    />
  )
}

export function UpsellPointsSettingsSection({ canManage }: { canManage: boolean }) {
  const { token } = useAuth()
  const { t, locale } = useI18n()
  const dateLocale = locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN'

  const [baseline, setBaseline] = useState<UpsellRules | null>(null)
  const [rules, setRules] = useState<UpsellRules | null>(null)
  const [offerUnits, setOfferUnits] = useState<number[]>([1, 2, 3])
  const [bonusOpen, setBonusOpen] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [tndStepDraft, setTndStepDraft] = useState<number | ''>(10)
  const [bonusMeta, setBonusMeta] = useState<Record<string, BonusMeta>>({})
  const [overrideMeta, setOverrideMeta] = useState<Record<string, BonusMeta>>({})

  useEffect(() => {
    if (!token || !canManage) return
    Promise.all([fetchUpsellRules(token), fetchOfferDefaults(token)])
      .then(([r, defaults]) => {
        const units = [
          1,
          ...defaults.items.map((d) => d.units).filter((u) => u >= 1),
        ]
        setOfferUnits(units)
        const normalized = normalizeRules(r.active, units)
        setRules(normalized)
        setBaseline(normalized)
        setTndStepDraft(tndForOnePoint(normalized.pointsPerTndAdded))
        const hasFixed =
          normalized.fixedPointsCrossSell > 0 ||
          normalized.fixedPointsUpgrade > 0 ||
          normalized.fixedPointsQuantityUpsell > 0 ||
          (normalized.productBonuses?.length ?? 0) > 0
        setBonusOpen(hasFixed)
      })
      .catch((e: Error) => setErr(e.message))
  }, [token, canManage])

  const dirty = Boolean(rules && baseline && !rulesEqual(rules, baseline))
  useUnsavedGuard(dirty)

  const changeSummary = useMemo(() => {
    if (!dirty || !rules || !baseline) return null
    const parts: string[] = []
    if (rules.enabled !== baseline.enabled) {
      parts.push(
        rules.enabled
          ? t('settings.upsell.summary.enabledOn')
          : t('settings.upsell.summary.enabledOff'),
      )
    }
    if (rules.method !== baseline.method) {
      parts.push(t('settings.upsell.summary.method'))
    }
    if (
      rules.pointsPerTndAdded !== baseline.pointsPerTndAdded ||
      rules.extraUnitPoints !== baseline.extraUnitPoints ||
      JSON.stringify(rules.quantityLevelPoints) !==
        JSON.stringify(baseline.quantityLevelPoints) ||
      JSON.stringify(rules.quantityProductOverrides) !==
        JSON.stringify(baseline.quantityProductOverrides)
    ) {
      parts.push(t('settings.upsell.summary.baseRule'))
    }
    if (rules.tndPerPoint !== baseline.tndPerPoint) {
      parts.push(t('settings.upsell.summary.payroll'))
    }
    if (rules.validateOn !== baseline.validateOn) {
      parts.push(t('settings.upsell.summary.validateOn'))
    }
    if (
      rules.fixedPointsCrossSell !== baseline.fixedPointsCrossSell ||
      rules.fixedPointsUpgrade !== baseline.fixedPointsUpgrade ||
      rules.fixedPointsQuantityUpsell !== baseline.fixedPointsQuantityUpsell ||
      JSON.stringify(rules.productBonuses) !== JSON.stringify(baseline.productBonuses)
    ) {
      parts.push(t('settings.upsell.summary.bonus'))
    }
    if (
      rules.dailyCap !== baseline.dailyCap ||
      rules.monthlyCap !== baseline.monthlyCap ||
      rules.allowManagerAdjust !== baseline.allowManagerAdjust ||
      JSON.stringify([...rules.earningRoles].sort()) !==
        JSON.stringify([...baseline.earningRoles].sort())
    ) {
      parts.push(t('settings.upsell.summary.advanced'))
    }
    return parts.length ? parts.join(' · ') : t('settings.common.unsavedChanges')
  }, [dirty, rules, baseline, t])

  const example = useMemo(() => {
    if (!rules) return null
    const eventLabel =
      rules.validateOn === 'COD_COLLECTED'
        ? t('settings.upsell.validate.cod')
        : t('settings.upsell.validate.delivered')
    if (rules.method === 'QUANTITY') {
      const levels = rules.quantityLevelPoints ?? []
      const extra = rules.extraUnitPoints
      const sortedUnits = [...levels]
        .map((l) => l.units)
        .sort((a, b) => a - b)
      const maxUnits = sortedUnits[sortedUnits.length - 1] ?? 3
      const midFrom =
        sortedUnits.find((u) => u >= 2 && u < maxUnits) ??
        sortedUnits[0] ??
        1
      const midTo = sortedUnits.find((u) => u > midFrom) ?? maxUnits
      const scenarios = [
        { from: midFrom, to: midTo },
        { from: 1, to: maxUnits },
        { from: maxUnits, to: maxUnits },
      ]
      const lines = scenarios.map(({ from, to }) => {
        const pts = Math.max(
          0,
          pointsForQuantityUi(to, levels, extra) -
            pointsForQuantityUi(from, levels, extra),
        )
        const pay = Math.round(pts * rules.tndPerPoint * 1000) / 1000
        return { from, to, pts, pay }
      })
      return { kind: 'QUANTITY' as const, lines, eventLabel }
    }
    const step =
      typeof tndStepDraft === 'number' && tndStepDraft > 0
        ? tndStepDraft
        : tndForOnePoint(rules.pointsPerTndAdded)
    const added = 49
    const pts = Math.max(0, Math.floor(added / step))
    const pay = Math.round(pts * rules.tndPerPoint * 1000) / 1000
    return {
      kind: 'AMOUNT' as const,
      added,
      pts,
      pay,
      step,
      event: eventLabel.toLowerCase(),
    }
  }, [rules, tndStepDraft, t])

  if (!canManage) return null

  function patch(p: Partial<UpsellRules>) {
    if (!rules) return
    setRules({ ...rules, ...p })
  }

  function setMethod(method: UpsellPointsMethod) {
    patch({ method })
  }

  function toggleRole(role: UpsellEarningRole) {
    if (!rules) return
    const set = new Set(rules.earningRoles)
    if (set.has(role)) {
      if (set.size <= 1) return
      set.delete(role)
    } else {
      set.add(role)
    }
    patch({ earningRoles: [...set] })
  }

  function reset() {
    if (!baseline) return
    setRules(baseline)
    setTndStepDraft(tndForOnePoint(baseline.pointsPerTndAdded))
    setErr(null)
  }

  async function save() {
    if (!token || !rules) return
    setBusy(true)
    setErr(null)
    try {
      const nextRules = await publishUpsellRules(token, {
        enabled: rules.enabled,
        method: rules.method,
        pointsPerTndAdded: rules.pointsPerTndAdded,
        quantityLevelPoints: rules.quantityLevelPoints,
        extraUnitPoints: rules.extraUnitPoints ?? null,
        quantityProductOverrides: rules.quantityProductOverrides.map((o) => ({
          productId: o.productId,
          levels: o.levels,
          extraUnitPoints: o.extraUnitPoints ?? null,
        })),
        fixedPointsQuantityUpsell: rules.fixedPointsQuantityUpsell,
        fixedPointsCrossSell: rules.fixedPointsCrossSell,
        fixedPointsUpgrade: rules.fixedPointsUpgrade,
        dailyCap: rules.dailyCap,
        monthlyCap: rules.monthlyCap,
        tndPerPoint: rules.tndPerPoint,
        validateOn: rules.validateOn,
        earningRoles: rules.earningRoles,
        allowManagerAdjust: rules.allowManagerAdjust,
        productBonuses: rules.productBonuses.map((b) => ({
          productId: b.productId,
          variantId: b.variantId,
          sku: b.sku,
          points: b.points,
        })),
      })
      const normalized = normalizeRules(nextRules, offerUnits)
      setRules(normalized)
      setBaseline(normalized)
      setTndStepDraft(tndForOnePoint(normalized.pointsPerTndAdded))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const methodItems = [
    { id: 'AMOUNT', label: t('settings.upsell.method.amount') },
    { id: 'QUANTITY', label: t('settings.upsell.method.quantity') },
  ]

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-4">
        <SettingsDirtyBar
          dirty={dirty}
          saving={busy}
          onCancel={reset}
          onSave={() => void save()}
          error={err}
          summary={changeSummary}
        />

        {!rules ? (
          <SkeletonForm fields={4} />
        ) : (
          <>
            <section className={sx.card}>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <h2 className="text-heading-lg text-neutral-900 dark:text-neutral-50">
                      {t('settings.upsell.enableTitle')}
                    </h2>
                    <FieldTip text={t('settings.upsell.enableTip')} />
                  </div>
                  <p className="text-body-md text-neutral-600 dark:text-neutral-300">
                    {t('settings.upsell.enableDesc')}
                  </p>
                </div>
                <Switch
                  checked={rules.enabled}
                  onCheckedChange={(v) => patch({ enabled: v })}
                  aria-label={t('settings.upsell.enableTitle')}
                />
              </div>
            </section>

            <SettingsSection
              title={t('settings.upsell.baseTitle')}
              description={t('settings.upsell.baseDesc')}
            >
              <div className="space-y-4 text-body-md leading-7 text-neutral-800 dark:text-neutral-100">
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-label">
                    {t('settings.upsell.methodLabel')}
                    <FieldTip text={t('settings.upsell.methodTip')} />
                  </div>
                  <SegmentedControl
                    items={methodItems}
                    value={rules.method}
                    onChange={(id) => setMethod(id as UpsellPointsMethod)}
                    ariaLabel={t('settings.upsell.methodLabel')}
                  />
                  {rules.method === 'QUANTITY' ? (
                    <p className="text-body-sm text-neutral-500 dark:text-neutral-400">
                      {t('settings.upsell.method.quantityHelp')}
                    </p>
                  ) : null}
                </div>

                {rules.method === 'AMOUNT' ? (
                  <p className="flex flex-wrap items-center gap-x-1">
                    <span>{t('settings.upsell.base.pointForEach')}</span>
                    <InlineNum
                      value={tndStepDraft}
                      width="w-14"
                      step={1}
                      min={1}
                      onChange={(n) => {
                        setTndStepDraft(n)
                        if (typeof n === 'number' && n > 0) {
                          patch({ pointsPerTndAdded: toPointsPerTnd(n) })
                        }
                      }}
                    />
                    <span>{t('settings.upsell.base.tndAdded')}</span>
                    <FieldTip text={t('settings.upsell.base.pointForEachTip')} />
                  </p>
                ) : (
                  <div className="space-y-3">
                    <p className="text-body-md text-neutral-600 dark:text-neutral-300">
                      {t('settings.upsell.quantity.defaultDesc')}
                    </p>
                    <QuantityStepTable
                      levels={rules.quantityLevelPoints}
                      extraUnitPoints={rules.extraUnitPoints}
                      onChange={({ levels, extraUnitPoints }) =>
                        patch({ quantityLevelPoints: levels, extraUnitPoints })
                      }
                    />
                    <div className="space-y-2 border-t border-neutral-200 pt-3 dark:border-neutral-700">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-body-md">
                          {t('settings.upsell.quantity.customizeTitle')}
                        </h3>
                      </div>
                      <p className="text-body-sm text-neutral-500">
                        {t('settings.upsell.quantity.customizeDesc')}
                      </p>
                      <div className="space-y-3">
                        {(rules.quantityProductOverrides ?? []).map((ov, i) => {
                          const meta = overrideMeta[ov.productId]
                          const title =
                            meta?.title ||
                            ov.title ||
                            (ov.productId ? ov.productId.slice(0, 8) : '')
                          return (
                            <div
                              key={ov.productId || i}
                              className="rounded-lg border border-neutral-200 p-3 dark:border-neutral-700"
                            >
                              <div className="mb-2 flex items-start gap-2">
                                <div className="min-w-0 flex-1">
                                  {token ? (
                                    <ProductSearchPicker
                                      token={token}
                                      placeholder={t('settings.upsell.searchProduct')}
                                      picked={
                                        ov.productId
                                          ? {
                                              title,
                                              imageUrl: meta?.imageUrl ?? ov.imageUrl ?? null,
                                            }
                                          : null
                                      }
                                      onClear={() => {
                                        const next = [...rules.quantityProductOverrides]
                                        next.splice(i, 1)
                                        patch({ quantityProductOverrides: next })
                                      }}
                                      onPick={(h) => {
                                        const next = [...rules.quantityProductOverrides]
                                        next[i] = {
                                          productId: h.product.id,
                                          levels: mergeLevels(
                                            offerUnits,
                                            next[i]?.levels ?? rules.quantityLevelPoints,
                                            next[i]?.extraUnitPoints ??
                                              rules.extraUnitPoints,
                                          ),
                                          extraUnitPoints:
                                            next[i]?.extraUnitPoints ??
                                            rules.extraUnitPoints ??
                                            lastStepPoints(rules.quantityLevelPoints),
                                        }
                                        patch({ quantityProductOverrides: next })
                                        setOverrideMeta((m) => ({
                                          ...m,
                                          [h.product.id]: {
                                            title: h.product.title,
                                            imageUrl: h.imageUrl ?? h.product.imageUrl,
                                          },
                                        }))
                                      }}
                                    />
                                  ) : null}
                                </div>
                                <button
                                  type="button"
                                  className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-white/10"
                                  onClick={() =>
                                    patch({
                                      quantityProductOverrides:
                                        rules.quantityProductOverrides.filter((_, j) => j !== i),
                                    })
                                  }
                                  aria-label={t('common.remove')}
                                >
                                  <X className="size-4" />
                                </button>
                              </div>
                              <QuantityStepTable
                                levels={ov.levels}
                                extraUnitPoints={ov.extraUnitPoints}
                                onChange={({ levels, extraUnitPoints }) => {
                                  const next = [...rules.quantityProductOverrides]
                                  next[i] = { ...ov, levels, extraUnitPoints }
                                  patch({ quantityProductOverrides: next })
                                }}
                              />
                            </div>
                          )
                        })}
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          const empty: QuantityProductOverride = {
                            productId: '',
                            levels: mergeLevels(
                              offerUnits,
                              rules.quantityLevelPoints,
                              rules.extraUnitPoints,
                            ),
                            extraUnitPoints:
                              rules.extraUnitPoints ??
                              lastStepPoints(rules.quantityLevelPoints),
                          }
                          patch({
                            quantityProductOverrides: [
                              ...(rules.quantityProductOverrides ?? []),
                              empty,
                            ],
                          })
                        }}
                      >
                        <Plus className="size-3.5" />
                        {t('settings.upsell.quantity.addOverride')}
                      </Button>
                    </div>
                  </div>
                )}

                <p id="point-worth" className="flex flex-wrap items-center gap-x-1">
                  <span>{t('settings.upsell.base.pointWorth')}</span>
                  <InlineNum
                    value={rules.tndPerPoint}
                    width="w-20"
                    step={0.001}
                    min={0}
                    onChange={(n) =>
                      patch({ tndPerPoint: typeof n === 'number' ? n : 0 })
                    }
                  />
                  <span>{t('settings.upsell.base.tndOnPayroll')}</span>
                  <FieldTip text={t('settings.upsell.base.pointWorthTip')} />
                </p>

                <p className="flex flex-wrap items-center gap-x-1">
                  <span>{t('settings.upsell.base.validatedWhen')}</span>
                  <select
                    className={cn(sx.control, 'mx-1 h-8 w-auto min-w-[10rem]')}
                    value={rules.validateOn}
                    onChange={(e) =>
                      patch({
                        validateOn: e.target.value as UpsellRules['validateOn'],
                      })
                    }
                  >
                    <option value="DELIVERED">{t('settings.upsell.validate.delivered')}</option>
                    <option value="COD_COLLECTED">
                      {t('settings.upsell.validate.cod')}
                    </option>
                  </select>
                  <FieldTip text={t('settings.upsell.base.validatedWhenTip')} />
                </p>

                {example ? (
                  <div className="rounded-lg border border-amber-200/80 bg-amber-50/80 px-3.5 py-2.5 text-body-md text-amber-950 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-100">
                    {example.kind === 'QUANTITY' ? (
                      <ul className="space-y-1">
                        {example.lines.map((line, i) => (
                          <li key={`${line.from}-${line.to}-${i}`}>
                            {line.pts <= 0
                              ? t('settings.upsell.example.qty.none', {
                                  qty: `×${line.from}`,
                                })
                              : i === 0
                                ? t('settings.upsell.example.qty.step', {
                                    from: `×${line.from}`,
                                    to: `×${line.to}`,
                                    points: fmtNum(line.pts, dateLocale),
                                    pay: fmtNum(line.pay, dateLocale),
                                  })
                                : t('settings.upsell.example.qty.multi', {
                                    from: `×${line.from}`,
                                    to: `×${line.to}`,
                                    points: fmtNum(line.pts, dateLocale),
                                    pay: fmtNum(line.pay, dateLocale),
                                  })}
                          </li>
                        ))}
                        <li className="pt-0.5 text-body-sm opacity-90">
                          {t('settings.upsell.example.qty.paidWhen', {
                            event: example.eventLabel,
                          })}
                        </li>
                      </ul>
                    ) : (
                      t('settings.upsell.example.amount', {
                        added: fmtNum(example.added, dateLocale),
                        points: fmtNum(example.pts, dateLocale),
                        pay: fmtNum(example.pay, dateLocale),
                        event: example.event,
                      })
                    )}
                  </div>
                ) : null}
              </div>
            </SettingsSection>

            <Collapsible open={bonusOpen} onOpenChange={setBonusOpen}>
              <section className={sx.card}>
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 text-start"
                  >
                    <div>
                      <h2 className={sx.sectionTitle}>{t('settings.upsell.fixedBonusTitle')}</h2>
                      <p className={sx.sectionDesc}>{t('settings.upsell.fixedBonusDesc')}</p>
                    </div>
                    <ChevronDown
                      className={cn(
                        'size-4 shrink-0 text-neutral-400 transition-transform',
                        bonusOpen && 'rotate-180',
                      )}
                    />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="mt-4 space-y-4 border-t border-neutral-200 pt-4 dark:border-neutral-700">
                    <p className="flex flex-wrap items-center gap-2 text-body-md text-neutral-700 dark:text-neutral-200">
                      <span>{t('settings.upsell.bonus.prefix')}</span>
                      <label className="inline-flex flex-col items-center gap-0.5">
                        <InlineNum
                          value={rules.fixedPointsCrossSell}
                          width="w-14"
                          min={0}
                          onChange={(n) =>
                            patch({
                              fixedPointsCrossSell: typeof n === 'number' ? n : 0,
                            })
                          }
                        />
                        <span className="text-body-xs text-neutral-500">
                          {t('settings.upsell.bonus.cross')}
                        </span>
                      </label>
                      <label className="inline-flex flex-col items-center gap-0.5">
                        <InlineNum
                          value={rules.fixedPointsUpgrade}
                          width="w-14"
                          min={0}
                          onChange={(n) =>
                            patch({
                              fixedPointsUpgrade: typeof n === 'number' ? n : 0,
                            })
                          }
                        />
                        <span className="text-body-xs text-neutral-500">
                          {t('settings.upsell.bonus.upgrade')}
                        </span>
                      </label>
                      <label className="inline-flex flex-col items-center gap-0.5">
                        <InlineNum
                          value={rules.fixedPointsQuantityUpsell}
                          width="w-14"
                          min={0}
                          onChange={(n) =>
                            patch({
                              fixedPointsQuantityUpsell: typeof n === 'number' ? n : 0,
                            })
                          }
                        />
                        <span className="text-body-xs text-neutral-500">
                          {t('settings.upsell.bonus.qty')}
                        </span>
                      </label>
                      <span>{t('settings.upsell.bonus.suffix')}</span>
                      <FieldTip text={t('settings.upsell.bonus.tip')} />
                    </p>

                    <div>
                      <h3 className="mb-2 text-heading-md">
                        {t('settings.upsell.productBonusTitle')}
                      </h3>
                      <p className="mb-3 text-body-sm text-neutral-500">
                        {t('settings.upsell.productBonusDesc')}
                      </p>
                      <ProductBonusesTable
                        rows={(rules.productBonuses ?? []).map((b, index) => ({ ...b, index }))}
                        token={token}
                        bonusMeta={bonusMeta}
                        onBonusMeta={setBonusMeta}
                        onPatchBonuses={(next) => patch({ productBonuses: next })}
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="mt-3"
                        onClick={() =>
                          patch({
                            productBonuses: [...rules.productBonuses, { points: 0 }],
                          })
                        }
                      >
                        <Plus className="size-3.5" />
                        {t('settings.upsell.addProduct')}
                      </Button>
                    </div>
                  </div>
                </CollapsibleContent>
              </section>
            </Collapsible>

            <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
              <section className={sx.card}>
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 text-start"
                  >
                    <div>
                      <h2 className={sx.sectionTitle}>
                        {t('settings.upsell.advancedTitle')}
                      </h2>
                      <p className={sx.sectionDesc}>
                        {t('settings.upsell.advancedDesc')}
                      </p>
                    </div>
                    <ChevronDown
                      className={cn(
                        'size-4 shrink-0 text-neutral-400 transition-transform',
                        advancedOpen && 'rotate-180',
                      )}
                    />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="mt-4 space-y-4 border-t border-neutral-200 pt-4 dark:border-neutral-700">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-1 flex items-center gap-1.5 text-body-md">
                          {t('settings.upsell.dailyCap')}
                          <FieldTip text={t('settings.upsell.capTip')} />
                        </span>
                        <input
                          type="number"
                          min={1}
                          className={sx.control}
                          value={rules.dailyCap ?? ''}
                          placeholder={t('settings.upsell.unlimited')}
                          onChange={(e) =>
                            patch({
                              dailyCap: e.target.value.trim()
                                ? Number(e.target.value)
                                : null,
                            })
                          }
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 flex items-center gap-1.5 text-body-md">
                          {t('settings.upsell.monthlyCap')}
                          <FieldTip text={t('settings.upsell.capTip')} />
                        </span>
                        <input
                          type="number"
                          min={1}
                          className={sx.control}
                          value={rules.monthlyCap ?? ''}
                          placeholder={t('settings.upsell.unlimited')}
                          onChange={(e) =>
                            patch({
                              monthlyCap: e.target.value.trim()
                                ? Number(e.target.value)
                                : null,
                            })
                          }
                        />
                      </label>
                    </div>

                    <div>
                      <div className="mb-2 flex items-center gap-1.5 text-body-md">
                        {t('settings.upsell.earningRoles')}
                        <FieldTip text={t('settings.upsell.earningRolesTip')} />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {ROLE_OPTIONS.map((role) => {
                          const on = rules.earningRoles.includes(role)
                          const roleKey =
                            role === 'AGENT'
                              ? 'settings.upsell.role.AGENT'
                              : role === 'TENANT_ADMIN'
                                ? 'settings.upsell.role.TENANT_ADMIN'
                                : 'settings.upsell.role.OWNER'
                          return (
                            <button
                              key={role}
                              type="button"
                              onClick={() => toggleRole(role)}
                              className={cn(
                                'rounded-full border px-3 py-1 text-body-sm transition-colors',
                                on
                                  ? 'border-[color-mix(in_srgb,var(--brand-orange)_45%,#e5e5e5)] bg-[color-mix(in_srgb,var(--brand-orange)_12%,white)] text-neutral-900 dark:border-[color-mix(in_srgb,var(--brand-orange)_50%,transparent)] dark:bg-[color-mix(in_srgb,var(--brand-orange)_20%,transparent)] dark:text-white'
                                  : 'border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300',
                              )}
                            >
                              {t(roleKey)}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 rounded-lg border border-neutral-200 px-3 py-2.5 dark:border-neutral-700">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-body-md">
                          {t('settings.upsell.managerAdjust')}
                          <FieldTip text={t('settings.upsell.managerAdjustTip')} />
                        </div>
                      </div>
                      <Switch
                        checked={rules.allowManagerAdjust}
                        onCheckedChange={(v) => patch({ allowManagerAdjust: v })}
                        aria-label={t('settings.upsell.managerAdjust')}
                      />
                    </div>

                    {rules.validFrom ? (
                      <p className="text-body-xs text-neutral-500">
                        {t('settings.upsell.versionSince', {
                          date: formatAppDateTime(rules.validFrom),
                        })}
                      </p>
                    ) : null}
                  </div>
                </CollapsibleContent>
              </section>
            </Collapsible>
          </>
        )}
      </div>
    </TooltipProvider>
  )
}
