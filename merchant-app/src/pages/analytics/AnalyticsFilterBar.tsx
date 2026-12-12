import { HelpCircle, Users } from 'lucide-react'
import { RefreshIcon, FilterSelect, FilterSelectItem } from '@afterlead/ui'

import { Button, IconButton } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { AnalyticsDateBase, AnalyticsFilters } from '@/lib/analytics-api'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'

type FiltersData = {
  members?: Array<{ id: string; name: string }>
  shops?: Array<{ id: string; name: string; provider: string }>
  channels?: string[]
  products?: Array<{ id: string; name: string }>
}

/** Chip-style filter controls (one row under Analytique tabs — never a second boutique select). */
const CHIP =
  'h-7 shrink-0 rounded-full border border-surface-border bg-surface-2 px-2.5 text-body-sm text-content shadow-none'

export function AnalyticsFilterBar({
  filters,
  onChange,
  filtersData,
  restricted,
  loading,
  onRefresh,
  updatedLabel,
  showConfirmationsExtras = false,
  showProductFilter = false,
  /** Boutique lives in the workspace header — never a second shop select. */
  hideShop = true,
}: {
  filters: AnalyticsFilters
  onChange: (next: AnalyticsFilters) => void
  filtersData?: FiltersData | null
  restricted?: boolean
  loading?: boolean
  onRefresh?: () => void
  updatedLabel?: string
  /** Produit + switch doublons (rapport Confirmations). */
  showConfirmationsExtras?: boolean
  /** Produit chip only (rapport Produits). */
  showProductFilter?: boolean
  /** @deprecated Period lives in AnalyticsPageHeader — ignored. */
  hidePeriod?: boolean
  hideShop?: boolean
}) {
  const { t } = useI18n()
  const members = filtersData?.members ?? []
  const shops = filtersData?.shops ?? []
  const channels = filtersData?.channels ?? []
  const products = filtersData?.products ?? []
  const selectedMembers = members.filter((m) => filters.memberIds.includes(m.id))

  return (
    <div className="z-10 py-1.5">
      <div className="flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto">
        <div
          className="inline-flex shrink-0 items-center rounded-full border border-surface-border bg-surface-secondary p-0.5"
          role="group"
          aria-label={t('home.dateBase')}
        >
          {(
            [
              { id: 'created' as AnalyticsDateBase, label: t('home.dateBase.createdShort') },
              { id: 'action' as AnalyticsDateBase, label: t('home.dateBase.actionShort') },
            ] as const
          ).map((opt) => (
            <Button
              key={opt.id}
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => onChange({ ...filters, dateBase: opt.id })}
              className={cn(
                'h-6 rounded-full px-2.5 text-body-sm shadow-none',
                filters.dateBase === opt.id
                  ? 'bg-card text-content shadow-card'
                  : 'text-content-secondary hover:bg-transparent hover:text-content',
              )}
            >
              {opt.label}
            </Button>
          ))}
          <span
            className="ms-0.5 inline-flex size-6 items-center justify-center text-content-secondary"
            title={t('home.dateBase.tooltip')}
          >
            <HelpCircle className="size-3.5" aria-hidden />
          </span>
        </div>

        {!restricted ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="secondary" className={cn(CHIP, 'gap-1.5')}>
                <Users className="size-3.5" aria-hidden />
                <span className="max-w-[7rem] truncate">
                  {filters.memberIds.length === 0
                    ? t('home.members')
                    : t('home.members.selected', { count: filters.memberIds.length })}
                </span>
                {selectedMembers.length ? (
                  <span className="text-body-xs text-content-secondary">{selectedMembers[0]?.name}</span>
                ) : null}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-64 overflow-auto">
              {members.map((m) => (
                <DropdownMenuCheckboxItem
                  key={m.id}
                  checked={filters.memberIds.includes(m.id)}
                  onCheckedChange={(checked) =>
                    onChange({
                      ...filters,
                      memberIds: checked
                        ? [...filters.memberIds, m.id]
                        : filters.memberIds.filter((id) => id !== m.id),
                    })
                  }
                  onSelect={(e) => e.preventDefault()}
                >
                  {m.name}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}

        {!hideShop ? (
          <FilterSelect
            className={CHIP}
            value={filters.connectionId ?? ''}
            onValueChange={(next) => onChange({ ...filters, connectionId: next || null })}
            aria-label={t('home.shop')}
          >
            <FilterSelectItem value="">{t('home.shop.all')}</FilterSelectItem>
            {shops.map((s) => (
              <FilterSelectItem key={s.id} value={s.id}>
                {s.name}
              </FilterSelectItem>
            ))}
          </FilterSelect>
        ) : null}

        <FilterSelect
          className={CHIP}
          value={filters.provider ?? ''}
          onValueChange={(next) => onChange({ ...filters, provider: next || null })}
          aria-label={t('home.channel')}
        >
          <FilterSelectItem value="">{t('home.channel.all')}</FilterSelectItem>
          {channels.map((c) => (
            <FilterSelectItem key={c} value={c}>
              {c}
            </FilterSelectItem>
          ))}
        </FilterSelect>

        {showProductFilter || showConfirmationsExtras ? (
          <FilterSelect
            className={CHIP}
            value={filters.productId ?? ''}
            onValueChange={(next) => onChange({ ...filters, productId: next || null })}
            aria-label={t('analytics.conf.filter.product')}
          >
            <FilterSelectItem value="">{t('analytics.conf.filter.productAll')}</FilterSelectItem>
            {products.map((p) => (
              <FilterSelectItem key={p.id} value={p.id}>
                {p.name}
              </FilterSelectItem>
            ))}
          </FilterSelect>
        ) : null}

        {showConfirmationsExtras ? (
          <label
            className={cn(
              CHIP,
              'inline-flex cursor-pointer items-center gap-2 text-content',
            )}
          >
            <input
              type="checkbox"
              className="size-3.5 accent-[var(--primary,#fc5a31)]"
              checked={Boolean(filters.excludeDupFake)}
              onChange={(e) => onChange({ ...filters, excludeDupFake: e.target.checked })}
            />
            {t('analytics.conf.filter.excludeDupFake')}
          </label>
        ) : null}

        {onRefresh ? (
          <IconButton
            type="button"
            variant="secondary"
            size="icon-sm"
            icon={<RefreshIcon spinning={loading} />}
            label={t('home.refresh')}
            onClick={loading ? undefined : onRefresh}
            className="size-7 shrink-0 rounded-full"
          />
        ) : null}

        {updatedLabel ? (
          <p className="ms-auto shrink-0 whitespace-nowrap text-label-sm tabular-nums text-content-secondary">
            {updatedLabel}
          </p>
        ) : null}
      </div>
    </div>
  )
}
