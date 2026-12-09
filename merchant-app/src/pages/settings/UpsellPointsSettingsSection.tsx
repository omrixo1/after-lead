import { useEffect, useMemo, useState } from 'react'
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

function mergeLevels(
  offerUnits: number[],
  saved: QuantityLevelPoint[],
): QuantityLevelPoint[] {
  const byUnits = new Map(saved.map((r) => [r.units, r.points]))
  const units = new Set<number>([1, ...offerUnits, ...saved.map((r) => r.units)])
  return [...units]
    .filter((u) => u >= 1)
    .sort((a, b) => a - b)
    .map((units) => {
      const savedPts = byUnits.get(units)
      if (savedPts != null) return { units, points: savedPts }
      const fallback = DEFAULT_LEVEL_POINTS[units]
      return { units, points: fallback != null ? fallback : 0 }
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
    quantityProductOverrides: [...(r.quantityProductOverrides ?? [])]
      .map((o) => ({
        productId: o.productId,
        levels: [...(o.levels ?? [])]
          .map((l) => ({ units: l.units, points: l.points }))
          .sort((a, b) => a.units - b.units),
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
  return {
    ...active,
    method: active.method === 'QUANTITY' ? 'QUANTITY' : 'AMOUNT',
    quantityLevelPoints: mergeLevels(
      offerUnits,
      active.quantityLevelPoints ?? [],
    ),
    quantityProductOverrides: (active.quantityProductOverrides ?? []).map((o) => ({
      ...o,
      levels: mergeLevels(offerUnits, o.levels ?? []),
    })),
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

function LevelPointsTable({
  levels,
  onChange,
  disabled,
}: {
  levels: QuantityLevelPoint[]
  onChange: (next: QuantityLevelPoint[]) => void
  disabled?: boolean
}) {
  const { t } = useI18n()
  return (
    <div className="overflow-x-auto">
      <table className="w-auto min-w-[200px] table-fixed text-start text-body-md">
        <colgroup>
          <col className="w-16" />
          <col className="w-24" />
        </colgroup>
        <thead>
          <tr className="border-b border-neutral-200 text-neutral-500 dark:border-neutral-700">
            <th className="pb-2 pe-3 text-start font-medium">{t('settings.upsell.col.level')}</th>
            <th className="pb-2 text-start font-medium">{t('settings.upsell.col.levelPoints')}</th>
          </tr>
        </thead>
        <tbody>
          {levels.map((row, i) => (
            <tr key={row.units} className="border-b border-neutral-100 dark:border-neutral-800">
              <td className="py-2 pe-3 tabular-nums">×{row.units}</td>
              <td className="py-2">
                <InlineNum
                  value={row.points}
                  width="w-20"
                  min={0}
                  disabled={disabled}
                  onChange={(n) => {
                    const next = [...levels]
                    next[i] = { ...row, points: typeof n === 'number' ? n : 0 }
                    onChange(next)
                  }}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
    const event =
      rules.validateOn === 'COD_COLLECTED'
        ? t('settings.upsell.validate.cod').toLowerCase()
        : t('settings.upsell.validate.delivered').toLowerCase()
    if (rules.method === 'QUANTITY') {
      const levels = rules.quantityLevelPoints ?? []
      const from = levels.find((l) => l.units === 1)?.points ?? 0
      const toRow = levels.find((l) => l.units === 3) ?? levels[levels.length - 1]
      const toUnits = toRow?.units ?? 3
      const toPts = toRow?.points ?? 10
      const pts = Math.max(0, toPts - from)
      const pay = Math.round(pts * rules.tndPerPoint * 1000) / 1000
      return { kind: 'QUANTITY' as const, fromUnits: 1, toUnits, pts, pay, event }
    }
    const step =
      typeof tndStepDraft === 'number' && tndStepDraft > 0
        ? tndStepDraft
        : tndForOnePoint(rules.pointsPerTndAdded)
    const added = 49
    const pts = Math.max(0, Math.floor(added / step))
    const pay = Math.round(pts * rules.tndPerPoint * 1000) / 1000
    return { kind: 'AMOUNT' as const, added, pts, pay, step, event }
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
        quantityProductOverrides: rules.quantityProductOverrides.map((o) => ({
          productId: o.productId,
          levels: o.levels,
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
                    <LevelPointsTable
                      levels={rules.quantityLevelPoints}
                      onChange={(quantityLevelPoints) => patch({ quantityLevelPoints })}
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
                                          ),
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
                              <LevelPointsTable
                                levels={ov.levels}
                                onChange={(levels) => {
                                  const next = [...rules.quantityProductOverrides]
                                  next[i] = { ...ov, levels }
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
                            levels: mergeLevels(offerUnits, rules.quantityLevelPoints),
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

                <p className="flex flex-wrap items-center gap-x-1">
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
                    {example.kind === 'QUANTITY'
                      ? t('settings.upsell.example.quantity', {
                          from: `×${example.fromUnits}`,
                          to: `×${example.toUnits}`,
                          points: fmtNum(example.pts, dateLocale),
                          pay: fmtNum(example.pay, dateLocale),
                          event: example.event,
                        })
                      : t('settings.upsell.example.amount', {
                          added: fmtNum(example.added, dateLocale),
                          points: fmtNum(example.pts, dateLocale),
                          pay: fmtNum(example.pay, dateLocale),
                          event: example.event,
                        })}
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
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[420px] text-start text-body-md">
                          <thead>
                            <tr className="border-b border-neutral-200 text-neutral-500 dark:border-neutral-700">
                              <th className="pb-2 pe-2 font-medium">
                                {t('settings.upsell.col.product')}
                              </th>
                              <th className="pb-2 pe-2 font-medium">
                                {t('settings.upsell.col.bonusPoints')}
                              </th>
                              <th className="w-10 pb-2" />
                            </tr>
                          </thead>
                          <tbody>
                            {(rules.productBonuses ?? []).map((b, i) => {
                              const metaKey = b.productId || b.sku || `row-${i}`
                              const meta = bonusMeta[metaKey]
                              const pickedTitle =
                                meta?.title ||
                                b.sku ||
                                (b.productId ? b.productId.slice(0, 8) : null)
                              return (
                                <tr
                                  key={i}
                                  className="border-b border-neutral-100 dark:border-neutral-800"
                                >
                                  <td className="py-2 pe-2 align-middle">
                                    {token ? (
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
                                          const next = [...rules.productBonuses]
                                          next[i] = { points: next[i].points }
                                          patch({ productBonuses: next })
                                        }}
                                        onPick={(h) => {
                                          const next = [...rules.productBonuses]
                                          next[i] = {
                                            productId: h.product.id,
                                            points: next[i]?.points ?? 0,
                                          }
                                          patch({ productBonuses: next })
                                          setBonusMeta((m) => ({
                                            ...m,
                                            [h.product.id]: {
                                              title: h.product.title,
                                              imageUrl: h.imageUrl ?? h.product.imageUrl,
                                            },
                                          }))
                                        }}
                                      />
                                    ) : null}
                                  </td>
                                  <td className="py-2 pe-2 align-middle">
                                    <InlineNum
                                      value={b.points}
                                      width="w-20"
                                      min={0}
                                      onChange={(n) => {
                                        const next = [...rules.productBonuses]
                                        next[i] = {
                                          ...next[i],
                                          points: typeof n === 'number' ? n : 0,
                                        }
                                        patch({ productBonuses: next })
                                      }}
                                    />
                                  </td>
                                  <td className="py-2 align-middle">
                                    <button
                                      type="button"
                                      className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-white/10"
                                      onClick={() =>
                                        patch({
                                          productBonuses: rules.productBonuses.filter(
                                            (_, j) => j !== i,
                                          ),
                                        })
                                      }
                                      aria-label={t('common.remove')}
                                    >
                                      <X className="size-4" />
                                    </button>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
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
