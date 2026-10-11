import { cn } from '@/lib/utils'

/** Menu déroulant toolbar (Confirmation, Commandes, Finance, …). */
export const TOOLBAR_DROPDOWN_MENU_CONTENT_CLASS =
  'max-h-[min(420px,calc(100vh-8rem))] overflow-y-auto rounded-xl border border-slate-200/80 bg-white/95 p-1.5 text-popover-foreground shadow-xl backdrop-blur-sm dark:border-border dark:bg-popover dark:shadow-2xl'

export function toolbarDropdownTriggerClass(disabled: boolean): string {
  return cn(
    'inline-flex h-9 min-w-[180px] max-w-[260px] items-center justify-between gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-erp-subtle bg-white text-erp-strong hover:border-erp-strong/25 hover:shadow-sm',
    'focus-visible:border-erp-strong/35 focus-visible:ring-2 focus-visible:ring-erp-strong/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    disabled && 'pointer-events-none opacity-50',
  )
}

export const TOOLBAR_DROPDOWN_RADIO_ITEM_CLASS =
  'mb-1 rounded-lg border border-transparent px-2 py-2 transition-colors last:mb-0 hover:border-erp-strong/15 hover:bg-erp-strong/10 data-[state=checked]:border-erp-strong/20 data-[state=checked]:bg-erp-strong/10'

/** Filtre pill (statut, paiement, colonnes…) — toolbar data pages. */
export function toolbarFilterPillClass(active: boolean): string {
  return cn(
    'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-left text-sm font-medium leading-none shadow-xs outline-none transition-all duration-200',
    'border-erp-subtle bg-white text-erp-strong hover:border-erp-strong/25 hover:shadow-sm',
    'focus-visible:border-erp-strong/35 focus-visible:ring-2 focus-visible:ring-erp-strong/20',
    'dark:border-border dark:bg-card dark:text-foreground dark:hover:border-primary/30',
    active && 'border-erp-strong/30 bg-erp-strong/[0.06]',
  )
}

export const TOOLBAR_FILTER_PILL_ICON_CLASS =
  'size-3.5 shrink-0 text-erp-strong opacity-90 dark:text-primary'

export const TOOLBAR_COLUMN_CHECKBOX_ITEM_CLASS =
  'mb-0.5 rounded-lg border border-transparent px-2 py-2 text-sm last:mb-0 focus:border-erp-strong/15 focus:bg-erp-strong/10 data-disabled:opacity-50'

export const TOOLBAR_EXPORT_MENU_ITEM_CLASS =
  'flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-erp-strong/10'

/** Boutons outline refresh / export dans la toolbar (pixel parity light + dark). */
export const ERP_PAGE_TOOLBAR_OUTLINE_BUTTON_CLASS =
  'h-9 border-erp-subtle bg-white shadow-xs hover:border-erp-strong/25 dark:border-border dark:bg-card'
