import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Search,
} from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  ERP_PAGE_TOOLBAR_OUTLINE_BUTTON_CLASS,
  TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS,
  TOOLBAR_EXPORT_MENU_ITEM_CLASS,
} from '@/lib/toolbar-dropdown-ui'
import { cn } from '@/lib/utils'

/** Bande filtres/recherche commune aux pages données. */
export const ERP_PAGE_TOOLBAR_STRIP_CLASS =
  'flex w-full min-w-0 flex-wrap items-center gap-1.5 rounded-xl border border-erp-subtle bg-erp-surface-segmented-70 p-1 dark:border-border'

export const ERP_PAGE_TOOLBAR_SEARCH_INPUT_CLASS = cn(
  'h-9 border-erp-subtle bg-white py-0 pl-9 pr-2.5 text-sm leading-9 shadow-xs dark:border-border dark:bg-card',
  'placeholder:text-muted-foreground/80',
)

export type ErpPageToolbarSearchProps = {
  value: string
  onChange: (value: string) => void
  placeholder: string
  ariaLabel: string
  disabled?: boolean
  /** Défaut : `sm:w-[min(100%,238px)]` */
  widthClass?: string
}

export function ErpPageToolbarSearch({
  value,
  onChange,
  placeholder,
  ariaLabel,
  disabled,
  widthClass = 'sm:w-[min(100%,238px)]',
}: ErpPageToolbarSearchProps) {
  return (
    <div
      className={cn(
        'relative h-9 w-[min(100%,216px)] shrink-0',
        widthClass,
      )}
    >
      <Search
        className="pointer-events-none absolute left-2.5 top-1/2 size-[15px] -translate-y-1/2 text-muted-foreground"
        aria-hidden
        strokeWidth={2.25}
      />
      <Input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        aria-label={ariaLabel}
        disabled={disabled}
        className={ERP_PAGE_TOOLBAR_SEARCH_INPUT_CLASS}
      />
    </div>
  )
}

export type ErpPageToolbarActionsEndProps = {
  children: ReactNode
  className?: string
  ariaLabel?: string
}

/** Groupe droite (colonnes, refresh, export) avec `ml-auto`. */
export function ErpPageToolbarActionsEnd({
  children,
  className,
  ariaLabel = 'Affichage et actualisation',
}: ErpPageToolbarActionsEndProps) {
  return (
    <div
      className={cn(
        'ml-auto flex flex-wrap items-center gap-2 pl-2 sm:justify-end',
        className,
      )}
      role="group"
      aria-label={ariaLabel}
    >
      {children}
    </div>
  )
}

export type ErpPageToolbarRefreshProps = {
  onClick: () => void
  disabled?: boolean
  isRefreshing?: boolean
  ariaLabel?: string
}

export function ErpPageToolbarRefresh({
  onClick,
  disabled,
  isRefreshing,
  ariaLabel = 'Actualiser',
}: ErpPageToolbarRefreshProps) {
  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className={ERP_PAGE_TOOLBAR_OUTLINE_BUTTON_CLASS}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
    >
      {isRefreshing ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <RefreshCw className="size-4" aria-hidden />
      )}
    </Button>
  )
}

export type ErpPageToolbarExportProps = {
  disabled?: boolean
  menuContentClassName?: string
  onExportCsv?: () => void
  onExportXlsx?: () => void
  onExportPdf?: () => void
  onPrint?: () => void
}

export function ErpPageToolbarExport({
  disabled,
  menuContentClassName,
  onExportCsv,
  onExportXlsx,
  onExportPdf,
  onPrint,
}: ErpPageToolbarExportProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="lg"
          className={ERP_PAGE_TOOLBAR_OUTLINE_BUTTON_CLASS}
          disabled={disabled}
        >
          <Download className="size-4" aria-hidden />
          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className={cn('w-[220px]', TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS, menuContentClassName)}
      >
        {onExportCsv ? (
          <button
            type="button"
            className={cn(TOOLBAR_EXPORT_MENU_ITEM_CLASS, 'mb-0.5 w-full')}
            onClick={onExportCsv}
          >
            <FileText className="size-4" aria-hidden />
            Export CSV
          </button>
        ) : null}
        {onExportXlsx ? (
          <button
            type="button"
            className={cn(TOOLBAR_EXPORT_MENU_ITEM_CLASS, 'mb-0.5 w-full')}
            onClick={onExportXlsx}
          >
            <FileSpreadsheet className="size-4" aria-hidden />
            Export Excel
          </button>
        ) : null}
        {onExportPdf ? (
          <button
            type="button"
            className={cn(TOOLBAR_EXPORT_MENU_ITEM_CLASS, 'mb-0.5 w-full')}
            onClick={onExportPdf}
          >
            <FileText className="size-4" aria-hidden />
            Export PDF
          </button>
        ) : null}
        {onPrint ? (
          <button
            type="button"
            className={cn(TOOLBAR_EXPORT_MENU_ITEM_CLASS, 'w-full')}
            onClick={onPrint}
          >
            <Printer className="size-4" aria-hidden />
            Print
          </button>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export type ErpPageToolbarProps = {
  ariaLabel: string
  /** Masque la bande intérieure (ex. boutique non sélectionnée). */
  visible?: boolean
  search?: ErpPageToolbarSearchProps
  periodFilter?: ReactNode
  children?: ReactNode
  className?: string
}

/**
 * Structure toolbar commune (Confirmation, Commandes, Pack & Pick, Retours…).
 * Filtres spécifiques : `children` ; actions droite : `ErpPageToolbarActionsEnd`.
 */
export function ErpPageToolbar({
  ariaLabel,
  visible = true,
  search,
  periodFilter,
  children,
  className,
}: ErpPageToolbarProps) {
  return (
    <div role="toolbar" aria-label={ariaLabel} className={cn('grid gap-2', className)}>
      {visible ? (
        <div
          className={ERP_PAGE_TOOLBAR_STRIP_CLASS}
          role="group"
          aria-label="Filtres et recherche"
        >
          {search ? <ErpPageToolbarSearch {...search} /> : null}
          {periodFilter}
          {children}
        </div>
      ) : null}
    </div>
  )
}
