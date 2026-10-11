import { cn } from '@/lib/utils'

const workspaceHubAddMenuPlusStrokeClass =
  'shrink-0 stroke-[3.25] [stroke-linecap:round] [stroke-linejoin:round]'

/** Icône « + » du FAB — trait épais aligné sur le contour border-2. */
export const workspaceHubAddMenuPlusIconClass = cn(
  'size-[1.375rem]',
  workspaceHubAddMenuPlusStrokeClass,
)

/** Variante compacte (barres d’outils). */
export const workspaceHubAddMenuPlusIconCompactClass = cn(
  'size-4',
  workspaceHubAddMenuPlusStrokeClass,
)

const workspaceHubAddMenuTriggerSharedClass = cn(
  'rounded-full',
  'border-2 border-[var(--brand-orange)] bg-white text-[var(--brand-orange)]',
  '[&_svg]:text-[var(--brand-orange)] [&_svg_path]:fill-none',
  'shadow-[0_2px_10px_rgba(252,90,49,0.18)]',
  'transition-all duration-200 hover:scale-[1.04] hover:border-[var(--brand-orange-light)] hover:text-[var(--brand-orange-light)] hover:shadow-[0_4px_14px_rgba(252,90,49,0.24)] hover:[&_svg]:text-[var(--brand-orange-light)]',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-orange)]/35 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F6F8]',
  'active:scale-[0.97]',
  'disabled:pointer-events-none disabled:opacity-50',
  'dark:border-[var(--brand-orange)] dark:bg-white dark:text-[var(--brand-orange)] dark:[&_svg]:text-[var(--brand-orange)]',
  'dark:hover:border-[var(--brand-orange-light)] dark:hover:text-[var(--brand-orange-light)] dark:hover:[&_svg]:text-[var(--brand-orange-light)]',
  'dark:focus-visible:ring-offset-background',
)

/** Bouton FAB « + » (Drive & Notes) — cercle orange, intérieur blanc, icône orange. */
export function workspaceHubAddMenuTriggerClass(className?: string) {
  return cn(
    'inline-flex size-10 shrink-0 items-center justify-center sm:size-11',
    workspaceHubAddMenuTriggerSharedClass,
    className,
  )
}

/** Variante compacte (32px) pour barres d’outils denses. */
export function workspaceHubAddMenuTriggerCompactClass(className?: string) {
  return cn(
    'inline-flex size-8 shrink-0 items-center justify-center',
    workspaceHubAddMenuTriggerSharedClass,
    className,
  )
}
