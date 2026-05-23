import { academyPrimarySolidButtonClass } from '@/lib/academy-ui'
import { cn } from '@/lib/utils'

/** Bouton FAB « + » (Drive & Notes) — CTA primaire, icône blanche. */
export function workspaceHubAddMenuTriggerClass(className?: string) {
  return cn(
    'inline-flex size-10 shrink-0 items-center justify-center sm:size-11',
    academyPrimarySolidButtonClass,
    'text-white [&_svg]:text-white',
    'border border-[#1F2937]/12 shadow-[0_2px_8px_rgba(31,41,55,0.18)]',
    'transition-all duration-200 hover:scale-[1.03] hover:shadow-[0_4px_12px_rgba(31,41,55,0.22)]',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F2937]/25 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F6F8]',
    'active:scale-[0.98]',
    'dark:border-border/80 dark:shadow-md dark:focus-visible:ring-primary/35 dark:focus-visible:ring-offset-background',
    'rounded-full',
    className,
  )
}
