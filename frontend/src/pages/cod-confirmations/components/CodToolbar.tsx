import {
  ChevronDown,
  Columns2,
  Download,
  FileSpreadsheet,
  FileText,
  ListFilter,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Wallet,
} from 'lucide-react'

import { CodPeriodRangePicker } from '@/components/cod-period-range-picker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
  COD_STATUS_FILTER_VALUES,
  COD_TOOLBAR_LABEL,
  COD_TOOLBAR_MENU_CONTENT_CLASS,
  type CodPaymentFilter,
  type CodStatusFilter,
  type FinancialFilter,
  codPaymentFilterLabel,
  codStatusFilterOptionLabel,
  codStatusFilterTriggerLabel,
  codToolbarFilterPillClass,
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
            <div
              role="toolbar"
              aria-label={COD_TOOLBAR_LABEL}
              className="grid gap-2"
            >
              {selectedShopDomain ? (
                <div
                  className="flex w-full min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#FAFAFA]/70 p-1.5 dark:border-border dark:bg-muted/20"
                  role="group"
                  aria-label="Filtres et recherche"
                >
                  <div className="relative h-9 w-[min(100%,216px)] shrink-0 sm:w-[min(100%,238px)]">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 size-[15px] -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                      strokeWidth={2.25}
                    />
                    <Input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => onSearchQueryChange(e.target.value)}
                      placeholder="Rechercher nº commande, client, téléphone, produit…"
                      autoComplete="off"
                      aria-label="Filtrer les commandes"
                      className={cn(
                        'h-9 border-[#E5E7EB] bg-white py-0 pl-9 pr-2.5 text-sm leading-9 shadow-xs dark:border-border dark:bg-card',
                        'placeholder:text-muted-foreground/80',
                      )}
                    />
                  </div>
                  <CodPeriodRangePicker
                    periodFrom={periodFrom}
                    periodTo={periodTo}
                    onApply={onPeriodApply}
                  />
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className={codToolbarFilterPillClass(codStatusFilter !== 'all')}
                        aria-label="Filtrer par statut de confirmation"
                      >
                        <ListFilter className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                        <span className="max-w-[min(132px,calc(100vw-12rem))] truncate">{codStatusFilterTriggerLabel(codStatusFilter)}</span>
                        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className={cn('w-[min(calc(100vw-2rem),260px)]', COD_TOOLBAR_MENU_CONTENT_CLASS)}
                    >
                      <DropdownMenuRadioGroup
                        value={codStatusFilter}
                        onValueChange={(v) => onCodStatusFilterChange(v as CodStatusFilter)}
                      >
                        {COD_STATUS_FILTER_VALUES.map((value) => (
                          <DropdownMenuRadioItem
                            key={value}
                            value={value}
                            className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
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
                        className={codToolbarFilterPillClass(codPaymentFilter !== 'all')}
                        aria-label="Filtrer par type de paiement COD/prépayé"
                      >
                        <Wallet
                          className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary"
                          aria-hidden
                        />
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
                        COD_TOOLBAR_MENU_CONTENT_CLASS,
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
                            className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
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
                        className={codToolbarFilterPillClass(financialFilter !== 'all')}
                        aria-label="Filtrer par statut de paiement Shopify"
                      >
                        <Wallet className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                        <span className="max-w-[min(152px,calc(100vw-12rem))] truncate">{financialFilterLabel(financialFilter)}</span>
                        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      className={cn(
                        'min-w-[var(--radix-dropdown-menu-trigger-width)] max-w-[252px]',
                        COD_TOOLBAR_MENU_CONTENT_CLASS,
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
                            className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm transition-colors last:mb-0 hover:border-[#1F2937]/15 hover:bg-[#1F2937]/10 data-[state=checked]:border-[#1F2937]/20 data-[state=checked]:bg-[#1F2937]/10"
                          >
                            {label}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <div
                    className="ml-auto flex flex-wrap items-center gap-2 pl-2 sm:justify-end"
                    role="group"
                    aria-label="Affichage et actualisation"
                  >
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className={codToolbarFilterPillClass(false)}
                        aria-label="Choisir les colonnes affichées dans le tableau"
                      >
                        <Columns2 className="size-3.5 shrink-0 text-[#1F2937] opacity-90 dark:text-primary" aria-hidden />
                        <ChevronDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className={cn('w-[min(calc(100vw-2rem),260px)]', COD_TOOLBAR_MENU_CONTENT_CLASS)}
                    >
                      {columnOrder.map((colId) => {
                        const meta = COD_COLUMN_META[colId]
                        const checked = visibleColumnOrder.includes(colId)
                        const lockLast = visibleColumnOrder.length <= 1 && checked
                        return (
                          <DropdownMenuCheckboxItem
                            key={colId}
                            className="mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm last:mb-0 focus:border-[#1F2937]/15 focus:bg-[#1F2937]/10 data-disabled:opacity-50"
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
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    className="border-[#E5E7EB] bg-white shadow-xs hover:border-[#1F2937]/25 dark:border-border dark:bg-card"
                    onClick={onRefresh}
                    disabled={isFetching || !selectedShopDomain}
                    aria-label="Actualiser"
                  >
                    {isFetching ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <RefreshCw className="size-4" aria-hidden />
                    )}
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        className="border-[#E5E7EB] bg-white shadow-xs hover:border-[#1F2937]/25 dark:border-border dark:bg-card"
                        disabled={exportDisabled}
                      >
                        <Download className="size-4" aria-hidden />
                        <ChevronDown className="size-3.5 opacity-60" aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className={cn('w-[220px]', COD_TOOLBAR_MENU_CONTENT_CLASS)}>
                      <button
                        type="button"
                        className="mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#1F2937]/10"
                        onClick={onExportCsv}
                      >
                        <FileText className="size-4" aria-hidden />
                        Export CSV
                      </button>
                      <button
                        type="button"
                        className="mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#1F2937]/10"
                        onClick={onExportXlsx}
                      >
                        <FileSpreadsheet className="size-4" aria-hidden />
                        Export Excel
                      </button>
                      <button
                        type="button"
                        className="mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#1F2937]/10"
                        onClick={onExportPdf}
                      >
                        <FileText className="size-4" aria-hidden />
                        Export PDF
                      </button>
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#1F2937]/10"
                        onClick={onPrint}
                      >
                        <Printer className="size-4" aria-hidden />
                        Print
                      </button>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  </div>
                </div>
              ) : null}
            </div>

  )
}
