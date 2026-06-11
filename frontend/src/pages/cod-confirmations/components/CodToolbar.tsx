import {
  ChevronDown,
  Columns2,
  ListFilter,
  RotateCcw,
  Wallet,
} from 'lucide-react'

import { CodPeriodRangePicker } from '@/components/cod-period-range-picker'
import {
  ErpPageToolbar,
  ErpPageToolbarActionsEnd,
  ErpPageToolbarExport,
  ErpPageToolbarRefresh,
} from '@/components/erp/ErpPageToolbar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { COD_COLUMN_META, type CodColumnId } from '@/lib/cod-table-column-layout'
import {
  TOOLBAR_COLUMN_CHECKBOX_ITEM_CLASS,
  TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS,
  TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS,
  TOOLBAR_FILTER_PILL_ICON_CLASS,
  toolbarFilterPillClass,
} from '@/lib/toolbar-dropdown-ui'
import {
  COD_STATUS_FILTER_VALUES,
  COD_TOOLBAR_LABEL,
  type CodPaymentFilter,
  type CodStatusFilter,
  type FinancialFilter,
  codPaymentFilterLabel,
  codStatusFilterOptionLabel,
  codStatusFilterTriggerLabel,
  financialFilterLabel,
} from '@/pages/cod-confirmations/lib/cod-labels'
import { cn } from '@/lib/utils'

export type CodToolbarProps = {
  selectedShopDomain: string | null
  searchQuery: string
  onSearchQueryChange: (value: string) => void
  periodFrom: string
  periodTo: string
  onPeriodApply: (from: string, to: string) => void
  codStatusFilter: CodStatusFilter
  onCodStatusFilterChange: (value: CodStatusFilter) => void
  codPaymentFilter: CodPaymentFilter
  onCodPaymentFilterChange: (value: CodPaymentFilter) => void
  financialFilter: FinancialFilter
  onFinancialFilterChange: (value: FinancialFilter) => void
  columnOrder: CodColumnId[]
  visibleColumnOrder: CodColumnId[]
  onColumnHiddenChange: (colId: CodColumnId, hidden: boolean) => void
  isCustomLayout: boolean
  onResetLayout: () => void
  isFetching: boolean
  onRefresh: () => void
  exportDisabled: boolean
  onExportCsv: () => void
  onExportXlsx: () => void
  onExportPdf: () => void
  onPrint: () => void
}

export function CodToolbar({
  selectedShopDomain,
  searchQuery,
  onSearchQueryChange,
  periodFrom,
  periodTo,
  onPeriodApply,
  codStatusFilter,
  onCodStatusFilterChange,
  codPaymentFilter,
  onCodPaymentFilterChange,
  financialFilter,
  onFinancialFilterChange,
  columnOrder,
  visibleColumnOrder,
  onColumnHiddenChange,
  isCustomLayout,
  onResetLayout,
  isFetching,
  onRefresh,
  exportDisabled,
  onExportCsv,
  onExportXlsx,
  onExportPdf,
  onPrint,
}: CodToolbarProps) {
  return (
    <ErpPageToolbar
      ariaLabel={COD_TOOLBAR_LABEL}
      visible={Boolean(selectedShopDomain)}
      search={{
        value: searchQuery,
        onChange: onSearchQueryChange,
        placeholder: 'Rechercher nº commande, client, téléphone, produit…',
        ariaLabel: 'Filtrer les commandes',
      }}
      periodFilter={
        <CodPeriodRangePicker
          periodFrom={periodFrom}
          periodTo={periodTo}
          onApply={onPeriodApply}
        />
      }
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={toolbarFilterPillClass(codStatusFilter !== 'all')}
            aria-label="Filtrer par statut de confirmation"
          >
            <ListFilter className={TOOLBAR_FILTER_PILL_ICON_CLASS} aria-hidden />
            <span className="max-w-[min(132px,calc(100vw-12rem))] truncate">
              {codStatusFilterTriggerLabel(codStatusFilter)}
            </span>
            <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className={cn('w-[min(calc(100vw-2rem),260px)]', TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS)}
        >
          <DropdownMenuRadioGroup
            value={codStatusFilter}
            onValueChange={(v) => onCodStatusFilterChange(v as CodStatusFilter)}
          >
            {COD_STATUS_FILTER_VALUES.map((value) => (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                className={cn(TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS, 'mb-0.5 text-sm last:mb-0')}
              >
                {codStatusFilterOptionLabel(value)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={toolbarFilterPillClass(codPaymentFilter !== 'all')}
            aria-label="Filtrer par type de paiement COD/prépayé"
          >
            <Wallet className={TOOLBAR_FILTER_PILL_ICON_CLASS} aria-hidden />
            <span className="max-w-[min(132px,calc(100vw-12rem))] truncate">
              {codPaymentFilterLabel(codPaymentFilter)}
            </span>
            <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className={cn(
            'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[220px]',
            TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS,
          )}
        >
          <DropdownMenuRadioGroup
            value={codPaymentFilter}
            onValueChange={(v) => onCodPaymentFilterChange(v as CodPaymentFilter)}
          >
            {(
              [
                ['all', 'Tous'],
                ['cod', 'COD'],
                ['prepaid', 'Prépayé'],
              ] as const
            ).map(([value, label]) => (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                className={cn(TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS, 'mb-0.5 text-sm last:mb-0')}
              >
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={toolbarFilterPillClass(financialFilter !== 'all')}
            aria-label="Filtrer par statut de paiement Shopify"
          >
            <Wallet className={TOOLBAR_FILTER_PILL_ICON_CLASS} aria-hidden />
            <span className="max-w-[min(152px,calc(100vw-12rem))] truncate">
              {financialFilterLabel(financialFilter)}
            </span>
            <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          className={cn(
            'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[252px]',
            TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS,
          )}
        >
          <DropdownMenuRadioGroup
            value={financialFilter}
            onValueChange={(v) => onFinancialFilterChange(v as FinancialFilter)}
          >
            {(
              [
                ['all', 'Toutes les commandes'],
                ['pending', 'Paiement en attente'],
                ['authorized', 'Paiement autorisé'],
              ] as const
            ).map(([value, label]) => (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                className={cn(TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS, 'mb-0.5 text-sm last:mb-0')}
              >
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <ErpPageToolbarActionsEnd>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={toolbarFilterPillClass(false)}
              aria-label="Choisir les colonnes affichées dans le tableau"
            >
              <Columns2 className={TOOLBAR_FILTER_PILL_ICON_CLASS} aria-hidden />
              <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className={cn('w-[min(calc(100vw-2rem),260px)]', TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS)}
          >
            {columnOrder.map((colId) => {
              const meta = COD_COLUMN_META[colId]
              const checked = visibleColumnOrder.includes(colId)
              const lockLast = visibleColumnOrder.length <= 1 && checked
              return (
                <DropdownMenuCheckboxItem
                  key={colId}
                  className={TOOLBAR_COLUMN_CHECKBOX_ITEM_CLASS}
                  checked={checked}
                  disabled={lockLast}
                  onCheckedChange={(on) => onColumnHiddenChange(colId, !on)}
                  onSelect={(e) => e.preventDefault()}
                >
                  {meta.label}
                </DropdownMenuCheckboxItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>
        {isCustomLayout ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                className="shrink-0 text-muted-foreground hover:text-foreground"
                onClick={onResetLayout}
                aria-label="Réinitialiser les colonnes (visibilité, ordre et largeurs)"
              >
                <RotateCcw className="size-4" aria-hidden />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="max-w-[260px] text-center">
              Rétablir colonnes visibles, ordre et largeurs par défaut (mémorisés dans ce navigateur).
            </TooltipContent>
          </Tooltip>
        ) : null}
        <ErpPageToolbarRefresh
          onClick={onRefresh}
          disabled={isFetching || !selectedShopDomain}
          isRefreshing={isFetching}
        />
        <ErpPageToolbarExport
          disabled={exportDisabled}
          onExportCsv={onExportCsv}
          onExportXlsx={onExportXlsx}
          onExportPdf={onExportPdf}
          onPrint={onPrint}
        />
      </ErpPageToolbarActionsEnd>
    </ErpPageToolbar>
  )
}
