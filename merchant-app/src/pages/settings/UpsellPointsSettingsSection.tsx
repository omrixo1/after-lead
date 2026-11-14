import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, HelpCircle, Plus, X } from 'lucide-react'

import { Button, SkeletonForm } from '@afterlead/ui'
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
import { useI18n, type MessageKey } from '@/lib/i18n'
import { isDefaultVariantTitle } from '@/lib/variant-display'
import { searchVariants, type VariantSearchHit } from '@/lib/inventory-api'
import {
  fetchAllUpsellOffers,
  fetchUpsellRules,
  publishUpsellRules,
  upsertUpsellOffer,
  type UpsellEarningRole,
  type UpsellOffer,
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

type BonusMeta = { title: string; imageUrl: string | null }

type OfferRowDraft = {
  key: string
  sourceProductId: string
  sourceTitle: string
  sourceImage: string | null
  addons: Array<{
    variantId: string
    title: string
    imageUrl: string | null
    label: string | null
    existingId?: string
    kind: 'COMPLEMENT' | 'BUNDLE_UPGRADE' | 'BIGGER_PACK' | 'FBT'
    replaceLine: boolean
  }>
}

const OFFER_KINDS: Array<'COMPLEMENT' | 'BUNDLE_UPGRADE' | 'BIGGER_PACK' | 'FBT'> = [
  'COMPLEMENT',
  'BUNDLE_UPGRADE',
  'BIGGER_PACK',
  'FBT',
]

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

function rulesEqual(a: UpsellRules, b: UpsellRules): boolean {
  return JSON.stringify(serializeRules(a)) === JSON.stringify(serializeRules(b))
}

function serializeRules(r: UpsellRules) {
  return {
    enabled: r.enabled,
    pointsPerTndAdded: r.pointsPerTndAdded,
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

function offersToDraft(offers: UpsellOffer[]): OfferRowDraft[] {
  const map = new Map<string, OfferRowDraft>()
  for (const o of offers.filter((x) => x.active !== false)) {
    let row = map.get(o.sourceProductId)
    if (!row) {
      row = {
        key: o.sourceProductId,
        sourceProductId: o.sourceProductId,
        sourceTitle: o.sourceProductTitle || o.sourceProductId.slice(0, 8),
        sourceImage: null,
        addons: [],
      }
      map.set(o.sourceProductId, row)
    }
    const kind = (OFFER_KINDS.includes(o.kind as (typeof OFFER_KINDS)[number])
      ? o.kind
      : 'COMPLEMENT') as (typeof OFFER_KINDS)[number]
    row.addons.push({
      variantId: o.offerVariantId,
      title: o.label || o.variant?.title || o.offerVariantId.slice(0, 8),
      imageUrl: o.variant?.imageUrl ?? null,
      label: o.label,
      existingId: o.id,
      kind,
      replaceLine: o.replaceLine ?? kind === 'BUNDLE_UPGRADE',
    })
  }
  return [...map.values()]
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
        ['mx-1', 'inline-flex', 'h-8', 'rounded-md', 'border', 'border-neutral-300', 'bg-white', 'px-2', 'text-center', 'text-[13px]', 'font-semibold', 'text-neutral-900', 'outline-none'],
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
  const [hits, setHits] = useState<VariantSearchHit[]>([])

  useEffect(() => {
    if (!token || q.trim().length < 2 || picked) {
      setHits([])
      return
    }
    const id = window.setTimeout(() => {
      void searchVariants(token, q.trim())
        .then((res) => setHits(res.slice(0, 8)))
        .catch(() => setHits([]))
    }, 220)
    return () => window.clearTimeout(id)
  }, [token, q, picked])

  if (picked) {
    return (
      <div className="flex min-w-0 items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-950">
        <ProductThumb imageUrl={picked.imageUrl} />
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{picked.title}</span>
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
        className={sx.control}
        disabled={disabled}
        placeholder={placeholder}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {hits.length ? (
        <ul className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-neutral-200 bg-surface-2 shadow-lg dark:border-neutral-700">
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
                    setHits([])
                  }}
                >
                  <ProductThumb imageUrl={h.imageUrl ?? h.product.imageUrl} />
                  <span className="min-w-0 flex-1 truncate text-[13px]">{title}</span>
                </button>
              </li>
            )
          })}
        </ul>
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

export function UpsellPointsSettingsSection({ canManage }: { canManage: boolean }) {
  const { token } = useAuth()
  const { t, locale } = useI18n()
  const dateLocale = locale === 'ar' ? 'ar-TN' : locale === 'en' ? 'en-GB' : 'fr-TN'

  const [baseline, setBaseline] = useState<UpsellRules | null>(null)
  const [rules, setRules] = useState<UpsellRules | null>(null)
  const [offersBaseline, setOffersBaseline] = useState<UpsellOffer[]>([])
  const [offerRows, setOfferRows] = useState<OfferRowDraft[]>([])
  const [bonusOpen, setBonusOpen] = useState(false)
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [tndStepDraft, setTndStepDraft] = useState<number | ''>(10)
  const [bonusMeta, setBonusMeta] = useState<Record<string, BonusMeta>>({})

  useEffect(() => {
    if (!token || !canManage) return
    Promise.all([fetchUpsellRules(token), fetchAllUpsellOffers(token)])
      .then(([r, o]) => {
        setRules(r.active)
        setBaseline(r.active)
        setTndStepDraft(tndForOnePoint(r.active.pointsPerTndAdded))
        setOffersBaseline(o)
        setOfferRows(offersToDraft(o))
        const hasFixed =
          r.active.fixedPointsCrossSell > 0 ||
          r.active.fixedPointsUpgrade > 0 ||
          r.active.fixedPointsQuantityUpsell > 0
        setBonusOpen(hasFixed)
      })
      .catch((e: Error) => setErr(e.message))
  }, [token, canManage])

  const dirtyRules = Boolean(rules && baseline && !rulesEqual(rules, baseline))
  const dirtyOffers = useMemo(() => {
    const a = JSON.stringify(
      offersToDraft(offersBaseline).map((r) => ({
        id: r.sourceProductId,
        addons: r.addons.map((x) => x.variantId).sort(),
      })),
    )
    const b = JSON.stringify(
      offerRows.map((r) => ({
        id: r.sourceProductId,
        addons: r.addons.map((x) => x.variantId).sort(),
      })),
    )
    return a !== b
  }, [offerRows, offersBaseline])
  const dirty = dirtyRules || dirtyOffers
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
    if (rules.pointsPerTndAdded !== baseline.pointsPerTndAdded) {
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
      rules.fixedPointsQuantityUpsell !== baseline.fixedPointsQuantityUpsell
    ) {
      parts.push(t('settings.upsell.summary.bonus'))
    }
    if (
      JSON.stringify(rules.productBonuses) !== JSON.stringify(baseline.productBonuses)
    ) {
      parts.push(t('settings.upsell.summary.productBonus'))
    }
    if (dirtyOffers) parts.push(t('settings.upsell.summary.offers'))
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
  }, [dirty, dirtyOffers, rules, baseline, t])

  const example = useMemo(() => {
    if (!rules) return null
    const step =
      typeof tndStepDraft === 'number' && tndStepDraft > 0
        ? tndStepDraft
        : tndForOnePoint(rules.pointsPerTndAdded)
    const added = 49
    const pts = Math.max(0, Math.floor(added / step))
    const pay = Math.round(pts * rules.tndPerPoint * 1000) / 1000
    return { added, pts, pay, step }
  }, [rules, tndStepDraft])

  if (!canManage) return null

  function patch(p: Partial<UpsellRules>) {
    if (!rules) return
    setRules({ ...rules, ...p })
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
    setOfferRows(offersToDraft(offersBaseline))
    setErr(null)
  }

  async function save() {
    if (!token || !rules) return
    setBusy(true)
    setErr(null)
    try {
      let nextRules = rules
      if (dirtyRules) {
        nextRules = await publishUpsellRules(token, {
          enabled: rules.enabled,
          pointsPerTndAdded: rules.pointsPerTndAdded,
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
        setRules(nextRules)
        setBaseline(nextRules)
        setTndStepDraft(tndForOnePoint(nextRules.pointsPerTndAdded))
      }

      if (dirtyOffers) {
        const desired = new Set<string>()
        for (const row of offerRows) {
          for (const a of row.addons) {
            desired.add(`${row.sourceProductId}::${a.variantId}`)
            await upsertUpsellOffer(token, {
              sourceProductId: row.sourceProductId,
              offerVariantId: a.variantId,
              label: a.label,
              active: true,
              kind: a.kind,
              replaceLine: a.replaceLine || a.kind === 'BUNDLE_UPGRADE',
            })
          }
        }
        for (const o of offersBaseline) {
          const key = `${o.sourceProductId}::${o.offerVariantId}`
          if (!desired.has(key) && o.active !== false) {
            await upsertUpsellOffer(token, {
              sourceProductId: o.sourceProductId,
              offerVariantId: o.offerVariantId,
              label: o.label,
              active: false,
            })
          }
        }
        const refreshed = await fetchAllUpsellOffers(token)
        setOffersBaseline(refreshed)
        setOfferRows(offersToDraft(refreshed))
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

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
            {/* 1. Top enable card */}
            <section className={sx.card}>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[16px] font-semibold text-neutral-900 dark:text-neutral-50">
                      {t('settings.upsell.enableTitle')}
                    </h2>
                    <FieldTip text={t('settings.upsell.enableTip')} />
                  </div>
                  <p className="text-[13px] leading-5 text-neutral-600 dark:text-neutral-300">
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

            {/* 2. Base rule */}
            <SettingsSection
              title={t('settings.upsell.baseTitle')}
              description={t('settings.upsell.baseDesc')}
            >
              <div className="space-y-4 text-[14px] leading-7 text-neutral-800 dark:text-neutral-100">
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
                  <div className="rounded-lg border border-amber-200/80 bg-amber-50/80 px-3.5 py-2.5 text-[13px] leading-5 text-amber-950 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-100">
                    {t('settings.upsell.example', {
                      added: fmtNum(example.added, dateLocale),
                      points: fmtNum(example.pts, dateLocale),
                      pay: fmtNum(example.pay, dateLocale),
                      event:
                        rules.validateOn === 'COD_COLLECTED'
                          ? t('settings.upsell.validate.cod').toLowerCase()
                          : t('settings.upsell.validate.delivered').toLowerCase(),
                    })}
                  </div>
                ) : null}
              </div>
            </SettingsSection>

            {/* 3. Bonus (optional) */}
            <Collapsible open={bonusOpen} onOpenChange={setBonusOpen}>
              <section className={sx.card}>
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 text-start"
                  >
                    <div>
                      <h2 className={sx.sectionTitle}>{t('settings.upsell.bonusTitle')}</h2>
                      <p className={sx.sectionDesc}>{t('settings.upsell.bonusDesc')}</p>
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
                  <div className="mt-4 space-y-3 border-t border-neutral-200 pt-4 dark:border-neutral-700">
                    <p className="flex flex-wrap items-center gap-2 text-[13px] text-neutral-700 dark:text-neutral-200">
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
                        <span className="text-[10px] text-neutral-500">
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
                        <span className="text-[10px] text-neutral-500">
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
                        <span className="text-[10px] text-neutral-500">
                          {t('settings.upsell.bonus.qty')}
                        </span>
                      </label>
                      <span>{t('settings.upsell.bonus.suffix')}</span>
                      <FieldTip text={t('settings.upsell.bonus.tip')} />
                    </p>
                  </div>
                </CollapsibleContent>
              </section>
            </Collapsible>

            {/* 4. Product bonuses */}
            <SettingsSection
              title={t('settings.upsell.productBonusTitle')}
              description={t('settings.upsell.productBonusDesc')}
            >
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-start text-[13px]">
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
            </SettingsSection>

            {/* 6. Offers */}
            <SettingsSection
              title={t('settings.upsell.offersTitle')}
              description={t('settings.upsell.offersDesc')}
            >
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-start text-[13px]">
                  <thead>
                    <tr className="border-b border-neutral-200 text-neutral-500 dark:border-neutral-700">
                      <th className="pb-2 pe-2 font-medium">
                        {t('settings.upsell.col.product')}
                      </th>
                      <th className="pb-2 pe-2 font-medium">
                        {t('settings.upsell.col.complements')}
                      </th>
                      <th className="w-10 pb-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {offerRows.map((row, i) => (
                      <tr
                        key={row.key}
                        className="border-b border-neutral-100 dark:border-neutral-800"
                      >
                        <td className="py-2 pe-2 align-top">
                          {token ? (
                            <ProductSearchPicker
                              token={token}
                              placeholder={t('settings.upsell.searchProduct')}
                              picked={
                                row.sourceProductId
                                  ? {
                                      title: row.sourceTitle,
                                      imageUrl: row.sourceImage,
                                    }
                                  : null
                              }
                              onClear={() => {
                                setOfferRows((rows) =>
                                  rows.map((r, j) =>
                                    j === i
                                      ? {
                                          ...r,
                                          sourceProductId: '',
                                          sourceTitle: '',
                                          sourceImage: null,
                                        }
                                      : r,
                                  ),
                                )
                              }}
                              onPick={(h) => {
                                setOfferRows((rows) =>
                                  rows.map((r, j) =>
                                    j === i
                                      ? {
                                          ...r,
                                          sourceProductId: h.product.id,
                                          sourceTitle: h.product.title,
                                          sourceImage:
                                            h.imageUrl ?? h.product.imageUrl,
                                        }
                                      : r,
                                  ),
                                )
                              }}
                            />
                          ) : null}
                        </td>
                        <td className="py-2 pe-2 align-top">
                          <div className="flex flex-wrap gap-1.5">
                            {row.addons.map((a) => (
                              <span
                                key={a.variantId}
                                className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-neutral-200 bg-white py-0.5 pe-1.5 ps-0.5 dark:border-neutral-700 dark:bg-neutral-950"
                              >
                                <ProductThumb imageUrl={a.imageUrl} />
                                <span className="max-w-[9rem] truncate text-[12px]">
                                  {a.title}
                                </span>
                                <select
                                  className="max-w-[8.5rem] rounded-md border border-neutral-200 bg-transparent px-1 py-0.5 text-[11px] dark:border-neutral-700"
                                  value={a.kind}
                                  onChange={(e) => {
                                    const kind = e.target.value as (typeof OFFER_KINDS)[number]
                                    setOfferRows((rows) =>
                                      rows.map((r, j) =>
                                        j === i
                                          ? {
                                              ...r,
                                              addons: r.addons.map((x) =>
                                                x.variantId === a.variantId
                                                  ? {
                                                      ...x,
                                                      kind,
                                                      replaceLine: kind === 'BUNDLE_UPGRADE',
                                                    }
                                                  : x,
                                              ),
                                            }
                                          : r,
                                      ),
                                    )
                                  }}
                                  aria-label={t('settings.upsell.offerKind')}
                                >
                                  {OFFER_KINDS.map((k) => (
                                    <option key={k} value={k}>
                                      {t(`settings.upsell.kind.${k}` as MessageKey)}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  className="rounded-full p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-white/10"
                                  onClick={() =>
                                    setOfferRows((rows) =>
                                      rows.map((r, j) =>
                                        j === i
                                          ? {
                                              ...r,
                                              addons: r.addons.filter(
                                                (x) => x.variantId !== a.variantId,
                                              ),
                                            }
                                          : r,
                                      ),
                                    )
                                  }
                                >
                                  <X className="size-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                          {token && row.sourceProductId ? (
                            <div className="mt-2 max-w-xs">
                              <ProductSearchPicker
                                token={token}
                                placeholder={t('settings.upsell.searchComplement')}
                                onPick={(h) => {
                                  setOfferRows((rows) =>
                                    rows.map((r, j) => {
                                      if (j !== i) return r
                                      if (r.addons.some((x) => x.variantId === h.id))
                                        return r
                                      return {
                                        ...r,
                                        addons: [
                                          ...r.addons,
                                          {
                                            variantId: h.id,
                                            title:
                                              h.product.title +
                                              (!isDefaultVariantTitle(h.title)
                                                ? ` — ${h.title}`
                                                : ''),
                                            imageUrl: h.imageUrl ?? h.product.imageUrl,
                                            label: null,
                                            kind: h.isBundle ? 'BUNDLE_UPGRADE' : 'COMPLEMENT',
                                            replaceLine: Boolean(h.isBundle),
                                          },
                                        ],
                                      }
                                    }),
                                  )
                                }}
                              />
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2 align-top">
                          <button
                            type="button"
                            className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-white/10"
                            onClick={() =>
                              setOfferRows((rows) => rows.filter((_, j) => j !== i))
                            }
                            aria-label={t('common.remove')}
                          >
                            <X className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={() =>
                  setOfferRows((rows) => [
                    ...rows,
                    {
                      key: `new-${Date.now()}`,
                      sourceProductId: '',
                      sourceTitle: '',
                      sourceImage: null,
                      addons: [],
                    },
                  ])
                }
              >
                <Plus className="size-3.5" />
                {t('settings.upsell.addProduct')}
              </Button>
            </SettingsSection>

            {/* 5. Advanced */}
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
                        <span className="mb-1 flex items-center gap-1.5 text-[13px] font-medium">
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
                        <span className="mb-1 flex items-center gap-1.5 text-[13px] font-medium">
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
                      <div className="mb-2 flex items-center gap-1.5 text-[13px] font-medium">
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
                                'rounded-full border px-3 py-1 text-[12px] font-medium transition-colors',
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
                        <div className="flex items-center gap-1.5 text-[13px] font-medium">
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
                      <p className="text-[11px] text-neutral-500">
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
